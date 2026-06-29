import Database from 'better-sqlite3';
import path from 'path';
import { CanalConfig, SerieConfig, MediaEntry, BumperEntry, ChamadaEntry } from '../types';
import fs from 'fs';

const dbPath = path.join(__dirname, '../../data/canalretro.db');
const db = new Database(dbPath);

export class Scheduler {
    private config: CanalConfig;

    constructor(config: CanalConfig) {
        this.config = config;
    }

    public async run() {
        // Cleanup old finished items
        db.prepare("DELETE FROM schedule WHERE status = 'finished' AND end_time < ?").run(Date.now() - 3600000);

        const queuedCount = db.prepare("SELECT COUNT(*) as count FROM schedule WHERE status = 'queued'").get() as { count: number };
        
        if (queuedCount.count < 8) {
            await this.fillQueue();
        }

        this.updateCurrentPlaying();
    }

    private updateCurrentPlaying() {
        const now = Date.now();
        
        // Mark finished
        db.prepare("UPDATE schedule SET status = 'finished' WHERE status = 'playing' AND end_time < ?").run(now);
        
        // Mark playing
        db.prepare("UPDATE schedule SET status = 'playing' WHERE status = 'queued' AND start_time <= ? AND end_time > ?").run(now, now);
    }

    private async fillQueue() {
        let lastItem = db.prepare("SELECT * FROM schedule ORDER BY end_time DESC LIMIT 1").get() as any;
        let startTime = lastItem ? lastItem.end_time : Date.now();

        while (true) {
            const count = db.prepare("SELECT COUNT(*) as count FROM schedule WHERE status = 'queued'").get() as { count: number };
            if (count.count >= 8) break;

            const nextBlock = await this.generateNextBlock(startTime);
            for (const item of nextBlock) {
                db.prepare(`
                    INSERT INTO schedule (bloco_id, tipo, media_id, slug_serie, caminho_arquivo, seek_inicio, seek_fim, start_time, end_time, status, faixa_horaria, ordem_no_bloco)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)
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
        const faixa = this.getCurrentFaixa(startTime);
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
        const bumper1 = this.selectBumper(faixa, nextMedia.slug_serie);
        if (bumper1) {
            blockItems.push(this.createScheduleItem(bloco_id, 'bumper', bumper1, 0, bumper1.duracao_segundos, currentStart, faixa, 2));
            currentStart += bumper1.duracao_segundos * 1000;
        }

        // Part 2
        blockItems.push(this.createScheduleItem(bloco_id, 'episodio_parte', nextMedia, partDuration, partDuration * 2, currentStart, faixa, 3));
        currentStart += partDuration * 1000;

        // Bumper 2
        const bumper2 = this.selectBumper(faixa, nextMedia.slug_serie);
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
        
        const genericBumper = this.selectBumper(faixa, null);
        if (genericBumper) {
            blockItems.push(this.createScheduleItem(bloco_id, 'bumper', genericBumper, 0, genericBumper.duracao_segundos, currentStart, faixa, 7));
            currentStart += genericBumper.duracao_segundos * 1000;
        }

        // Part 4
        blockItems.push(this.createScheduleItem(bloco_id, 'episodio_parte', nextMedia, partDuration * 3, nextMedia.duracao_segundos, currentStart, faixa, 8));
        
        // Update last exhibition
        db.prepare("UPDATE media SET ultima_exibicao = ?, total_exibicoes = total_exibicoes + 1 WHERE id = ?").run(Date.now(), nextMedia.id);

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

    private getCurrentFaixa(time: number): string {
        const date = new Date(time);
        const hours = date.getHours();
        const minutes = date.getMinutes();
        const timeStr = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;

        for (const [name, range] of Object.entries(this.config.faixas)) {
            if (this.isTimeInRange(timeStr, range.inicio, range.fim)) {
                return name;
            }
        }
        return 'manha'; // fallback
    }

    private isTimeInRange(time: string, start: string, end: string): boolean {
        if (start < end) {
            return time >= start && time < end;
        } else {
            // Overnight range (e.g. 22:00 to 06:00)
            return time >= start || time < end;
        }
    }

    private selectNextMedia(faixa: string): MediaEntry | null {
        // 1. Filter media by faixa
        const allMedia = db.prepare(`SELECT * FROM media`).all() as any[];
        const filtered = allMedia.filter(m => {
            const faixas = JSON.parse(m.faixas_permitidas);
            return faixas.includes(faixa);
        });

        if (filtered.length === 0) return null;

        // 2. Score Ponderado
        // Recency: penalidade exponencial (decaimento 24h)
        // Diversidade: bônus se não passou nas últimas 2 entradas
        const lastTwoSeries = db.prepare("SELECT slug_serie FROM schedule WHERE tipo = 'episodio_parte' ORDER BY start_time DESC LIMIT 2").all() as any[];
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
        return this.weightedSample(scored);
    }

    private peekNextMedia(faixa: string, currentSlug: string): MediaEntry | null {
        // Just for chamada logic, pick a random media that is NOT the current one
        const allMedia = db.prepare(`SELECT * FROM media`).all() as any[];
        const candidates = allMedia.filter(m => {
            const faixas = JSON.parse(m.faixas_permitidas);
            return faixas.includes(faixa) && m.slug_serie !== currentSlug;
        });
        if (candidates.length === 0) return null;
        return candidates[Math.floor(Math.random() * candidates.length)];
    }

    private selectBumper(faixa: string, serieSlug: string | null): BumperEntry | null {
        const allBumpers = db.prepare("SELECT * FROM bumpers").all() as any[];
        const candidates = allBumpers.filter(b => {
            const faixas = JSON.parse(b.faixas_permitidas);
            return faixas.includes(faixa);
        });

        if (candidates.length === 0) return null;

        const scored = candidates.map(b => {
            let score = 10;
            if (serieSlug && b.peso_serie_slug === serieSlug) {
                score = 20; // Double weight for thematic bumpers
            }
            return { media: b, score };
        });

        return this.weightedSample(scored);
    }

    private selectChamada(slug_atual: string, slug_proximo: string | undefined): ChamadaEntry | null {
        if (!slug_proximo) return null; // Não há próxima série para indicar, então nenhuma chamada específica pode ser selecionada.

        // Tenta encontrar uma chamada que corresponda exatamente à transição atual (slug_atual -> slug_proximo).
        let chamadas = db.prepare("SELECT * FROM chamadas WHERE slug_atual = ? AND slug_proximo = ?").all(slug_atual, slug_proximo) as any[];
        
        if (chamadas.length === 0) {
            // Se não houver correspondência exata, tenta encontrar chamadas genéricas para a próxima série (apenas slug_proximo).
            chamadas = db.prepare("SELECT * FROM chamadas WHERE slug_atual IS NULL AND slug_proximo = ?").all(slug_proximo) as any[];
        }

        if (chamadas.length === 0) {
            // Se ainda não encontrou, busca por chamadas totalmente genéricas (sem slugs definidos).
            chamadas = db.prepare("SELECT * FROM chamadas WHERE slug_atual IS NULL AND slug_proximo IS NULL").all() as any[];
        }

        if (chamadas.length === 0) return null; // Nenhuma chamada encontrada.
        // Seleciona aleatoriamente uma das chamadas encontradas.
        return chamadas[Math.floor(Math.random() * chamadas.length)];
    }

    private weightedSample(items: { media: any, score: number }[]): any | null {
        const totalScore = items.reduce((sum, item) => sum + item.score, 0);
        let random = Math.random() * totalScore;
        for (const item of items) {
            random -= item.score;
            if (random <= 0) return item.media;
        }
        return items[0]?.media || null;
    }
}
