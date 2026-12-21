import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

type Migration = { version: number; name: string; up: (db: Database.Database) => void };

const migrations: Migration[] = [
    {
        version: 1,
        name: 'stations_and_memberships',
        up(db) {
            db.exec(`
                CREATE TABLE IF NOT EXISTS stations (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    slug TEXT NOT NULL UNIQUE,
                    description TEXT NOT NULL DEFAULT '',
                    logo_path TEXT,
                    primary_color TEXT NOT NULL DEFAULT '#fabd2f',
                    secondary_color TEXT NOT NULL DEFAULT '#282828',
                    active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
                    timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
                    legacy_channel TEXT UNIQUE,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS station_series (
                    station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
                    slug_serie TEXT NOT NULL,
                    allowed INTEGER NOT NULL DEFAULT 1 CHECK (allowed IN (0, 1)),
                    created_at INTEGER NOT NULL,
                    PRIMARY KEY (station_id, slug_serie)
                );
                CREATE INDEX IF NOT EXISTS idx_station_series_slug ON station_series(slug_serie);
                CREATE TABLE IF NOT EXISTS station_bumpers (
                    station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
                    bumper_id INTEGER NOT NULL REFERENCES bumpers(id) ON DELETE CASCADE,
                    allowed INTEGER NOT NULL DEFAULT 1 CHECK (allowed IN (0, 1)),
                    created_at INTEGER NOT NULL,
                    PRIMARY KEY (station_id, bumper_id)
                );
                CREATE INDEX IF NOT EXISTS idx_station_bumpers_bumper ON station_bumpers(bumper_id);
                CREATE TABLE IF NOT EXISTS station_calls (
                    station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
                    call_id INTEGER NOT NULL REFERENCES chamadas(id) ON DELETE CASCADE,
                    allowed INTEGER NOT NULL DEFAULT 1 CHECK (allowed IN (0, 1)),
                    created_at INTEGER NOT NULL,
                    PRIMARY KEY (station_id, call_id)
                );
                CREATE INDEX IF NOT EXISTS idx_station_calls_call ON station_calls(call_id);
            `);

            const now = Date.now();
            const insert = db.prepare(`INSERT OR IGNORE INTO stations
                (id, name, slug, description, primary_color, secondary_color, active, timezone, legacy_channel, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
            insert.run('station-cartoon-network', 'Cartoon Network', 'cartoon-network', 'Emissora migrada do Canal Retro.', '#fabd2f', '#282828', 1, 'America/Sao_Paulo', 'retro', now, now);
            insert.run('station-nickelodeon', 'Nickelodeon', 'nickelodeon', '', '#fe8019', '#282828', 0, 'America/Sao_Paulo', null, now, now);
            insert.run('station-disney-channel', 'Disney Channel', 'disney-channel', '', '#83a598', '#282828', 0, 'America/Sao_Paulo', null, now, now);
            insert.run('station-disney-xd', 'Disney XD', 'disney-xd', '', '#b8bb26', '#282828', 0, 'America/Sao_Paulo', null, now, now);
            insert.run('station-tv-cultura', 'TV Cultura', 'tv-cultura', '', '#d3869b', '#282828', 0, 'America/Sao_Paulo', null, now, now);

            const stationId = 'station-cartoon-network';
            const addSeries = db.prepare('INSERT OR IGNORE INTO station_series (station_id, slug_serie, created_at) VALUES (?, ?, ?)');
            for (const row of db.prepare('SELECT DISTINCT slug_serie FROM media').all() as { slug_serie: string }[]) {
                addSeries.run(stationId, row.slug_serie, now);
            }
            const addBumper = db.prepare('INSERT OR IGNORE INTO station_bumpers (station_id, bumper_id, created_at) VALUES (?, ?, ?)');
            for (const row of db.prepare('SELECT id FROM bumpers').all() as { id: number }[]) addBumper.run(stationId, row.id, now);
            const addCall = db.prepare('INSERT OR IGNORE INTO station_calls (station_id, call_id, created_at) VALUES (?, ?, ?)');
            for (const row of db.prepare('SELECT id FROM chamadas').all() as { id: number }[]) addCall.run(stationId, row.id, now);
        },
    },
    {
        version: 2,
        name: 'station_program_blocks',
        up(db) {
            db.exec(`
                CREATE TABLE IF NOT EXISTS station_blocks (
                    id TEXT PRIMARY KEY,
                    station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
                    name TEXT NOT NULL,
                    start_time TEXT NOT NULL,
                    end_time TEXT NOT NULL,
                    weekdays_json TEXT NOT NULL DEFAULT '[0,1,2,3,4,5,6]',
                    special_dates_json TEXT NOT NULL DEFAULT '[]',
                    visual_identity TEXT,
                    interval_min_seconds INTEGER NOT NULL DEFAULT 0 CHECK (interval_min_seconds >= 0),
                    interval_max_seconds INTEGER NOT NULL DEFAULT 0 CHECK (interval_max_seconds >= interval_min_seconds),
                    repetition_rules_json TEXT NOT NULL DEFAULT '{}',
                    weights_json TEXT NOT NULL DEFAULT '{}',
                    active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
                    priority INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL,
                    CHECK (length(start_time) = 5 AND start_time GLOB '[0-2][0-9]:[0-5][0-9]'),
                    CHECK (length(end_time) = 5 AND end_time GLOB '[0-2][0-9]:[0-5][0-9]')
                );
                CREATE INDEX IF NOT EXISTS idx_station_blocks_lookup ON station_blocks(station_id, active, priority);
                CREATE TABLE IF NOT EXISTS station_block_series (
                    block_id TEXT NOT NULL REFERENCES station_blocks(id) ON DELETE CASCADE,
                    slug_serie TEXT NOT NULL,
                    rule TEXT NOT NULL DEFAULT 'allow' CHECK (rule IN ('allow', 'deny')),
                    PRIMARY KEY (block_id, slug_serie)
                );
                CREATE TABLE IF NOT EXISTS station_block_categories (
                    block_id TEXT NOT NULL REFERENCES station_blocks(id) ON DELETE CASCADE,
                    category_id INTEGER NOT NULL,
                    weight REAL NOT NULL DEFAULT 1 CHECK (weight >= 0),
                    PRIMARY KEY (block_id, category_id)
                );
                CREATE TABLE IF NOT EXISTS station_block_bumpers (
                    block_id TEXT NOT NULL REFERENCES station_blocks(id) ON DELETE CASCADE,
                    bumper_id INTEGER NOT NULL REFERENCES bumpers(id) ON DELETE CASCADE,
                    rule TEXT NOT NULL DEFAULT 'allow' CHECK (rule IN ('allow', 'deny')),
                    PRIMARY KEY (block_id, bumper_id)
                );
                CREATE TABLE IF NOT EXISTS station_block_calls (
                    block_id TEXT NOT NULL REFERENCES station_blocks(id) ON DELETE CASCADE,
                    call_id INTEGER NOT NULL REFERENCES chamadas(id) ON DELETE CASCADE,
                    rule TEXT NOT NULL DEFAULT 'allow' CHECK (rule IN ('allow', 'deny')),
                    PRIMARY KEY (block_id, call_id)
                );
                CREATE INDEX IF NOT EXISTS idx_station_block_series_slug ON station_block_series(slug_serie);
            `);
        },
    },
    {
        version: 3,
        name: 'station_schedule_isolation',
        up(db) {
            const columns = db.pragma('table_info(schedule)') as { name: string }[];
            if (!columns.some(column => column.name === 'station_id')) {
                db.exec('ALTER TABLE schedule ADD COLUMN station_id TEXT REFERENCES stations(id)');
            }
            db.exec(`
                UPDATE schedule SET station_id = 'station-cartoon-network'
                WHERE canal = 'retro' AND station_id IS NULL;
                CREATE INDEX IF NOT EXISTS idx_schedule_station_time ON schedule(station_id, start_time, end_time);
                CREATE INDEX IF NOT EXISTS idx_schedule_station_status ON schedule(station_id, status, start_time);
            `);
        },
    },
    {
        version: 4,
        name: 'incremental_scanner_state',
        up(db) {
            db.exec(`
                CREATE TABLE IF NOT EXISTS scanner_file_state (
                    path TEXT PRIMARY KEY,
                    library_key TEXT NOT NULL,
                    size_bytes INTEGER NOT NULL,
                    mtime_ms INTEGER NOT NULL,
                    quick_signature TEXT NOT NULL,
                    last_seen_scan TEXT NOT NULL,
                    state TEXT NOT NULL CHECK (state IN ('present','missing','modified','corrupt','partial')),
                    updated_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_scanner_file_signature ON scanner_file_state(size_bytes, quick_signature);
                CREATE TABLE IF NOT EXISTS scanner_pending (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    library_key TEXT NOT NULL,
                    path TEXT NOT NULL UNIQUE,
                    kind TEXT NOT NULL,
                    proposed_json TEXT NOT NULL,
                    reason TEXT NOT NULL,
                    state TEXT NOT NULL DEFAULT 'pending',
                    updated_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_scanner_pending_state ON scanner_pending(state, kind);
                CREATE TABLE IF NOT EXISTS scanner_runs (
                    id TEXT PRIMARY KEY,
                    mode TEXT NOT NULL,
                    library_key TEXT,
                    state TEXT NOT NULL,
                    discovered INTEGER NOT NULL DEFAULT 0,
                    processed INTEGER NOT NULL DEFAULT 0,
                    errors INTEGER NOT NULL DEFAULT 0,
                    started_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL,
                    report_json TEXT NOT NULL DEFAULT '{}'
                );
            `);
        },
    },
    {
        version: 5,
        name: 'tmdb_episode_catalog_and_review_workflow',
        up(db) {
            db.exec(`
                CREATE TABLE IF NOT EXISTS tmdb_series_links (
                    slug_serie TEXT PRIMARY KEY,
                    tmdb_series_id INTEGER NOT NULL,
                    series_name TEXT NOT NULL,
                    original_name TEXT NOT NULL DEFAULT '',
                    language TEXT NOT NULL DEFAULT 'pt-BR',
                    default_order_name TEXT NOT NULL DEFAULT 'season',
                    source TEXT NOT NULL DEFAULT 'user',
                    linked_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_tmdb_series_id ON tmdb_series_links(tmdb_series_id);

                CREATE TABLE IF NOT EXISTS tmdb_episode_catalog (
                    id INTEGER PRIMARY KEY,
                    tmdb_series_id INTEGER NOT NULL,
                    season_number INTEGER NOT NULL,
                    episode_number INTEGER NOT NULL,
                    name TEXT NOT NULL DEFAULT '',
                    original_name TEXT NOT NULL DEFAULT '',
                    overview TEXT NOT NULL DEFAULT '',
                    air_date TEXT,
                    still_path TEXT,
                    runtime INTEGER,
                    episode_type TEXT NOT NULL DEFAULT 'standard',
                    language TEXT NOT NULL DEFAULT 'pt-BR',
                    updated_at INTEGER NOT NULL,
                    UNIQUE(tmdb_series_id,season_number,episode_number)
                );
                CREATE INDEX IF NOT EXISTS idx_tmdb_episode_order ON tmdb_episode_catalog(tmdb_series_id,season_number,episode_number);
                CREATE INDEX IF NOT EXISTS idx_tmdb_episode_name ON tmdb_episode_catalog(tmdb_series_id,name);

                CREATE TABLE IF NOT EXISTS tmdb_episode_order (
                    slug_serie TEXT NOT NULL,
                    order_name TEXT NOT NULL,
                    order_index INTEGER NOT NULL,
                    catalog_episode_id INTEGER NOT NULL REFERENCES tmdb_episode_catalog(id) ON DELETE CASCADE,
                    source TEXT NOT NULL DEFAULT 'user',
                    PRIMARY KEY(slug_serie,order_name,order_index),
                    UNIQUE(slug_serie,order_name,catalog_episode_id)
                );
                CREATE INDEX IF NOT EXISTS idx_tmdb_order_episode ON tmdb_episode_order(catalog_episode_id);

                CREATE TABLE IF NOT EXISTS tmdb_cache (
                    cache_key TEXT PRIMARY KEY,
                    response_json TEXT NOT NULL,
                    fetched_at INTEGER NOT NULL,
                    expires_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_tmdb_cache_expiry ON tmdb_cache(expires_at);

                CREATE TABLE IF NOT EXISTS episode_match_candidates (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE,
                    catalog_episode_id INTEGER REFERENCES tmdb_episode_catalog(id) ON DELETE SET NULL,
                    association_order INTEGER NOT NULL DEFAULT 0,
                    segment_label TEXT,
                    status TEXT NOT NULL CHECK(status IN ('confirmed','suggested','ambiguous','no_match','manual','blocked','rejected')),
                    source TEXT NOT NULL CHECK(source IN ('tmdb','local','user','scanner')),
                    evidence_json TEXT NOT NULL DEFAULT '[]',
                    reason TEXT NOT NULL DEFAULT '',
                    score INTEGER,
                    locked INTEGER NOT NULL DEFAULT 0 CHECK(locked IN (0,1)),
                    previous_json TEXT,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL,
                    UNIQUE(media_id,catalog_episode_id,association_order)
                );
                CREATE INDEX IF NOT EXISTS idx_episode_match_media ON episode_match_candidates(media_id,status);
                CREATE INDEX IF NOT EXISTS idx_episode_match_status ON episode_match_candidates(status,updated_at);
                CREATE INDEX IF NOT EXISTS idx_episode_match_catalog ON episode_match_candidates(catalog_episode_id);

                CREATE TABLE IF NOT EXISTS episode_metadata_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE,
                    candidate_id INTEGER REFERENCES episode_match_candidates(id) ON DELETE SET NULL,
                    operation TEXT NOT NULL,
                    before_json TEXT NOT NULL,
                    after_json TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    undone_at INTEGER
                );
                CREATE INDEX IF NOT EXISTS idx_episode_history_media ON episode_metadata_history(media_id,created_at);
                CREATE TABLE IF NOT EXISTS episode_metadata_locks (
                    media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE,
                    field_name TEXT NOT NULL CHECK(field_name IN ('title','overview','season','episode','image','mapping')),
                    reason TEXT NOT NULL DEFAULT 'manual correction',
                    locked_at INTEGER NOT NULL,
                    PRIMARY KEY(media_id,field_name)
                );
            `);
        },
    },
];

/** Apply pending migrations only after a SQLite online backup of the current database. */
export async function applyMigrations(db: Database.Database, dbPath: string, targetVersion = Number.MAX_SAFE_INTEGER): Promise<void> {
    db.pragma('foreign_keys = ON');
    db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at INTEGER NOT NULL
    )`);
    const applied = new Set((db.prepare('SELECT version FROM schema_migrations').all() as { version: number }[]).map(row => row.version));
    const pending = migrations.filter(migration => migration.version <= targetVersion && !applied.has(migration.version));
    if (pending.length === 0) return;

    const backupPath = `${dbPath}.pre-v6-${Date.now()}.bak`;
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    await db.backup(backupPath);

    for (const migration of pending) {
        const apply = db.transaction(() => {
            migration.up(db);
            db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
                .run(migration.version, migration.name, Date.now());
        });
        apply();
    }
}
