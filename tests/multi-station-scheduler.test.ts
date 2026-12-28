import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyMigrations } from '../src/db/migrations';
import { MultiStationScheduler } from '../src/services/multi-station-scheduler';

test('shares one scheduler while keeping five station queues and histories isolated across 24 hours', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'canalretro-scheduler-'));
    const dbPath = path.join(directory, 'test.db');
    const db = new Database(dbPath);
    try {
        db.exec(`
            CREATE TABLE media (id INTEGER PRIMARY KEY, slug_serie TEXT NOT NULL, titulo TEXT NOT NULL, caminho_arquivo TEXT NOT NULL,
                duracao_segundos INTEGER NOT NULL, faixas_permitidas TEXT, ultima_exibicao INTEGER DEFAULT 0, total_exibicoes INTEGER DEFAULT 0);
            CREATE TABLE bumpers (id INTEGER PRIMARY KEY, slug TEXT NOT NULL, caminho_arquivo TEXT NOT NULL, duracao_segundos INTEGER NOT NULL, faixas_permitidas TEXT NOT NULL);
            CREATE TABLE chamadas (id INTEGER PRIMARY KEY, slug_atual TEXT, slug_proximo TEXT, caminho_arquivo TEXT NOT NULL, duracao_segundos INTEGER NOT NULL);
            CREATE TABLE schedule (id INTEGER PRIMARY KEY AUTOINCREMENT, bloco_id TEXT, tipo TEXT NOT NULL, media_id INTEGER,
                slug_serie TEXT, caminho_arquivo TEXT NOT NULL, seek_inicio REAL DEFAULT 0, seek_fim REAL, start_time INTEGER NOT NULL,
                end_time INTEGER NOT NULL, status TEXT DEFAULT 'queued', faixa_horaria TEXT, ordem_no_bloco INTEGER, canal TEXT NOT NULL DEFAULT 'retro');
        `);
        await applyMigrations(db, dbPath);
        const stationIds = ['station-cartoon-network', 'station-nickelodeon', 'station-disney-channel', 'station-disney-xd', 'station-tv-cultura'];
        db.prepare('UPDATE stations SET active = 1, legacy_channel = NULL').run();
        const addMedia = db.prepare(`INSERT INTO media (id, slug_serie, titulo, caminho_arquivo, duracao_segundos, faixas_permitidas)
            VALUES (?, ?, ?, ?, 3600, '["manha","tarde","noite","madrugada"]')`);
        const addMembership = db.prepare('INSERT INTO station_series (station_id, slug_serie, created_at) VALUES (?, ?, ?)');
        const addBlock = db.prepare(`INSERT INTO station_blocks (id, station_id, name, start_time, end_time, weekdays_json, active, created_at, updated_at)
            VALUES (?, ?, '全天', '00:00', '00:00', '[0,1,2,3,4,5,6]', 1, 1, 1)`);
        const addBumper = db.prepare("INSERT INTO bumpers VALUES (?, ?, ?, 5, '[\"manha\",\"tarde\",\"noite\",\"madrugada\"]')");
        const addStationBumper = db.prepare('INSERT INTO station_bumpers (station_id, bumper_id, created_at) VALUES (?, ?, 1)');
        const addCall = db.prepare('INSERT INTO chamadas VALUES (?, NULL, ?, ?, 3)');
        const addStationCall = db.prepare('INSERT INTO station_calls (station_id, call_id, created_at) VALUES (?, ?, 1)');
        const addBlockCall = db.prepare("INSERT INTO station_block_calls (block_id, call_id, rule) VALUES (?, ?, 'allow')");
        const enableInterval = db.prepare('UPDATE station_blocks SET interval_min_seconds = 1, interval_max_seconds = 30 WHERE id = ?');
        const addRule = db.prepare("INSERT INTO station_block_series (block_id, slug_serie, rule) VALUES (?, ?, 'allow')");
        stationIds.forEach((stationId, stationIndex) => {
            for (let ep = 0; ep < 3; ep++) {
                const slug = `station${stationIndex}-series${ep}`;
                const mediaId = stationIndex * 10 + ep + 1;
                addMedia.run(mediaId, slug, `Episode ${ep}`, `/station-${stationIndex}/episode-${ep}.mp4`);
                addMembership.run(stationId, slug, 1);
            }
            const blockId = `block-${stationIndex}`;
            addBlock.run(blockId, stationId);
            enableInterval.run(blockId);
            for (let ep = 0; ep < 3; ep++) addRule.run(blockId, `station${stationIndex}-series${ep}`);
            const bumperId = stationIndex + 1;
            addBumper.run(bumperId, `bumper-${stationIndex}`, `/station-${stationIndex}/bumper.mp4`);
            addStationBumper.run(stationId, bumperId);
            const callId = stationIndex + 1;
            addCall.run(callId, `station${stationIndex}-series0`, `/station-${stationIndex}/call.mp4`);
            addStationCall.run(stationId, callId);
            addBlockCall.run(blockId, callId);
        });

        let now = Date.UTC(2026, 11, 21, 0, 0, 0);
        let queryCount = 0;
        let maxQueuePerStation = 0;
        const scheduler = new MultiStationScheduler(db, { now: () => now, queueTarget: 8, maxItemsPerRun: 4, pick: items => items[0]!, onQuery: () => { queryCount++; } });
        for (let minute = 0; minute <= 24 * 60; minute += 5) {
            now = Date.UTC(2026, 11, 21, 0, minute, 0);
            scheduler.run();
            const queuedByStation = db.prepare("SELECT station_id, COUNT(*) AS n FROM schedule WHERE status = 'queued' AND station_id IS NOT NULL GROUP BY station_id").all() as any[];
            maxQueuePerStation = Math.max(maxQueuePerStation, ...queuedByStation.map(row => row.n), 0);
        }
        const schedRows = db.prepare(`SELECT station_id, COUNT(*) AS n, MIN(start_time) AS first, MAX(end_time) AS last
            FROM schedule WHERE station_id IS NOT NULL GROUP BY station_id`).all() as any[];
        assert.equal(schedRows.length, 5);
        assert.ok(schedRows.every(row => row.n > 20));
        assert.equal((db.prepare('SELECT COUNT(*) AS n FROM schedule WHERE station_id IS NOT NULL AND status = \'queued\'').get() as any).n <= 55, true);
        for (const stationId of stationIds) {
            const items = db.prepare('SELECT * FROM schedule WHERE station_id = ? ORDER BY start_time, id').all(stationId) as any[];
            assert.ok(items.length > 20);
            for (let i = 1; i < items.length; i++) {
                assert.equal(items[i - 1].end_time, items[i].start_time, `${stationId} gap/overlap at ${i}`);
                assert.equal(items[i].canal, `station:${stationId}`);
            }
            const stationIndex = stationIds.indexOf(stationId);
            const owned = new Set(Array.from({ length: 3 }, (_, ep) => stationIndex * 10 + ep + 1));
            assert.ok(items.filter(item => item.tipo === 'episodio_completo').every(item => owned.has(item.media_id)), `${stationId} leaked episodes`);
            assert.ok(items.filter(item => item.tipo === 'bumper').every(item => item.media_id === stationIndex + 1), `${stationId} leaked bumpers`);
            assert.ok(items.some(item => item.tipo === 'bumper'), `${stationId} did not schedule its authorized bumper`);
            assert.ok(items.filter(item => item.tipo === 'chamada').every(item => item.media_id === stationIndex + 1), `${stationId} leaked calls`);
        }
        const beforeRestart = (db.prepare("SELECT COUNT(*) AS n FROM schedule WHERE status = 'queued'").get() as any).n;
        new MultiStationScheduler(db, { now: () => now, pick: items => items[0]! }).run();
        const afterRestart = (db.prepare("SELECT COUNT(*) AS n FROM schedule WHERE status = 'queued'").get() as any).n;
        assert.equal(afterRestart, beforeRestart, 'restart must not duplicate queued station items');
        db.prepare("UPDATE stations SET active = 0 WHERE id = 'station-tv-cultura'").run();
        db.prepare(`INSERT INTO stations (id,name,slug,active,timezone,created_at,updated_at)
            VALUES ('station-empty','Empty','empty',1,'UTC',1,1)`).run();
        const inactiveBefore = (db.prepare("SELECT COUNT(*) AS n FROM schedule WHERE station_id = 'station-tv-cultura'").get() as any).n;
        new MultiStationScheduler(db, { now: () => now, pick: items => items[0]! }).run();
        assert.equal((db.prepare("SELECT COUNT(*) AS n FROM schedule WHERE station_id = 'station-tv-cultura'").get() as any).n, inactiveBefore);
        assert.equal((db.prepare("SELECT COUNT(*) AS n FROM schedule WHERE station_id = 'station-empty'").get() as any).n, 0);
        assert.ok(queryCount < 20000, `unexpected SQL volume: ${queryCount}`);
        const memory = process.memoryUsage().heapUsed;
        const dbBytes = fs.statSync(dbPath).size;
        assert.ok(memory < 512 * 1024 * 1024, `heap too high: ${memory}`);
        assert.ok(dbBytes < 8 * 1024 * 1024, `synthetic DB too large: ${dbBytes}`);
        assert.equal(db.prepare('SELECT COUNT(*) AS n FROM schedule WHERE station_id = ?').get('station-nickelodeon') !== undefined, true);
        console.log(JSON.stringify({ simulationHours: 24, stations: schedRows.length, scheduleRows: schedRows.reduce((sum, row) => sum + row.n, 0), queryCount, maxQueuePerStation, heapUsedBytes: memory, databaseBytes: dbBytes }));
    } finally {
        db.close();
        fs.rmSync(directory, { recursive: true, force: true });
    }
});
