import Database from 'better-sqlite3';
import { findActiveStationBlock, getLocalParts } from './station-blocks';

type Station = { id: string; timezone: string };
type Episode = {
    id: number; slug_serie: string; caminho_arquivo: string; duracao_segundos: number;
    faixas_permitidas: string | null; ultima_exibicao: number | null;
};

export type StationSchedulerOptions = {
    now?: () => number;
    queueTarget?: number;
    maxItemsPerRun?: number;
    onQuery?: (sql: string) => void;
    pick?: <T>(items: T[]) => T;
};

/** One in-process queue maintainer for all active non-legacy stations. */
export class MultiStationScheduler {
    private readonly now: () => number;
    private readonly queueTarget: number;
    private readonly maxItemsPerRun: number;
    private readonly pick: <T>(items: T[]) => T;
    private readonly onQuery?: (sql: string) => void;

    constructor(private readonly db: Database.Database, options: StationSchedulerOptions = {}) {
        this.now = options.now || Date.now;
        this.queueTarget = Math.max(1, options.queueTarget ?? 8);
        this.maxItemsPerRun = Math.max(1, options.maxItemsPerRun ?? 4);
        this.pick = options.pick || (items => items[Math.floor(Math.random() * items.length)]!);
        this.onQuery = options.onQuery;
    }

    private prepare(sql: string) {
        this.onQuery?.(sql);
        return this.db.prepare(sql);
    }

    public run(): number {
        const now = this.now();
        // A coarse 5 s tick or downtime can jump over an entire queued item.
        // Retire expired queued rows too, otherwise they permanently consume
        // queue capacity and the station stops scheduling after a restart.
        this.prepare("UPDATE schedule SET status = 'finished' WHERE status IN ('playing', 'queued') AND end_time <= ?").run(now);
        this.prepare("UPDATE schedule SET status = 'playing' WHERE status = 'queued' AND start_time <= ? AND end_time > ? AND station_id IS NOT NULL").run(now, now);
        const stations = this.prepare("SELECT id, timezone FROM stations WHERE active = 1 AND legacy_channel IS NULL ORDER BY id").all() as Station[];
        let inserted = 0;
        for (const station of stations) inserted += this.fillStation(station, now);
        return inserted;
    }

    private fillStation(station: Station, now: number): number {
        const channel = `station:${station.id}`;
        let queued = this.prepare("SELECT COUNT(*) AS n FROM schedule WHERE station_id = ? AND status = 'queued'").get(station.id) as { n: number };
        let last = this.prepare('SELECT end_time FROM schedule WHERE station_id = ? ORDER BY end_time DESC, id DESC LIMIT 1').get(station.id) as { end_time: number } | undefined;
        let cursor = Math.max(now, last?.end_time ?? now);
        let inserted = 0;

        while (queued.n < this.queueTarget && inserted < this.maxItemsPerRun) {
            const block = findActiveStationBlock(this.db, station.id, cursor);
            const candidates = this.episodeCandidates(station.id, block?.id);
            if (candidates.length === 0) break;
            const recent = this.prepare(`SELECT media_id FROM schedule WHERE station_id = ? AND tipo = 'episodio_completo'
                AND start_time > ? ORDER BY start_time DESC LIMIT 2`).all(station.id, cursor - 24 * 60 * 60 * 1000) as { media_id: number }[];
            const recentIds = new Set(recent.map(row => row.media_id));
            const diverse = candidates.filter(item => !recentIds.has(item.id));
            const chosen = this.pick(diverse.length ? diverse : candidates);
            const duration = Math.max(1, Number(chosen.duracao_segundos));
            const faixa = this.currentFaixa(cursor, station.timezone);
            const call = queued.n + 2 <= this.queueTarget ? this.selectCall(station.id, block?.id, chosen.slug_serie) : null;
            if (call) {
                const callDuration = Math.max(1, Number(call.duracao_segundos));
                this.prepare(`INSERT INTO schedule
                    (bloco_id, tipo, media_id, caminho_arquivo, seek_inicio, seek_fim, start_time, end_time,
                     status, faixa_horaria, ordem_no_bloco, canal, station_id)
                    VALUES (?, 'chamada', ?, ?, 0, ?, ?, ?, 'queued', ?, 0, ?, ?)`)
                    .run(`station_${station.id}_${cursor}_call_${call.id}`, call.id, call.caminho_arquivo,
                        callDuration, cursor, cursor + callDuration * 1000, faixa, channel, station.id);
                cursor += callDuration * 1000;
                queued.n++;
                inserted++;
            }
            const bumper = block && block.interval_min_seconds > 0 && queued.n + 2 <= this.queueTarget
                ? this.selectBumper(station.id, block.id, faixa) : null;
            const insert = this.prepare(`INSERT INTO schedule
                (bloco_id, tipo, media_id, slug_serie, caminho_arquivo, seek_inicio, seek_fim, start_time, end_time,
                 status, faixa_horaria, ordem_no_bloco, canal, station_id)
                VALUES (?, 'episodio_completo', ?, ?, ?, 0, ?, ?, ?, 'queued', ?, 1, ?, ?)`);
            insert.run(`station_${station.id}_${cursor}_${chosen.id}`, chosen.id, chosen.slug_serie, chosen.caminho_arquivo,
                duration, cursor, cursor + duration * 1000, faixa, channel, station.id);
            cursor += duration * 1000;
            queued.n++;
            inserted++;
            this.prepare('UPDATE media SET ultima_exibicao = ?, total_exibicoes = total_exibicoes + 1 WHERE id = ?').run(cursor, chosen.id);

            if (bumper) {
                    const bumperDuration = Math.max(1, Number(bumper.duracao_segundos));
                    this.prepare(`INSERT INTO schedule
                        (bloco_id, tipo, media_id, caminho_arquivo, seek_inicio, seek_fim, start_time, end_time,
                         status, faixa_horaria, ordem_no_bloco, canal, station_id)
                        VALUES (?, 'bumper', ?, ?, 0, ?, ?, ?, 'queued', ?, 2, ?, ?)`)
                        .run(`station_${station.id}_${cursor}_bumper_${bumper.id}`, bumper.id, bumper.caminho_arquivo,
                            bumperDuration, cursor, cursor + bumperDuration * 1000, faixa, channel, station.id);
                    cursor += bumperDuration * 1000;
                    queued.n++;
                    inserted++;
            }
        }
        return inserted;
    }

    private selectBumper(stationId: string, blockId: string, faixa: string): any | null {
        const rows = this.prepare(`SELECT b.* FROM bumpers b JOIN station_bumpers sb ON sb.bumper_id = b.id
            WHERE sb.station_id = ? AND sb.allowed = 1`).all(stationId) as any[];
        const rules = this.prepare('SELECT bumper_id, rule FROM station_block_bumpers WHERE block_id = ?').all(blockId) as { bumper_id: number; rule: string }[];
        const allow = new Set(rules.filter(row => row.rule === 'allow').map(row => row.bumper_id));
        const deny = new Set(rules.filter(row => row.rule === 'deny').map(row => row.bumper_id));
        const candidates = rows.filter(row => {
            const permitted = typeof row.faixas_permitidas === 'string' ? JSON.parse(row.faixas_permitidas) : [];
            return permitted.includes(faixa) && !deny.has(row.id) && (allow.size === 0 || allow.has(row.id));
        });
        return candidates.length ? this.pick(candidates) : null;
    }

    private selectCall(stationId: string, blockId: string | undefined, nextSlug: string): any | null {
        const rows = this.prepare(`SELECT c.* FROM chamadas c JOIN station_calls sc ON sc.call_id = c.id
            WHERE sc.station_id = ? AND sc.allowed = 1 AND (c.slug_proximo = ? OR (c.slug_atual IS NULL AND c.slug_proximo IS NULL))`)
            .all(stationId, nextSlug) as any[];
        if (!blockId) return rows.length ? this.pick(rows) : null;
        const rules = this.prepare('SELECT call_id, rule FROM station_block_calls WHERE block_id = ?').all(blockId) as { call_id: number; rule: string }[];
        const allow = new Set(rules.filter(row => row.rule === 'allow').map(row => row.call_id));
        const deny = new Set(rules.filter(row => row.rule === 'deny').map(row => row.call_id));
        const filtered = rows.filter(row => !deny.has(row.id) && (allow.size === 0 || allow.has(row.id)));
        return filtered.length ? this.pick(filtered) : null;
    }

    private episodeCandidates(stationId: string, blockId?: string): Episode[] {
        const episodes = this.prepare(`SELECT m.* FROM media m JOIN station_series ss ON ss.slug_serie = m.slug_serie
            WHERE ss.station_id = ? AND ss.allowed = 1 AND COALESCE(m.duracao_segundos, 0) > 0`).all(stationId) as Episode[];
        if (!blockId) return episodes;
        const rules = this.prepare('SELECT slug_serie, rule FROM station_block_series WHERE block_id = ?').all(blockId) as { slug_serie: string; rule: string }[];
        const allow = new Set(rules.filter(rule => rule.rule === 'allow').map(rule => rule.slug_serie));
        const deny = new Set(rules.filter(rule => rule.rule === 'deny').map(rule => rule.slug_serie));
        const hasAllowList = allow.size > 0;
        return episodes.filter(episode => !deny.has(episode.slug_serie) && (!hasAllowList || allow.has(episode.slug_serie)));
    }

    private currentFaixa(timestamp: number, timezone: string): string {
        const hour = Number(getLocalParts(timestamp, timezone).time.slice(0, 2));
        return hour >= 6 && hour < 12 ? 'manha' : hour >= 12 && hour < 18 ? 'tarde' : hour >= 18 ? 'noite' : 'madrugada';
    }
}
