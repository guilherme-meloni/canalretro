import Database from 'better-sqlite3';
import path from 'path';
import { CanalConfig, SerieConfig, MediaEntry, BumperEntry, ChamadaEntry } from '../types';
import fs from 'fs';
import { secureRandomInt } from '../utils/random';
import { getCurrentFaixa, weightedSample, selectBumper } from './scheduling-utils';

const dbPath = process.env.CANALRETRO_DB_PATH || path.join(__dirname, '../../data/canalretro.db');

export class Scheduler {
    private readonly db: Database.Database;
    private config: CanalConfig;

    constructor(config: CanalConfig, db: Database.Database = new Database(dbPath)) {
        this.config = config;
        this.db = db;
        this.db.pragma('journal_mode = WAL');
        this.db.pragma('busy_timeout = 5000');
    }

    public async run() {
        // Cleanup old finished items (global — cobre todos os canais)
        this.db.prepare("DELETE FROM schedule WHERE status = 'finished' AND end_time < ?").run(Date.now() - 3600000);

        // Filtra por canal='retro': a tabela `schedule` agora é compartilhada
        // com os canais 'filmes' e 'dormir', cada um com sua própria fila.
        const queuedCount = this.db.prepare("SELECT COUNT(*) as count FROM schedule WHERE status = 'queued' AND canal = 'retro'").get() as { count: number };
        
        if (queuedCount.count < 8) {
            await this.fillQueue();
        }

        this.updateCurrentPlaying();
    }

    private updateCurrentPlaying() {
        const now = Date.now();
        
        // Mark finished
        this.db.prepare("UPDATE schedule SET status = 'finished' WHERE status = 'playing' AND end_time < ?").run(now);
        
        // Mark playing
        this.db.prepare("UPDATE schedule SET status = 'playing' WHERE status = 'queued' AND start_time <= ? AND end_time > ?").run(now, now);
    }

    private async fillQueue() {
        let lastItem = this.db.prepare("SELECT * FROM schedule WHERE canal = 'retro' ORDER BY end_time DESC LIMIT 1").get() as any;
        let startTime = Math.max(lastItem?.end_time ?? 0, Date.now());

        while (true) {
            const count = this.db.prepare("SELECT COUNT(*) as count FROM schedule WHERE status = 'queued' AND canal = 'retro'").get() as { count: number };
            if (count.count >= 8) break;

            const nextBlock = await this.generateNextBlock(startTime);
            if (nextBlock.length === 0) break;
            for (const item of nextBlock) {
                this.db.prepare(`
                    INSERT INTO schedule (bloco_id, tipo, media_id, slug_serie, caminho_arquivo, seek_inicio, seek_fim, start_time, end_time, status, faixa_horaria, ordem_no_bloco, canal, station_id)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, 'retro', 'station-cartoon-network')
                `).run(
                    item.bloco_id, item.tipo, item.media_id, item.slug_serie, item.caminho_arquivo,
                    item.seek_inicio, item.seek_fim, item.start_time, item.end_time,
                    item.faixa_horaria, item.ordem_no_bloco
                );
                startTime = item.end_time;
            }
        }
    }

    private async generateNextBlock(startTime: number): Promise<any[]> {
        const faixa = getCurrentFaixa(this.config.faixas, startTime);
        const nextMedia = this.selectNextMedia(faixa);

        if (!nextMedia) {
            // No media available for this faixa, maybe add a long bumper or loop
            console.warn(`No media found for faixa ${faixa}`);
            return [];
        }

        const bloco_id = `bloco_${Date.now()}_${nextMedia.id}`;
        const parts = 4;
        const partDuration = nextMedia.duracao_segundos / parts;
        const blockItems: any[] = [];
        let currentStart = startTime;

        // Sequence: Part 1 -> Bumper 1 -> Part 2 -> Bumper 2 -> Part 3 -> Chamada/Bumper -> Part 4
        
        // Part 1
        blockItems.push(this.createScheduleItem(bloco_id, 'episodio_parte', nextMedia, 0, partDuration, currentStart, faixa, 1));
        currentStart += partDuration * 1000;

        // Bumper 1
        const bumper1 = selectBumper(this.db, faixa, nextMedia.slug_serie);
        if (bumper1) {
            blockItems.push(this.createScheduleItem(bloco_id, 'bumper', bumper1, 0, bumper1.duracao_segundos, currentStart, faixa, 2));
            currentStart += bumper1.duracao_segundos * 1000;
        }

        // Part 2
        blockItems.push(this.createScheduleItem(bloco_id, 'episodio_parte', nextMedia, partDuration, partDuration * 2, currentStart, faixa, 3));
        currentStart += partDuration * 1000;

        // Bumper 2
        const bumper2 = selectBumper(this.db, faixa, nextMedia.slug_serie);
        if (bumper2) {
            blockItems.push(this.createScheduleItem(bloco_id, 'bumper', bumper2, 0, bumper2.duracao_segundos, currentStart, faixa, 4));
            currentStart += bumper2.duracao_segundos * 1000;
        }

        // Part 3
        blockItems.push(this.createScheduleItem(bloco_id, 'episodio_parte', nextMedia, partDuration * 2, partDuration * 3, currentStart, faixa, 5));
        currentStart += partDuration * 1000;

        // Chamada + Bumper
        const nextNextMedia = this.peekNextMedia(faixa, nextMedia.slug_serie);
        const chamada = this.selectChamada(nextMedia.slug_serie, nextNextMedia?.slug_serie);
        if (chamada) {
            blockItems.push(this.createScheduleItem(bloco_id, 'chamada', chamada, 0, chamada.duracao_segundos, currentStart, faixa, 6));
            currentStart += chamada.duracao_segundos * 1000;
        }
        
        const genericBumper = selectBumper(this.db, faixa, null);
        if (genericBumper) {
            blockItems.push(this.createScheduleItem(bloco_id, 'bumper', genericBumper, 0, genericBumper.duracao_segundos, currentStart, faixa, 7));
            currentStart += genericBumper.duracao_segundos * 1000;
        }

        // Part 4
        blockItems.push(this.createScheduleItem(bloco_id, 'episodio_parte', nextMedia, partDuration * 3, nextMedia.duracao_segundos, currentStart, faixa, 8));
        
        // Update last exhibition
        this.db.prepare("UPDATE media SET ultima_exibicao = ?, total_exibicoes = total_exibicoes + 1 WHERE id = ?").run(Date.now(), nextMedia.id);

        return blockItems;
    }

    private createScheduleItem(bloco_id: string, tipo: string, media: any, seek_inicio: number, seek_fim: number, start_time: number, faixa: string, ordem: number) {
        return {
            bloco_id,
            tipo,
            media_id: media.id,
            slug_serie: media.slug_serie || (tipo === 'bumper' ? media.slug : null),
            caminho_arquivo: media.caminho_arquivo,
            seek_inicio,
            seek_fim,
            start_time,
            end_time: start_time + (seek_fim - seek_inicio) * 1000,
            faixa_horaria: faixa,
            ordem_no_bloco: ordem
        };
    }

    private selectNextMedia(faixa: string): MediaEntry | null {
        // 1. Filter media by faixa
        const allMedia = this.db.prepare(`SELECT * FROM media`).all() as any[];
        const filtered = allMedia.filter(m => {
            const faixas = JSON.parse(m.faixas_permitidas);
            return faixas.includes(faixa);
        });

        if (filtered.length === 0) return null;

        // 2. Score Ponderado
        // Recency: penalidade exponencial (decaimento 24h)
        // Diversidade: bônus se não passou nas últimas 2 entradas
        const lastTwoSeries = this.db.prepare("SELECT slug_serie FROM schedule WHERE tipo = 'episodio_parte' ORDER BY start_time DESC LIMIT 2").all() as any[];
        const lastTwoSlugs = lastTwoSeries.map(s => s.slug_serie);

        const scored = filtered.map(m => {
            let score = 100;
            const hoursSince = (Date.now() - m.ultima_exibicao) / 3600000;
            
            // Penalidade por recência (se passou recentemente, score cai)
            if (hoursSince < 24) {
                score *= (hoursSince / 24);
            }

            // Bônus diversidade
            if (!lastTwoSlugs.includes(m.slug_serie)) {
                score *= 2;
            }

            return { media: m, score };
        });

        // Weighted Reservoir Sampling
        return weightedSample(scored);
    }

    private peekNextMedia(faixa: string, currentSlug: string): MediaEntry | null {
        // Just for chamada logic, pick a random media that is NOT the current one
        const allMedia = this.db.prepare(`SELECT * FROM media`).all() as any[];
        const candidates = allMedia.filter(m => {
            const faixas = JSON.parse(m.faixas_permitidas);
            return faixas.includes(faixa) && m.slug_serie !== currentSlug;
        });
        if (candidates.length === 0) return null;
        return candidates[secureRandomInt(candidates.length)];
    }

    private selectChamada(slug_atual: string, slug_proximo: string | undefined): ChamadaEntry | null {
        if (!slug_proximo) return null; // Não há próxima série para indicar, então nenhuma chamada específica pode ser selecionada.

        // Tenta encontrar uma chamada que corresponda exatamente à transição atual (slug_atual -> slug_proximo).
        let chamadas = this.db.prepare("SELECT * FROM chamadas WHERE slug_atual = ? AND slug_proximo = ?").all(slug_atual, slug_proximo) as any[];
        
        if (chamadas.length === 0) {
            // Se não houver correspondência exata, tenta encontrar chamadas genéricas para a próxima série (apenas slug_proximo).
            chamadas = this.db.prepare("SELECT * FROM chamadas WHERE slug_atual IS NULL AND slug_proximo = ?").all(slug_proximo) as any[];
        }

        if (chamadas.length === 0) {
            // Se ainda não encontrou, busca por chamadas totalmente genéricas (sem slugs definidos).
            chamadas = this.db.prepare("SELECT * FROM chamadas WHERE slug_atual IS NULL AND slug_proximo IS NULL").all() as any[];
        }

        if (chamadas.length === 0) return null; // Nenhuma chamada encontrada.
        // Seleciona aleatoriamente uma das chamadas encontradas.
        return chamadas[secureRandomInt(chamadas.length)];
    }
}

