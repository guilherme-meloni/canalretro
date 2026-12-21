import Database from 'better-sqlite3';
import path from 'path';
import { CanalConfig, FilmeEntry } from '../types';
import { getCurrentFaixa, weightedSample, selectBumper } from './scheduling-utils';

const dbPath = process.env.CANALRETRO_DB_PATH || path.join(__dirname, '../../data/canalretro.db');

// Alvo de minutos de filme entre um intervalo comercial e outro.
// Um filme de 90min gera 2 intervalos, um de 150min gera 4.
const MINUTOS_POR_INTERVALO = 35;
const MIN_PARTES = 2; // pelo menos 1 intervalo, mesmo em filme curto
const MAX_PARTES = 6; // trava pra filme muito longo não virar picadinho

export class MovieScheduler {
    private readonly db: Database.Database;
    private config: CanalConfig;

    constructor(config: CanalConfig, db: Database.Database = new Database(dbPath)) {
        this.config = config;
        this.db = db;
        this.db.pragma('journal_mode = WAL');
        this.db.pragma('busy_timeout = 5000');
    }

    public async run() {
        const queuedCount = this.db.prepare("SELECT COUNT(*) as count FROM schedule WHERE status = 'queued' AND canal = 'filmes'").get() as { count: number };
        if (queuedCount.count < 4) {
            await this.fillQueue();
        }
    }

    private async fillQueue() {
        let lastItem = this.db.prepare("SELECT * FROM schedule WHERE canal = 'filmes' ORDER BY end_time DESC LIMIT 1").get() as any;
        let startTime = Math.max(lastItem?.end_time ?? 0, Date.now());

        while (true) {
            const count = this.db.prepare("SELECT COUNT(*) as count FROM schedule WHERE status = 'queued' AND canal = 'filmes'").get() as { count: number };
            if (count.count >= 4) break;

            const block = await this.generateNextBlock(startTime);
            if (block.length === 0) break; // catálogo de filmes vazio pra essa faixa, evita loop infinito

            for (const item of block) {
                this.db.prepare(`
                    INSERT INTO schedule (bloco_id, tipo, media_id, caminho_arquivo, seek_inicio, seek_fim, start_time, end_time, status, faixa_horaria, ordem_no_bloco, canal)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, 'filmes')
                `).run(
                    item.bloco_id, item.tipo, item.media_id, item.caminho_arquivo,
                    item.seek_inicio, item.seek_fim, item.start_time, item.end_time,
                    item.faixa_horaria, item.ordem_no_bloco
                );
                startTime = item.end_time;
            }
        }
    }

    // Quantas partes o filme deve virar, baseado na duração real dele.
    private calcularNumeroPartes(duracaoSegundos: number): number {
        const duracaoMinutos = duracaoSegundos / 60;
        const partes = Math.round(duracaoMinutos / MINUTOS_POR_INTERVALO);
        return Math.min(Math.max(partes, MIN_PARTES), MAX_PARTES);
    }

    private async generateNextBlock(startTime: number): Promise<any[]> {
        const faixa = getCurrentFaixa(this.config.faixas, startTime);
        const filme = this.selectNextFilme(faixa);

        if (!filme) {
            console.warn(`Nenhum filme disponível para a faixa ${faixa}`);
            return [];
        }

        const bloco_id = `bloco_filme_${Date.now()}_${filme.id}`;
        const numPartes = this.calcularNumeroPartes(filme.duracao_segundos);
        const partDuration = filme.duracao_segundos / numPartes;

        const items: any[] = [];
        let currentStart = startTime;
        let seekAberto = 0; // início (seek) da "parte" do filme que ainda não foi fechada
        let ordem = 1;

        for (let i = 0; i < numPartes; i++) {
            const ehUltimaParte = i === numPartes - 1;
            const seekFimDestaParte = ehUltimaParte ? filme.duracao_segundos : partDuration * (i + 1);

            if (ehUltimaParte) continue; // a última parte é sempre fechada depois do loop, até o fim do filme

            // Só corta o filme aqui SE tiver um bumper de verdade pra preencher o intervalo.
            // Sem bumper disponível pra faixa atual: não cria o corte, o filme
            // simplesmente continua tocando direto até o próximo ponto candidato.
            const bumper = selectBumper(this.db, faixa, 'filmes');
            if (!bumper) continue;

            items.push(this.createMovieItem(bloco_id, filme, seekAberto, seekFimDestaParte, currentStart, faixa, ordem++));
            currentStart += (seekFimDestaParte - seekAberto) * 1000;
            seekAberto = seekFimDestaParte;

            items.push(this.createBumperItem(bloco_id, bumper, currentStart, faixa, ordem++));
            currentStart += bumper.duracao_segundos * 1000;
        }

        // Fecha a última parte, do que sobrou de seek até o fim do filme.
        // Se nenhum bumper esteve disponível em nenhum ponto, isso vira o
        // filme inteiro numa parte só — ele passa direto, sem interrupção.
        items.push(this.createMovieItem(bloco_id, filme, seekAberto, filme.duracao_segundos, currentStart, faixa, ordem++));

        this.db.prepare("UPDATE filmes SET ultima_exibicao = ?, total_exibicoes = total_exibicoes + 1 WHERE id = ?").run(Date.now(), filme.id);

        return items;
    }

    private createMovieItem(bloco_id: string, filme: FilmeEntry, seek_inicio: number, seek_fim: number, start_time: number, faixa: string, ordem: number) {
        return {
            bloco_id,
            tipo: 'filme',
            media_id: filme.id,
            caminho_arquivo: filme.caminho_arquivo,
            seek_inicio,
            seek_fim,
            start_time,
            end_time: start_time + (seek_fim - seek_inicio) * 1000,
            faixa_horaria: faixa,
            ordem_no_bloco: ordem
        };
    }

    private createBumperItem(bloco_id: string, bumper: any, start_time: number, faixa: string, ordem: number) {
        return {
            bloco_id,
            tipo: 'bumper',
            media_id: bumper.id,
            caminho_arquivo: bumper.caminho_arquivo,
            seek_inicio: 0,
            seek_fim: bumper.duracao_segundos,
            start_time,
            end_time: start_time + bumper.duracao_segundos * 1000,
            faixa_horaria: faixa,
            ordem_no_bloco: ordem
        };
    }

    private selectNextFilme(faixa: string): FilmeEntry | null {
        const all = this.db.prepare("SELECT * FROM filmes").all() as any[];
        const filtered = all.filter(f => JSON.parse(f.faixas_permitidas).includes(faixa));
        if (filtered.length === 0) return null;

        const lastFilme = this.db.prepare("SELECT media_id FROM schedule WHERE canal = 'filmes' AND tipo = 'filme' ORDER BY start_time DESC LIMIT 1").get() as any;

        const scored = filtered.map(f => {
            let score = 100;
            const hoursSince = (Date.now() - f.ultima_exibicao) / 3600000;
            // Catálogo de filme costuma ser bem menor que o de séries, então a
            // janela de recência é mais curta (48h) pra não travar tudo num
            // punhado de filmes só porque "acabaram de passar".
            if (hoursSince < 48) score *= (hoursSince / 48);
            if (lastFilme && f.id === lastFilme.media_id) score *= 0.1; // evita repetir o filme que acabou de passar
            return { media: f, score };
        });

        return weightedSample(scored);
    }
}
