import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyMigrations } from '../src/db/migrations';

test('migrates a v5-shaped database without losing legacy rows and is repeatable', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'canalretro-v6-migration-'));
    const dbPath = path.join(directory, 'canalretro.db');
    const db = new Database(dbPath);
    try {
        db.exec(`
            CREATE TABLE media (id INTEGER PRIMARY KEY, slug_serie TEXT NOT NULL, titulo TEXT NOT NULL);
            CREATE TABLE bumpers (id INTEGER PRIMARY KEY, slug TEXT NOT NULL, caminho_arquivo TEXT NOT NULL);
            CREATE TABLE chamadas (id INTEGER PRIMARY KEY, slug_atual TEXT, slug_proximo TEXT, caminho_arquivo TEXT NOT NULL);
            CREATE TABLE schedule (id INTEGER PRIMARY KEY, canal TEXT NOT NULL DEFAULT 'retro', start_time INTEGER NOT NULL, end_time INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'queued');
            INSERT INTO media VALUES (41, 'serie-a', 'Episódio existente');
            INSERT INTO bumpers VALUES (7, 'generico', '/fake/bumper.mp4');
            INSERT INTO chamadas VALUES (9, NULL, 'serie-a', '/fake/chamada.mp4');
            INSERT INTO schedule VALUES (11, 'retro', 1000, 2000, 'queued');
        `);

        await applyMigrations(db, dbPath);
        const backupFiles = fs.readdirSync(directory).filter(file => file.endsWith('.bak'));
        assert.equal(backupFiles.length, 1);
        assert.equal((db.prepare('SELECT titulo FROM media WHERE id = 41').get() as any).titulo, 'Episódio existente');
        assert.equal((db.prepare('SELECT canal FROM schedule WHERE id = 11').get() as any).canal, 'retro');
        assert.equal((db.prepare('SELECT station_id FROM schedule WHERE id = 11').get() as any).station_id, 'station-cartoon-network');
        assert.equal((db.prepare('SELECT COUNT(*) AS n FROM stations').get() as any).n, 5);
        assert.equal((db.prepare('SELECT COUNT(*) AS n FROM station_series').get() as any).n, 1);
        assert.equal((db.prepare('SELECT COUNT(*) AS n FROM station_bumpers').get() as any).n, 1);
        assert.equal((db.prepare('SELECT COUNT(*) AS n FROM station_calls').get() as any).n, 1);
        assert.equal((db.prepare('SELECT COUNT(*) AS n FROM station_blocks').get() as any).n, 0);
        assert.deepEqual(db.pragma('foreign_key_check'), []);
        assert.throws(() => db.prepare('INSERT INTO station_series (station_id, slug_serie, created_at) VALUES (?, ?, ?)').run('missing-station', 'serie-a', 1));

        await applyMigrations(db, dbPath);
        assert.equal((db.prepare('SELECT COUNT(*) AS n FROM schema_migrations').get() as any).n, 10);
        assert.equal(fs.readdirSync(directory).filter(file => file.endsWith('.bak')).length, 1);
    } finally {
        db.close();
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('upgrades a database with v1 and v2 already recorded, then safely reapplies v3', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'canalretro-v6-partial-'));
    const dbPath = path.join(directory, 'canalretro.db');
    const db = new Database(dbPath);
    try {
        db.exec(`
            CREATE TABLE media (id INTEGER PRIMARY KEY, slug_serie TEXT NOT NULL, titulo TEXT NOT NULL);
            CREATE TABLE bumpers (id INTEGER PRIMARY KEY, slug TEXT NOT NULL, caminho_arquivo TEXT NOT NULL);
            CREATE TABLE chamadas (id INTEGER PRIMARY KEY, slug_atual TEXT, slug_proximo TEXT, caminho_arquivo TEXT NOT NULL);
            CREATE TABLE schedule (id INTEGER PRIMARY KEY, canal TEXT NOT NULL, start_time INTEGER NOT NULL, end_time INTEGER NOT NULL, status TEXT NOT NULL);
            INSERT INTO media VALUES (5, 'classic', 'Ep');
            INSERT INTO schedule VALUES (22, 'retro', 100, 200, 'queued');
        `);
        await applyMigrations(db, dbPath, 2);
        assert.equal((db.prepare('SELECT COUNT(*) AS n FROM schema_migrations').get() as any).n, 2);
        await applyMigrations(db, dbPath);
        await applyMigrations(db, dbPath);
        assert.equal((db.prepare('SELECT COUNT(*) AS n FROM schema_migrations').get() as any).n, 10);
        assert.deepEqual(db.pragma('foreign_key_check'), []);
        assert.ok((db.pragma('table_info(episode_match_candidates)') as any[]).some(column=>column.name==='catalog_episode_id'));
        assert.equal((db.prepare('SELECT station_id FROM schedule WHERE id = 22').get() as any).station_id, 'station-cartoon-network');
        assert.equal((db.prepare("SELECT name FROM stations WHERE legacy_channel = 'retro'").get() as any).name, 'Cartoon Network');
        assert.deepEqual(db.pragma('foreign_key_check'), []);
    } finally {
        db.close();
        fs.rmSync(directory, { recursive: true, force: true });
    }
});
