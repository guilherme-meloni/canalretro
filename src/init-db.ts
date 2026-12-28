import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { applyMigrations } from './db/migrations';

const dbPath = process.env.CANALRETRO_DB_PATH || path.join(__dirname, '../data/canalretro.db');

const initDb = async () => {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('busy_timeout = 5000');

    try {
        db.transaction(() => {
            // Colunas alinhadas com o que scheduler.ts / movie-scheduler.ts realmente
            // inserem (o schema anterior estava desatualizado em relação ao código).
            // `canal` separa as filas independentes: 'retro' | 'filmes' | 'dormir'.
            db.exec(`
                CREATE TABLE IF NOT EXISTS schedule (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    bloco_id TEXT,
                    tipo TEXT NOT NULL, -- 'episodio_parte', 'filme', 'episodio_completo', 'bumper', 'chamada'
                    media_id INTEGER NULL, -- FK para media OU filmes, dependendo do tipo/canal
                    slug_serie TEXT NULL,
                    caminho_arquivo TEXT NOT NULL,
                    seek_inicio REAL DEFAULT 0,
                    seek_fim REAL,
                    start_time INTEGER NOT NULL,
                    end_time INTEGER NOT NULL,
                    status TEXT DEFAULT 'queued', -- 'queued', 'playing', 'finished'
                    faixa_horaria TEXT NULL,
                    ordem_no_bloco INTEGER,
                    canal TEXT NOT NULL DEFAULT 'retro'
                );
            `);

            // Create media table
            db.exec(`
                CREATE TABLE IF NOT EXISTS media (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    slug_serie TEXT NOT NULL,
                    titulo TEXT NOT NULL,
                    temporada INTEGER NULL,
                    episodio INTEGER NULL,
                    sinopse TEXT NULL,
                    caminho_arquivo TEXT NOT NULL,
                    thumb_path TEXT NULL,
                    duracao_segundos INTEGER NULL,
                    faixas_permitidas TEXT,
                    ultima_exibicao INTEGER DEFAULT 0,
                    total_exibicoes INTEGER DEFAULT 0,
                    shuffle_restante TEXT, -- JSON array of media_ids
                    shuffle_anterior_ultimo_id INTEGER
                );
            `);

            // Create filmes table — catálogo de filmes, sem conceito de temporada/episódio
            db.exec(`
                CREATE TABLE IF NOT EXISTS filmes (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    titulo TEXT NOT NULL,
                    sinopse TEXT NULL,
                    caminho_arquivo TEXT NOT NULL UNIQUE,
                    thumb_path TEXT NULL,
                    duracao_segundos INTEGER NOT NULL,
                    faixas_permitidas TEXT NOT NULL,
                    ultima_exibicao INTEGER DEFAULT 0,
                    total_exibicoes INTEGER DEFAULT 0
                );
            `);

            // Create bumpers table
            db.exec(`
                CREATE TABLE IF NOT EXISTS bumpers (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    slug TEXT NOT NULL,
                    caminho_arquivo TEXT NOT NULL,
                    duracao_segundos INTEGER NOT NULL,
                    faixas_permitidas TEXT NOT NULL,
                    peso_serie_slug TEXT
                );
            `);

            // Create chamadas table
            db.exec(`
                CREATE TABLE IF NOT EXISTS chamadas (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    slug_atual TEXT,
                    slug_proximo TEXT,
                    caminho_arquivo TEXT NOT NULL,
                    duracao_segundos INTEGER NOT NULL
                );
            `);

            // Create serie_channels table
            db.exec(`
                CREATE TABLE IF NOT EXISTS serie_channels (
                    slug_serie TEXT PRIMARY KEY,
                    episodio_atual_id INTEGER NOT NULL,
                    start_time INTEGER NOT NULL,
                    end_time INTEGER NOT NULL,
                    shuffle_restante TEXT, -- JSON array of media_ids
                    shuffle_anterior_ultimo_id INTEGER
                );
            `);

            const columns = db.pragma('table_info(schedule)') as { name: string }[];
            if (!columns.some(column => column.name === 'canal')) {
                db.exec("ALTER TABLE schedule ADD COLUMN canal TEXT NOT NULL DEFAULT 'retro'");
            }
        })();
        await applyMigrations(db, dbPath);
    } finally {
        db.close();
    }
    console.log('Database initialized successfully at', dbPath);
};

export { initDb };

if (require.main === module) {
    initDb().catch(error => {
        console.error('Database initialization failed:', error);
        process.exitCode = 1;
    });
}
