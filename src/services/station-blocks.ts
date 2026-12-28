import Database from 'better-sqlite3';

export interface StationBlock {
    id: string;
    station_id: string;
    name: string;
    start_time: string;
    end_time: string;
    weekdays_json: string;
    special_dates_json: string;
    active: number;
    priority: number;
    interval_min_seconds: number;
    interval_max_seconds: number;
    [key: string]: unknown;
}

type LocalParts = { date: string; weekday: number; time: string };

export function getLocalParts(timestamp: number, timezone: string): LocalParts {
    const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric', month: '2-digit', day: '2-digit',
        weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    const parts = Object.fromEntries(formatter.formatToParts(new Date(timestamp)).map(part => [part.type, part.value]));
    const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const weekday = weekdayMap[parts.weekday || ''];
    if (weekday === undefined || !parts.year || !parts.month || !parts.day || !parts.hour || !parts.minute) {
        throw new Error(`Não foi possível calcular horário local para o fuso ${timezone}`);
    }
    return { date: `${parts.year}-${parts.month}-${parts.day}`, weekday, time: `${parts.hour}:${parts.minute}` };
}

function previousDate(date: string): string {
    const [year, month, day] = date.split('-').map(Number);
    const previous = new Date(Date.UTC(year!, month! - 1, day! - 1));
    return previous.toISOString().slice(0, 10);
}

function activeOnDate(block: StationBlock, date: string, weekday: number): boolean {
    const specials = JSON.parse(block.special_dates_json) as string[];
    if (specials.includes(date)) return true;
    const weekdays = JSON.parse(block.weekdays_json) as number[];
    return weekdays.includes(weekday);
}

/** Match a block using local wall-clock time, including overnight blocks and DST. */
export function blockMatchesAt(block: StationBlock, timestamp: number, timezone: string): boolean {
    const local = getLocalParts(timestamp, timezone);
    if (block.start_time === block.end_time) return activeOnDate(block, local.date, local.weekday);
    if (block.start_time < block.end_time) {
        return local.time >= block.start_time && local.time < block.end_time && activeOnDate(block, local.date, local.weekday);
    }
    if (local.time >= block.start_time) return activeOnDate(block, local.date, local.weekday);
    if (local.time < block.end_time) {
        const yesterday = previousDate(local.date);
        const previousLocal = getLocalParts(Date.parse(`${yesterday}T12:00:00Z`), timezone);
        return activeOnDate(block, yesterday, previousLocal.weekday);
    }
    return false;
}

export function findActiveStationBlock(db: Database.Database, stationId: string, timestamp = Date.now()): StationBlock | null {
    const station = db.prepare('SELECT timezone FROM stations WHERE id = ? AND active = 1').get(stationId) as { timezone: string } | undefined;
    if (!station) return null;
    const blocks = db.prepare('SELECT * FROM station_blocks WHERE station_id = ? AND active = 1 ORDER BY priority DESC, start_time, id').all(stationId) as StationBlock[];
    return blocks.find(block => blockMatchesAt(block, timestamp, station.timezone)) || null;
}
