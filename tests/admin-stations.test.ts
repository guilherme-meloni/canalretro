import { strict as assert } from 'node:assert';
import { after, before, test } from 'node:test';
import Fastify, { FastifyInstance } from 'fastify';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyMigrations } from '../src/db/migrations';
import { stationAdminRoutes } from '../src/routes/admin-stations';

let app: FastifyInstance;
let db: Database.Database;
let directory: string;

before(async () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'canalretro-v6-admin-'));
    db = new Database(path.join(directory, 'test.db'));
    db.exec(`
        CREATE TABLE media (id INTEGER PRIMARY KEY, slug_serie TEXT NOT NULL, titulo TEXT NOT NULL);
        CREATE TABLE bumpers (id INTEGER PRIMARY KEY, slug TEXT NOT NULL, caminho_arquivo TEXT NOT NULL);
        CREATE TABLE chamadas (id INTEGER PRIMARY KEY, slug_atual TEXT, slug_proximo TEXT, caminho_arquivo TEXT NOT NULL);
        CREATE TABLE schedule (id INTEGER PRIMARY KEY, canal TEXT NOT NULL, start_time INTEGER NOT NULL, end_time INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'queued');
        INSERT INTO media VALUES (1, 'serie-a', 'Ep 1');
        INSERT INTO bumpers VALUES (1, 'bumper-a', '/tmp/bumper.mp4');
        INSERT INTO chamadas VALUES (1, NULL, 'serie-a', '/tmp/call.mp4');
    `);
    await applyMigrations(db, path.join(directory, 'test.db'));
    app = Fastify();
    app.decorateRequest('session', null);
    app.addHook('onRequest', async request => { (request as any).session = { authenticated: true }; });
    app.register(stationAdminRoutes(db));
    await app.ready();
});

after(async () => {
    await app.close();
    db.close();
    fs.rmSync(directory, { recursive: true, force: true });
});

test('station routes reject unauthenticated callers', async () => {
    const unauthenticated = Fastify();
    unauthenticated.decorateRequest('session', null);
    unauthenticated.addHook('onRequest', async request => { (request as any).session = { authenticated: false }; });
    unauthenticated.register(stationAdminRoutes(db));
    await unauthenticated.ready();
    const response = await unauthenticated.inject({ method: 'GET', url: '/api/admin/stations' });
    assert.equal(response.statusCode, 401);
    await unauthenticated.close();
});

test('creates stations and rejects malformed slugs', async () => {
    const invalid = await app.inject({ method: 'POST', url: '/api/admin/stations', payload: { name: 'Bad', slug: 'Bad slug' } });
    assert.equal(invalid.statusCode, 400);
    const created = await app.inject({ method: 'POST', url: '/api/admin/stations', payload: { name: 'Teste', slug: 'teste', active: true } });
    assert.equal(created.statusCode, 201);
    assert.equal(created.json().slug, 'teste');
});

test('stores station library associations atomically and rejects unknown media', async () => {
    const station = (db.prepare("SELECT id FROM stations WHERE slug = 'teste'").get() as any).id;
    const invalid = await app.inject({ method: 'PUT', url: `/api/admin/stations/${station}/library`, payload: { series: ['inexistente'], bumpers: [], calls: [] } });
    assert.equal(invalid.statusCode, 400);
    const response = await app.inject({ method: 'PUT', url: `/api/admin/stations/${station}/library`, payload: { series: ['serie-a'], bumpers: [1], calls: [1] } });
    assert.equal(response.statusCode, 200);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM station_series WHERE station_id = ?').get(station) as any).n, 1);
});

test('creates blocks, returns active preview and validates interval bounds', async () => {
    const station = (db.prepare("SELECT id FROM stations WHERE slug = 'teste'").get() as any).id;
    const bad = await app.inject({ method: 'POST', url: `/api/admin/stations/${station}/blocks`, payload: {
        name: 'Bad', start_time: '08:00', end_time: '09:00', weekdays: [1], interval_min_seconds: 80, interval_max_seconds: 10,
    } });
    assert.equal(bad.statusCode, 400);
    const created = await app.inject({ method: 'POST', url: `/api/admin/stations/${station}/blocks`, payload: {
        name: 'Bom Dia', start_time: '08:00', end_time: '10:00', weekdays: [1, 2, 3, 4, 5], active: true,
    } });
    assert.equal(created.statusCode, 201);
    assert.equal(created.json().name, 'Bom Dia');
    const list = await app.inject({ method: 'GET', url: `/api/admin/stations/${station}/blocks` });
    assert.equal(list.json().length, 1);
});
