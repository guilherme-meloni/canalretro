import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const dbPath = path.join(__dirname, '../data/canalretro.db');
const dbDir = path.dirname(dbPath);

if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');

db.exec(`
    CREATE TABLE IF NOT EXISTS media (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug_serie TEXT NOT NULL,
        temporada INTEGER,
        episodio INTEGER,
        titulo TEXT,
        sinopse TEXT,
        caminho_arquivo TEXT NOT NULL UNIQUE,
        duracao_segundos REAL NOT NULL,
        thumb_path TEXT,
        faixas_permitidas TEXT, -- JSON array
        ultima_exibicao INTEGER DEFAULT 0,
        total_exibicoes INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS bumpers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL,
        caminho_arquivo TEXT NOT NULL UNIQUE,
        duracao_segundos REAL NOT NULL,
        faixas_permitidas TEXT, -- JSON array
        peso_serie_slug TEXT,
        segmentos TEXT -- JSON array of {inicio, fim, label}
    );

    CREATE TABLE IF NOT EXISTS chamadas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug_atual TEXT,
        slug_proximo TEXT,
        caminho_arquivo TEXT NOT NULL UNIQUE,
        duracao_segundos REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schedule (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        bloco_id TEXT NOT NULL,
        tipo TEXT NOT NULL, -- episodio_parte | bumper | chamada
        media_id INTEGER,
        slug_serie TEXT,
        caminho_arquivo TEXT NOT NULL,
        seek_inicio REAL NOT NULL,
        seek_fim REAL NOT NULL,
        start_time INTEGER NOT NULL,
        end_time INTEGER NOT NULL,
        status TEXT DEFAULT 'queued', -- 'queued' (na fila), 'playing' (sendo exibido), 'finished' (concluído)
        faixa_horaria TEXT,
        ordem_no_bloco INTEGER
    );

    CREATE TABLE IF NOT EXISTS history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        media_id INTEGER,
        tipo TEXT,
        start_time INTEGER,
        end_time INTEGER
    );

    CREATE TABLE IF NOT EXISTS serie_channels (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug_serie TEXT NOT NULL UNIQUE,
        episodio_atual_id INTEGER,
        start_time INTEGER,
        end_time INTEGER,
        shuffle_restante TEXT, -- JSON array de media_ids
        shuffle_anterior_ultimo_id INTEGER
    );
`);

console.log('Database initialized successfully at', dbPath);
db.close();
 shuffle_restante TEXT, -- JSON array de media_ids
        shuffle_anterior_ultimo_id INTEGER
    );
`);

console.log('Database initialized successfully at', dbPath);
db.close();
