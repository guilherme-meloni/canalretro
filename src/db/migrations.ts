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
    {
        version: 6,
        name: 'relational_metadata_categories_and_profiles',
        up(db) {
            db.exec(`
                CREATE TABLE metadata_dimensions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    key TEXT NOT NULL UNIQUE,
                    name TEXT NOT NULL,
                    kind TEXT NOT NULL CHECK(kind IN ('categories','scale','technical')),
                    inheritable INTEGER NOT NULL DEFAULT 0 CHECK(inheritable IN (0,1)),
                    multiple INTEGER NOT NULL DEFAULT 1 CHECK(multiple IN (0,1)),
                    min_value REAL, max_value REAL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
                    sort_order INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
                    CHECK((kind='scale' AND min_value IS NOT NULL AND max_value IS NOT NULL AND min_value<max_value) OR kind!='scale')
                );
                CREATE TABLE metadata_categories (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    dimension_id INTEGER NOT NULL REFERENCES metadata_dimensions(id) ON DELETE RESTRICT,
                    parent_id INTEGER REFERENCES metadata_categories(id) ON DELETE RESTRICT,
                    key TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', color TEXT,
                    icon TEXT, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), sort_order INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE(dimension_id,key), CHECK(parent_id IS NULL OR parent_id<>id)
                );
                CREATE INDEX idx_metadata_categories_dimension ON metadata_categories(dimension_id,active,sort_order,name);
                CREATE INDEX idx_metadata_categories_parent ON metadata_categories(parent_id);
                CREATE TABLE metadata_synonyms (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, category_id INTEGER NOT NULL REFERENCES metadata_categories(id) ON DELETE CASCADE,
                    synonym TEXT NOT NULL, normalized TEXT NOT NULL, language TEXT NOT NULL DEFAULT 'pt-BR', source TEXT NOT NULL DEFAULT 'manual',
                    created_at INTEGER NOT NULL, UNIQUE(category_id,normalized,language)
                );
                CREATE INDEX idx_metadata_synonyms_normalized ON metadata_synonyms(normalized,language);
                CREATE TABLE metadata_series (
                    slug TEXT PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), updated_at INTEGER NOT NULL
                );
                CREATE TABLE metadata_assignments (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, target_type TEXT NOT NULL CHECK(target_type IN ('series','episode','movie','bumper','call')),
                    target_id TEXT NOT NULL, category_id INTEGER NOT NULL REFERENCES metadata_categories(id) ON DELETE RESTRICT,
                    source TEXT NOT NULL CHECK(source IN ('manual','inherited','scanner','tmdb','gemini','import','preset')),
                    approved INTEGER NOT NULL DEFAULT 1 CHECK(approved IN (0,1)), locked INTEGER NOT NULL DEFAULT 0 CHECK(locked IN (0,1)),
                    evidence TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
                    UNIQUE(target_type,target_id,category_id)
                );
                CREATE INDEX idx_metadata_assignment_target ON metadata_assignments(target_type,target_id);
                CREATE INDEX idx_metadata_assignment_category ON metadata_assignments(category_id,target_type,target_id);
                CREATE TABLE metadata_exceptions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE,
                    category_id INTEGER NOT NULL REFERENCES metadata_categories(id) ON DELETE RESTRICT,
                    action TEXT NOT NULL CHECK(action IN ('exclude','include')), locked INTEGER NOT NULL DEFAULT 0 CHECK(locked IN (0,1)),
                    source TEXT NOT NULL DEFAULT 'manual', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
                    UNIQUE(media_id,category_id)
                );
                CREATE INDEX idx_metadata_exceptions_media ON metadata_exceptions(media_id,action);
                CREATE TABLE metadata_scale_values (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, target_type TEXT NOT NULL CHECK(target_type IN ('series','episode','movie','bumper','call')),
                    target_id TEXT NOT NULL, dimension_id INTEGER NOT NULL REFERENCES metadata_dimensions(id) ON DELETE RESTRICT,
                    value REAL NOT NULL, source TEXT NOT NULL CHECK(source IN ('manual','inherited','scanner','tmdb','gemini','import','preset')),
                    locked INTEGER NOT NULL DEFAULT 0 CHECK(locked IN (0,1)), approved INTEGER NOT NULL DEFAULT 1 CHECK(approved IN (0,1)),
                    updated_at INTEGER NOT NULL, UNIQUE(target_type,target_id,dimension_id)
                );
                CREATE INDEX idx_metadata_scale_target ON metadata_scale_values(target_type,target_id,dimension_id);
                CREATE TABLE metadata_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id TEXT, target_type TEXT NOT NULL, target_id TEXT NOT NULL,
                    operation TEXT NOT NULL, before_json TEXT NOT NULL, after_json TEXT NOT NULL, version_after INTEGER NOT NULL DEFAULT 1,
                    created_at INTEGER NOT NULL, undone_at INTEGER
                );
                CREATE INDEX idx_metadata_history_batch ON metadata_history(batch_id,id);
                CREATE INDEX idx_metadata_history_target ON metadata_history(target_type,target_id,created_at);
                CREATE TABLE metadata_target_versions (
                    target_type TEXT NOT NULL, target_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0,
                    PRIMARY KEY(target_type,target_id)
                );
                CREATE TABLE metadata_characters (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, original_name TEXT NOT NULL DEFAULT '',
                    description TEXT NOT NULL DEFAULT '', image_path TEXT, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
                    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
                );
                CREATE TABLE metadata_character_synonyms (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, character_id INTEGER NOT NULL REFERENCES metadata_characters(id) ON DELETE CASCADE,
                    synonym TEXT NOT NULL, normalized TEXT NOT NULL, language TEXT NOT NULL DEFAULT 'pt-BR',
                    UNIQUE(character_id,normalized,language)
                );
                CREATE INDEX idx_character_synonyms_normalized ON metadata_character_synonyms(normalized);
                CREATE TABLE metadata_series_characters (
                    slug TEXT NOT NULL REFERENCES metadata_series(slug) ON DELETE CASCADE,
                    character_id INTEGER NOT NULL REFERENCES metadata_characters(id) ON DELETE CASCADE,
                    role TEXT NOT NULL DEFAULT 'cast', PRIMARY KEY(slug,character_id)
                );
                CREATE TABLE metadata_content_characters (
                    target_type TEXT NOT NULL CHECK(target_type IN ('episode','movie','bumper','call')), target_id TEXT NOT NULL,
                    character_id INTEGER NOT NULL REFERENCES metadata_characters(id) ON DELETE CASCADE,
                    source TEXT NOT NULL DEFAULT 'manual', locked INTEGER NOT NULL DEFAULT 0 CHECK(locked IN (0,1)),
                    PRIMARY KEY(target_type,target_id,character_id)
                );
                CREATE INDEX idx_content_characters_character ON metadata_content_characters(character_id,target_type,target_id);
                CREATE TRIGGER metadata_character_target_insert BEFORE INSERT ON metadata_content_characters BEGIN
                  SELECT CASE WHEN NEW.target_type='episode' AND NOT EXISTS(SELECT 1 FROM media WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown episode target') END;
                  SELECT CASE WHEN NEW.target_type='movie' AND NOT EXISTS(SELECT 1 FROM filmes WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown movie target') END;
                  SELECT CASE WHEN NEW.target_type='bumper' AND NOT EXISTS(SELECT 1 FROM bumpers WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown bumper target') END;
                  SELECT CASE WHEN NEW.target_type='call' AND NOT EXISTS(SELECT 1 FROM chamadas WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown call target') END;
                END;
                CREATE TABLE programming_profiles (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, description TEXT NOT NULL DEFAULT '',
                    weight REAL NOT NULL DEFAULT 1 CHECK(weight>=0), min_repeat_hours REAL, max_consecutive INTEGER,
                    allow_marathon INTEGER NOT NULL DEFAULT 0 CHECK(allow_marathon IN (0,1)), prefer_continuity INTEGER NOT NULL DEFAULT 0 CHECK(prefer_continuity IN (0,1)),
                    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
                );
                CREATE TABLE programming_profile_stations (
                    profile_id INTEGER NOT NULL REFERENCES programming_profiles(id) ON DELETE CASCADE,
                    station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE, PRIMARY KEY(profile_id,station_id)
                );
                CREATE TABLE programming_profile_weights (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, profile_id INTEGER NOT NULL REFERENCES programming_profiles(id) ON DELETE CASCADE,
                    dimension_id INTEGER REFERENCES metadata_dimensions(id) ON DELETE CASCADE,
                    category_id INTEGER REFERENCES metadata_categories(id) ON DELETE CASCADE,
                    slot TEXT NOT NULL DEFAULT 'any' CHECK(slot IN ('any','morning','afternoon','evening','night','dawn','event')),
                    weekday INTEGER CHECK(weekday BETWEEN 0 AND 6), factor REAL NOT NULL CHECK(factor>=0 AND factor<=1000),
                    rule TEXT NOT NULL DEFAULT 'preference' CHECK(rule IN ('preference','require','exclude')),
                    CHECK((dimension_id IS NOT NULL) OR (category_id IS NOT NULL))
                );
                CREATE INDEX idx_profile_weights_profile ON programming_profile_weights(profile_id,slot,weekday);
                CREATE TABLE metadata_presets (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, description TEXT NOT NULL DEFAULT '',
                    mode TEXT NOT NULL DEFAULT 'add' CHECK(mode IN ('add','replace')), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
                );
                CREATE TABLE metadata_preset_categories (
                    preset_id INTEGER NOT NULL REFERENCES metadata_presets(id) ON DELETE CASCADE,
                    category_id INTEGER NOT NULL REFERENCES metadata_categories(id) ON DELETE RESTRICT, PRIMARY KEY(preset_id,category_id)
                );
                CREATE TABLE metadata_preset_scales (
                    preset_id INTEGER NOT NULL REFERENCES metadata_presets(id) ON DELETE CASCADE,
                    dimension_id INTEGER NOT NULL REFERENCES metadata_dimensions(id) ON DELETE RESTRICT,
                    value REAL NOT NULL, PRIMARY KEY(preset_id,dimension_id)
                );
                CREATE TABLE metadata_suggestions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, target_type TEXT NOT NULL, target_id TEXT NOT NULL,
                    dimension_id INTEGER REFERENCES metadata_dimensions(id) ON DELETE SET NULL,
                    category_id INTEGER REFERENCES metadata_categories(id) ON DELETE SET NULL,
                    previous_value TEXT, suggested_value TEXT NOT NULL, evidence_json TEXT NOT NULL DEFAULT '[]',
                    reasoning TEXT NOT NULL DEFAULT '', source TEXT NOT NULL CHECK(source IN ('scanner','tmdb','gemini','import')),
                    state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected','ignored','applied','conflict')),
                    analyzed_version INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
                );
                CREATE INDEX idx_metadata_suggestions_review ON metadata_suggestions(state,source,created_at);
                CREATE TABLE metadata_event_windows (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, category_id INTEGER NOT NULL REFERENCES metadata_categories(id) ON DELETE CASCADE,
                    start_date TEXT, end_date TEXT, recurring_month INTEGER CHECK(recurring_month BETWEEN 1 AND 12),
                    recurring_day INTEGER CHECK(recurring_day BETWEEN 1 AND 31), notes TEXT NOT NULL DEFAULT '',
                    CHECK((start_date IS NOT NULL AND end_date IS NOT NULL AND end_date>=start_date) OR recurring_month IS NOT NULL)
                );
                CREATE TABLE metadata_technical_values (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, target_type TEXT NOT NULL CHECK(target_type IN ('episode','movie','bumper','call')),
                    target_id TEXT NOT NULL, property_key TEXT NOT NULL, value TEXT NOT NULL,
                    source TEXT NOT NULL CHECK(source IN ('manual','scanner','import')), subjective INTEGER NOT NULL DEFAULT 0 CHECK(subjective IN (0,1)),
                    locked INTEGER NOT NULL DEFAULT 0 CHECK(locked IN (0,1)), updated_at INTEGER NOT NULL, UNIQUE(target_type,target_id,property_key)
                );
                CREATE INDEX idx_metadata_technical_target ON metadata_technical_values(target_type,target_id,property_key);
                CREATE TABLE metadata_content_stations (
                    target_type TEXT NOT NULL CHECK(target_type IN ('series','episode','movie','bumper','call')),
                    target_id TEXT NOT NULL, station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
                    relation TEXT NOT NULL CHECK(relation IN ('origin','authorized')), source TEXT NOT NULL DEFAULT 'manual',
                    PRIMARY KEY(target_type,target_id,station_id,relation)
                );
                CREATE TABLE metadata_category_stations (
                    category_id INTEGER NOT NULL REFERENCES metadata_categories(id) ON DELETE CASCADE,
                    station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
                    PRIMARY KEY(category_id,station_id)
                );
                CREATE TABLE metadata_related_content (
                    target_type TEXT NOT NULL CHECK(target_type IN ('episode','movie','bumper','call')),
                    target_id TEXT NOT NULL, related_type TEXT NOT NULL CHECK(related_type IN ('series','episode','movie','bumper','call')),
                    related_id TEXT NOT NULL, relation TEXT NOT NULL CHECK(relation IN ('source_program','destination_program','related','sequence','contains')),
                    PRIMARY KEY(target_type,target_id,related_type,related_id,relation), CHECK(target_type<>related_type OR target_id<>related_id)
                );
                CREATE INDEX idx_metadata_related_content ON metadata_related_content(related_type,related_id,relation);
                CREATE TRIGGER metadata_related_content_validate BEFORE INSERT ON metadata_related_content BEGIN
                  SELECT CASE WHEN NEW.target_type='episode' AND NOT EXISTS(SELECT 1 FROM media WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown relation source') END;
                  SELECT CASE WHEN NEW.target_type='movie' AND NOT EXISTS(SELECT 1 FROM filmes WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown relation source') END;
                  SELECT CASE WHEN NEW.target_type='bumper' AND NOT EXISTS(SELECT 1 FROM bumpers WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown relation source') END;
                  SELECT CASE WHEN NEW.target_type='call' AND NOT EXISTS(SELECT 1 FROM chamadas WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown relation source') END;
                  SELECT CASE WHEN NEW.related_type='series' AND NOT EXISTS(SELECT 1 FROM metadata_series WHERE slug=NEW.related_id) THEN RAISE(ABORT,'unknown related series') END;
                  SELECT CASE WHEN NEW.related_type='episode' AND NOT EXISTS(SELECT 1 FROM media WHERE id=CAST(NEW.related_id AS INTEGER)) THEN RAISE(ABORT,'unknown related episode') END;
                  SELECT CASE WHEN NEW.related_type='movie' AND NOT EXISTS(SELECT 1 FROM filmes WHERE id=CAST(NEW.related_id AS INTEGER)) THEN RAISE(ABORT,'unknown related movie') END;
                  SELECT CASE WHEN NEW.related_type='bumper' AND NOT EXISTS(SELECT 1 FROM bumpers WHERE id=CAST(NEW.related_id AS INTEGER)) THEN RAISE(ABORT,'unknown related bumper') END;
                  SELECT CASE WHEN NEW.related_type='call' AND NOT EXISTS(SELECT 1 FROM chamadas WHERE id=CAST(NEW.related_id AS INTEGER)) THEN RAISE(ABORT,'unknown related call') END;
                END;
                CREATE TABLE metadata_episode_relations (
                    media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE,
                    related_media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE,
                    relation TEXT NOT NULL CHECK(relation IN ('sequence','crossover','related','part_of')),
                    sequence_order INTEGER, PRIMARY KEY(media_id,related_media_id,relation), CHECK(media_id<>related_media_id)
                );
                CREATE INDEX idx_metadata_episode_sequence ON metadata_episode_relations(media_id,relation,sequence_order);
                CREATE TRIGGER metadata_media_cleanup AFTER DELETE ON media BEGIN
                  DELETE FROM metadata_assignments WHERE target_type='episode' AND target_id=CAST(OLD.id AS TEXT);
                  DELETE FROM metadata_scale_values WHERE target_type='episode' AND target_id=CAST(OLD.id AS TEXT);
                  DELETE FROM metadata_content_characters WHERE target_type='episode' AND target_id=CAST(OLD.id AS TEXT);
                  DELETE FROM metadata_technical_values WHERE target_type='episode' AND target_id=CAST(OLD.id AS TEXT);
                  DELETE FROM metadata_content_stations WHERE target_type='episode' AND target_id=CAST(OLD.id AS TEXT);
                END;

                CREATE TRIGGER metadata_assignments_target_insert BEFORE INSERT ON metadata_assignments BEGIN
                  SELECT CASE WHEN NEW.target_type='series' AND NOT EXISTS(SELECT 1 FROM metadata_series WHERE slug=NEW.target_id) THEN RAISE(ABORT,'unknown series target') END;
                  SELECT CASE WHEN NEW.target_type='episode' AND NOT EXISTS(SELECT 1 FROM media WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown episode target') END;
                  SELECT CASE WHEN NEW.target_type='movie' AND NOT EXISTS(SELECT 1 FROM filmes WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown movie target') END;
                  SELECT CASE WHEN NEW.target_type='bumper' AND NOT EXISTS(SELECT 1 FROM bumpers WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown bumper target') END;
                  SELECT CASE WHEN NEW.target_type='call' AND NOT EXISTS(SELECT 1 FROM chamadas WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown call target') END;
                END;
                CREATE TRIGGER metadata_assignments_target_update BEFORE UPDATE OF target_type,target_id ON metadata_assignments BEGIN
                  SELECT CASE WHEN NEW.target_type='series' AND NOT EXISTS(SELECT 1 FROM metadata_series WHERE slug=NEW.target_id) THEN RAISE(ABORT,'unknown series target') END;
                  SELECT CASE WHEN NEW.target_type='episode' AND NOT EXISTS(SELECT 1 FROM media WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown episode target') END;
                  SELECT CASE WHEN NEW.target_type='movie' AND NOT EXISTS(SELECT 1 FROM filmes WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown movie target') END;
                  SELECT CASE WHEN NEW.target_type='bumper' AND NOT EXISTS(SELECT 1 FROM bumpers WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown bumper target') END;
                  SELECT CASE WHEN NEW.target_type='call' AND NOT EXISTS(SELECT 1 FROM chamadas WHERE id=CAST(NEW.target_id AS INTEGER)) THEN RAISE(ABORT,'unknown call target') END;
                END;

                INSERT INTO metadata_dimensions(key,name,kind,inheritable,multiple,min_value,max_value,sort_order,created_at,updated_at)
                VALUES
                  ('genre','Gênero','categories',1,1,NULL,NULL,10,unixepoch()*1000,unixepoch()*1000),
                  ('mood','Atmosfera','categories',1,1,NULL,NULL,20,unixepoch()*1000,unixepoch()*1000),
                  ('theme','Temática','categories',1,1,NULL,NULL,30,unixepoch()*1000,unixepoch()*1000),
                  ('setting','Ambiente e cenário','categories',1,1,NULL,NULL,40,unixepoch()*1000,unixepoch()*1000),
                  ('visual_era','Era e identidade visual','categories',1,1,NULL,NULL,50,unixepoch()*1000,unixepoch()*1000),
                  ('weather','Clima mostrado','categories',0,1,NULL,NULL,60,unixepoch()*1000,unixepoch()*1000),
                  ('special_event','Evento especial','categories',0,1,NULL,NULL,70,unixepoch()*1000,unixepoch()*1000),
                  ('narrative','Característica narrativa','categories',0,1,NULL,NULL,80,unixepoch()*1000,unixepoch()*1000),
                  ('bumper_function','Função de bumper/chamada','categories',0,1,NULL,NULL,90,unixepoch()*1000,unixepoch()*1000),
                  ('energy','Energia','scale',1,0,1,5,100,unixepoch()*1000,unixepoch()*1000),
                  ('action','Ação','scale',1,0,1,5,110,unixepoch()*1000,unixepoch()*1000),
                  ('humor','Humor','scale',1,0,1,5,120,unixepoch()*1000,unixepoch()*1000),
                  ('suspense','Suspense','scale',1,0,1,5,130,unixepoch()*1000,unixepoch()*1000),
                  ('horror','Terror','scale',1,0,1,5,140,unixepoch()*1000,unixepoch()*1000),
                  ('emotion','Carga emocional','scale',1,0,1,5,150,unixepoch()*1000,unixepoch()*1000),
                  ('complexity','Complexidade narrativa','scale',1,0,1,5,160,unixepoch()*1000,unixepoch()*1000),
                  ('technical','Características técnicas','technical',0,1,NULL,NULL,170,unixepoch()*1000,unixepoch()*1000);
            `);
            const defaults: Record<string,string[]> = {
                genre:['Comédia','Aventura','Ação','Terror','Suspense','Mistério','Fantasia','Ficção científica','Drama','Romance','Educativo','Documentário','Musical','Super-heróis','Humor absurdo','Humor físico'],
                mood:['Alegre','Relaxante','Aconchegante','Nostálgico','Assustador','Sombrio','Misterioso','Melancólico','Emocionante','Surreal','Bizarro','Caótico','Agitado','Engraçado','Reflexivo','Noturno','Leve','Tenso'],
                theme:['Amizade','Família','Escola','Trabalho','Romance','Ciência','Tecnologia','Videogames','Esportes','Natureza','Espaço','Monstros','Fantasmas','Alienígenas','Viagem no tempo','Magia','Superpoderes','Mistério','Investigação','Cotidiano','Férias','Competição','Música','Alimentação','Animais','Invenções'],
                setting:['Cidade','Escola','Casa','Bairro','Floresta','Praia','Fazenda','Campo','Laboratório','Parque','Shopping','Restaurante','Espaço','Deserto','Oceano','Montanha','Mundo fantástico','Futuro','Passado'],
                visual_era:['Checkerboard','Powerhouse','CN City','Noods','Check It','Dimensional','Redraw Your World','Clássico','Anos 80','Anos 90','Anos 2000','Anos 2010','Anos 2020'],
                weather:['Ensolarado','Chuvoso','Nublado','Tempestade','Frio','Calor','Neve','Verão','Inverno','Outono','Primavera','Amanhecer','Dia','Entardecer','Noite','Madrugada'],
                special_event:['Natal','Ano-Novo','Halloween','Páscoa','Carnaval','Dia das Crianças','Dia dos Namorados','Festas juninas','Férias escolares','Volta às aulas','Aniversário','Dia das Mães','Dia dos Pais','Sexta-feira 13'],
                narrative:['Episódio independente','História contínua','Piloto','Especial','Crossover','Episódio musical','Episódio duplo','Parte de uma sequência','Final de temporada','Final de série','Retrospectiva','Introdução de personagem','Arco narrativo'],
                bumper_function:['Institucional','Identificação da emissora','Já voltamos','Estamos de volta','Agora','A seguir','Daqui a pouco','Transição','Abertura de bloco','Encerramento de bloco','Encerramento de programa','Comercial fictício','Interprograma','Chamada','Especial de evento','Genérico']
            };
            const dimension = db.prepare('SELECT id FROM metadata_dimensions WHERE key=?');
            const insertCategory = db.prepare('INSERT INTO metadata_categories(dimension_id,key,name,created_at,updated_at) VALUES(?,?,?,?,?)');
            const slug = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
            const now = Date.now();
            for (const [key, names] of Object.entries(defaults)) {
                const id = (dimension.get(key) as {id:number}).id;
                for (const name of names) insertCategory.run(id,slug(name),name,now,now);
            }
        },
    },
    {
        version: 7,
        name: 'saved_metadata_filters',
        up(db) {
            db.exec(`
                CREATE TABLE metadata_saved_filters (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE,
                    target_type TEXT CHECK(target_type IN ('series','episode','movie','bumper','call')),
                    dimension_id INTEGER REFERENCES metadata_dimensions(id) ON DELETE SET NULL,
                    mode TEXT NOT NULL CHECK(mode IN ('any','all','none','unclassified')),
                    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
                );
                CREATE TABLE metadata_saved_filter_categories (
                    filter_id INTEGER NOT NULL REFERENCES metadata_saved_filters(id) ON DELETE CASCADE,
                    category_id INTEGER NOT NULL REFERENCES metadata_categories(id) ON DELETE CASCADE,
                    PRIMARY KEY(filter_id,category_id)
                );
            `);
        },
    },
    {
        version: 8,
        name: 'ai_assistant_infrastructure',
        up(db) {
            db.exec(`
                CREATE TABLE ai_assistant_settings (
                    id INTEGER PRIMARY KEY CHECK(id=1), provider TEXT NOT NULL DEFAULT 'gemini',
                    model TEXT NOT NULL DEFAULT 'gemini-3.1-flash-lite', assistance_enabled INTEGER NOT NULL DEFAULT 0 CHECK(assistance_enabled IN (0,1)),
                    local_rpm INTEGER NOT NULL DEFAULT 1 CHECK(local_rpm BETWEEN 1 AND 60),
                    local_rpd INTEGER NOT NULL DEFAULT 3 CHECK(local_rpd BETWEEN 1 AND 1000),
                    local_input_tokens INTEGER NOT NULL DEFAULT 2048 CHECK(local_input_tokens BETWEEN 1 AND 100000),
                    local_output_tokens INTEGER NOT NULL DEFAULT 128 CHECK(local_output_tokens BETWEEN 1 AND 8192),
                    local_daily_tokens INTEGER NOT NULL DEFAULT 4096 CHECK(local_daily_tokens BETWEEN 1 AND 1000000),
                    last_test_at INTEGER, last_test_status TEXT, updated_at INTEGER NOT NULL
                );
                INSERT INTO ai_assistant_settings(id,updated_at) VALUES(1,unixepoch()*1000);
                CREATE TABLE ai_usage_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, created_at INTEGER NOT NULL,
                    local_day TEXT NOT NULL, model TEXT NOT NULL, operation TEXT NOT NULL,
                    status TEXT NOT NULL CHECK(status IN ('success','failure')),
                    input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0,
                    error_code TEXT, duration_ms INTEGER NOT NULL DEFAULT 0
                );
                CREATE INDEX ai_usage_events_day_idx ON ai_usage_events(local_day,created_at);
                CREATE TABLE ai_response_cache (
                    cache_key TEXT PRIMARY KEY, model TEXT NOT NULL, prompt_version TEXT NOT NULL,
                    content_hash TEXT NOT NULL, response_json TEXT NOT NULL, created_at INTEGER NOT NULL,
                    expires_at INTEGER NOT NULL
                );
            `);
        },
    },
    {
        version: 9,
        name: 'ai_analysis_queue_reviews_preferences',
        up(db) {
            db.exec(`
                CREATE TABLE ai_analysis_templates (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE,
                    description TEXT NOT NULL DEFAULT '', instructions TEXT NOT NULL DEFAULT '',
                    kind TEXT NOT NULL DEFAULT 'custom', favorite INTEGER NOT NULL DEFAULT 0 CHECK(favorite IN (0,1)),
                    builtin INTEGER NOT NULL DEFAULT 0 CHECK(builtin IN (0,1)), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
                );
                CREATE TABLE ai_preferences (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    scope_type TEXT NOT NULL CHECK(scope_type IN ('global','series','content_type')),
                    scope_key TEXT NOT NULL DEFAULT '', instruction TEXT NOT NULL,
                    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
                );
                CREATE INDEX ai_preferences_scope_idx ON ai_preferences(active,scope_type,scope_key);
                CREATE TABLE ai_analysis_jobs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    kind TEXT NOT NULL CHECK(kind IN ('series','episodes','custom')),
                    status TEXT NOT NULL CHECK(status IN ('queued','running','paused','completed','cancelled','failed','interrupted')),
                    series_slug TEXT NOT NULL, instructions TEXT NOT NULL DEFAULT '', template_id INTEGER REFERENCES ai_analysis_templates(id) ON DELETE SET NULL,
                    dimension_keys_json TEXT NOT NULL DEFAULT '[]',
                    force_refresh INTEGER NOT NULL DEFAULT 0 CHECK(force_refresh IN (0,1)), pause_reason TEXT,
                    requested INTEGER NOT NULL DEFAULT 0, processed INTEGER NOT NULL DEFAULT 0, completed INTEGER NOT NULL DEFAULT 0,
                    failed INTEGER NOT NULL DEFAULT 0, cache_hits INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER, updated_at INTEGER NOT NULL
                );
                CREATE INDEX ai_analysis_jobs_state_idx ON ai_analysis_jobs(status,created_at);
                CREATE TABLE ai_analysis_results (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, job_id INTEGER NOT NULL REFERENCES ai_analysis_jobs(id) ON DELETE CASCADE,
                    target_type TEXT NOT NULL CHECK(target_type IN ('series','episode')),
                    target_id TEXT NOT NULL, series_slug TEXT NOT NULL,
                    state TEXT NOT NULL CHECK(state IN ('pending_review','insufficient','approved','rejected','ignored','conflict')),
                    confidence TEXT NOT NULL CHECK(confidence IN ('high','moderate','low','insufficient')),
                    response_json TEXT NOT NULL, sources_json TEXT NOT NULL DEFAULT '[]',
                    model TEXT NOT NULL, prompt_version TEXT NOT NULL, cache_key TEXT NOT NULL,
                    classification_version INTEGER NOT NULL DEFAULT 0, review_note TEXT,
                    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, reviewed_at INTEGER
                );
                CREATE INDEX ai_analysis_results_state_idx ON ai_analysis_results(state,created_at);
                CREATE INDEX ai_analysis_results_target_idx ON ai_analysis_results(target_type,target_id,created_at);
                CREATE TABLE ai_analysis_items (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, job_id INTEGER NOT NULL REFERENCES ai_analysis_jobs(id) ON DELETE CASCADE,
                    target_type TEXT NOT NULL CHECK(target_type IN ('series','episode')), target_id TEXT NOT NULL,
                    series_slug TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('queued','running','completed','insufficient','failed','unknown','cancelled')),
                    context_json TEXT NOT NULL, result_id INTEGER REFERENCES ai_analysis_results(id) ON DELETE SET NULL,
                    error_code TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
                    UNIQUE(job_id,target_type,target_id)
                );
                CREATE INDEX ai_analysis_items_queue_idx ON ai_analysis_items(job_id,status,id);
                CREATE TABLE ai_review_applications (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, result_id INTEGER NOT NULL REFERENCES ai_analysis_results(id) ON DELETE CASCADE,
                    target_type TEXT NOT NULL, target_id TEXT NOT NULL, batch_id TEXT NOT NULL,
                    categories_json TEXT NOT NULL DEFAULT '[]', scales_json TEXT NOT NULL DEFAULT '[]', characters_json TEXT NOT NULL DEFAULT '[]',
                    metadata_version_after INTEGER NOT NULL, created_at INTEGER NOT NULL, undone_at INTEGER
                );
                CREATE INDEX ai_review_application_result_idx ON ai_review_applications(result_id,created_at);
                CREATE TABLE ai_review_decisions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, result_id INTEGER NOT NULL REFERENCES ai_analysis_results(id) ON DELETE CASCADE,
                    decision TEXT NOT NULL CHECK(decision IN ('approved','edited','rejected','ignored','undone')),
                    decision_json TEXT NOT NULL DEFAULT '{}', use_for_future INTEGER NOT NULL DEFAULT 0 CHECK(use_for_future IN (0,1)), created_at INTEGER NOT NULL
                );
            `);
            const now=Date.now(),insert=db.prepare('INSERT INTO ai_analysis_templates(name,description,instructions,kind,favorite,builtin,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)');
            const templates=[
                ['Madrugada tranquila','Conteúdos calmos para o período da madrugada.','Encontre conteúdos com pouca agitação e atmosfera confortável para assistir durante a madrugada.','custom'],
                ['Dia de chuva','Atmosfera acolhedora em dias chuvosos.','Identifique episódios com clima narrativo acolhedor, introspectivo ou adequado a um dia de chuva.','custom'],
                ['Especial Halloween','Temas de Halloween, mesmo sem ser especial oficial.','Identifique evidências explícitas de Halloween, fantasmas, monstros ou terror leve. Diferencie tema de um especial oficial.','custom'],
                ['Especial Natal','Temas natalinos e de fim de ano.','Identifique evidências explícitas de Natal ou festas de fim de ano. Não infira pelo cenário isolado.','custom'],
                ['Sábado de manhã','Conteúdos adequados a uma sessão matinal.','Procure conteúdos leves, energéticos e familiares que possam combinar com uma programação de sábado pela manhã.','custom'],
                ['Nostalgia Cartoon','Características de animação e humor nostálgicos.','Observe referências, estilo visual descrito nos metadados e temas associados à nostalgia. Não invente fatos visuais ausentes.','custom'],
                ['Episódios para dormir','Conteúdos de baixa intensidade.','Procure episódios tranquilos, com baixa energia e pouca ação, sem presumir efeitos terapêuticos.','custom'],
                ['Personagem específico','Busque um personagem informado nas instruções.','Identifique somente personagens explicitamente presentes nas fontes fornecidas.','custom'],
                ['Episódios de férias','Temas de férias e viagens.','Procure evidências textuais de férias, viagens, descanso escolar ou atividades sazonais.','custom'],
                ['Episódios musicais','Conteúdos com música como elemento narrativo.','Identifique música, apresentações ou competição musical quando constarem nas fontes.','custom']
            ];for(const [name,description,instructions,kind] of templates)insert.run(name,description,instructions,kind,name==='Madrugada tranquila'?1:0,1,now,now);
        },
    },
    {
        version: 10,
        name: 'ai_processing_progress_and_activity',
        up(db) {
            db.exec(`
                ALTER TABLE ai_analysis_jobs ADD COLUMN stage TEXT NOT NULL DEFAULT 'queued';
                ALTER TABLE ai_analysis_jobs ADD COLUMN current_label TEXT;
                ALTER TABLE ai_analysis_items ADD COLUMN request_count INTEGER NOT NULL DEFAULT 0;
                ALTER TABLE ai_analysis_items ADD COLUMN input_tokens INTEGER NOT NULL DEFAULT 0;
                ALTER TABLE ai_analysis_items ADD COLUMN output_tokens INTEGER NOT NULL DEFAULT 0;
                CREATE TABLE ai_activity_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    job_id INTEGER NOT NULL REFERENCES ai_analysis_jobs(id) ON DELETE CASCADE,
                    item_id INTEGER REFERENCES ai_analysis_items(id) ON DELETE SET NULL,
                    event_type TEXT NOT NULL,
                    message TEXT NOT NULL,
                    created_at INTEGER NOT NULL
                );
                CREATE INDEX ai_activity_job_idx ON ai_activity_events(job_id,id);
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
