import Database from 'better-sqlite3';
import path from 'path';
import { CanalConfig, MediaEntry } from '../types';

const dbPath = path.join(__dirname, '../../data/canalretro.db');
const db = new Database(dbPath);

export class SeriesScheduler {
    private config: CanalConfig;

    constructor(config: CanalConfig) {
        this.config = config;
    }

    public async run() {
        // Percorre todas as séries configuradas e atualiza seus canais de agendamento.
        // Isso garante que o próximo episódio seja agendado assim que o atual terminar.
        for (const slug of Object.keys(this.config.series)) {
            await this.updateChannel(slug);
        }
    }

    private async updateChannel(slug: string) {
        const now = Date.now();
        let channel = db.prepare("SELECT * FROM serie_channels WHERE slug_serie = ?").get(slug) as any;

        if (!channel || channel.end_time <= now) {
            await this.advanceEpisode(slug, channel);
        }
    }

    private async advanceEpisode(slug: string, channel: any) {
        let shuffleRestante: number[] = [];
        let lastId: number | null = null;

        if (channel && channel.shuffle_restante) {
            shuffleRestante = JSON.parse(channel.shuffle_restante);
            lastId = channel.episodio_atual_id;
        }

        if (shuffleRestante.length === 0) {
            // New cycle
            shuffleRestante = this.generateNewShuffle(slug, channel?.shuffle_anterior_ultimo_id || channel?.episodio_atual_id);
        }

        if (shuffleRestante.length === 0) return;

        const nextMediaId = shuffleRestante.shift();
        const nextMedia = db.prepare("SELECT * FROM media WHERE id = ?").get(nextMediaId) as MediaEntry;

        if (!nextMedia) {
            console.error(`Media not found for ID ${nextMediaId} in series ${slug}`);
            return;
        }

        const startTime = (channel && channel.end_time > Date.now()) ? channel.end_time : Date.now();
        const endTime = startTime + nextMedia.duracao_segundos * 1000;

        if (!channel) {
            db.prepare(`
                INSERT INTO serie_channels (slug_serie, episodio_atual_id, start_time, end_time, shuffle_restante, shuffle_anterior_ultimo_id)
                VALUES (?, ?, ?, ?, ?, ?)
            `).run(slug, nextMedia.id, startTime, endTime, JSON.stringify(shuffleRestante), lastId);
        } else {
            db.prepare(`
                UPDATE serie_channels SET episodio_atual_id = ?, start_time = ?, end_time = ?, shuffle_restante = ?, shuffle_anterior_ultimo_id = ?
                WHERE slug_serie = ?
            `).run(nextMedia.id, startTime, endTime, JSON.stringify(shuffleRestante), lastId, slug);
        }
    }

    private generateNewShuffle(slug: string, lastId: number | null): number[] {
        const episodes = db.prepare("SELECT id FROM media WHERE slug_serie = ?").all(slug) as { id: number }[];
        let ids = episodes.map(e => e.id);

        if (ids.length === 0) return [];

        // Fisher-Yates shuffle
        for (let i = ids.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [ids[i], ids[j]] = [ids[j]!, ids[i]!];
        }

        // Ensure first of new cycle != last of previous cycle
        if (lastId && ids[0] === lastId && ids.length > 1) {
            // Swap first with second
            [ids[0], ids[1]] = [ids[1]!, ids[0]!];
        }

        return ids;
    }
}
ltimo episódio do ciclo anterior.
        // Isso evita que a série repita o mesmo episódio imediatamente após terminar.
        if (lastId && ids[0] === lastId && ids.length > 1) {
            // Se o primeiro do novo ciclo é igual ao último do anterior e há mais de um episódio,
            // troca o primeiro com o segundo para garantir variedade.
            [ids[0], ids[1]] = [ids[1]!, ids[0]!];
        }

        return ids;
    }
}
      if (ids.length === 0) return [];

        // Fisher-Yates shuffle
        for (let i = ids.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [ids[i], ids[j]] = [ids[j]!, ids[i]!];
        }

        // Ensure first of new cycle != last of previous cycle
        if (lastId && ids[0] === lastId && ids.length > 1) {
            // Swap first with second
            [ids[0], ids[1]] = [ids[1]!, ids[0]!];
        }

        return ids;
    }
}
