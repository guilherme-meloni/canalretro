import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(__dirname, '../data/canalretro.db');

const initDb = () => {
    const db = new Database(dbPath);

    // Drop tables if they exist to ensure a fresh start
    db.exec("DROP TABLE IF EXISTS schedule");
    db.exec("DROP TABLE IF EXISTS media");
    db.exec("DROP TABLE IF EXISTS serie_channels");

    // Create schedule table
    db.exec(`
        CREATE TABLE schedule (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tipo TEXT NOT NULL, -- 'episodio', 'filme', 'canal'
            caminho_arquivo TEXT NOT NULL,
            start_time INTEGER NOT NULL,
            end_time INTEGER NOT NULL,
            seek_inicio REAL DEFAULT 0,
            status TEXT DEFAULT 'queued', -- 'queued', 'playing', 'finished'
            media_id INTEGER NULL, -- FK to media table for episodes/movies
            faixa_horaria TEXT NULL -- e.g., 'prime-time', 'late-night'
        );
    `);

    // Create media table
    db.exec(`
        CREATE TABLE media (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            slug_serie TEXT NOT NULL,
            titulo TEXT NOT NULL,
            temporada INTEGER NULL,
            episodio INTEGER NULL,
            sinopse TEXT NULL,
            caminho_arquivo TEXT NOT NULL,
            thumb_path TEXT NULL,
            duration_seconds INTEGER NULL,
            shuffle_restante TEXT, -- JSON array of media_ids
            shuffle_anterior_ultimo_id INTEGER
        );
    `);

    // Create serie_channels table
    db.exec(`
        CREATE TABLE serie_channels (
            slug_serie TEXT PRIMARY KEY,
            episodio_atual_id INTEGER NOT NULL,
            start_time INTEGER NOT NULL,
            end_time INTEGER NOT NULL,
            shuffle_restante TEXT -- JSON array of media_ids
        );
    `);

    console.log('Database initialized successfully at', dbPath);
    db.close();
};

export { initDb };
