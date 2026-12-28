import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { findActiveStationBlock } from '../services/station-blocks';

export function stationAdminRoutes(db: Database.Database): FastifyPluginAsync {
    return async function stationAdminPlugin(app) {
    const stationCreateSchema = z.object({
        name: z.string().trim().min(1).max(120),
        slug: z.string().trim().min(1).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
        description: z.string().max(2000).optional().default(''),
        logo_path: z.string().max(500).nullable().optional(),
        primary_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#fabd2f'),
        secondary_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#282828'),
        active: z.boolean().optional().default(false),
        timezone: z.string().min(1).max(100).optional().default('America/Sao_Paulo'),
    });

    app.get('/api/admin/stations', async (request, reply) => {
        if (!((request as any).session as any).authenticated) return reply.status(401).send('Unauthorized');
        return db.prepare('SELECT * FROM stations ORDER BY name COLLATE NOCASE').all();
    });

    app.post('/api/admin/stations', async (request, reply) => {
        if (!((request as any).session as any).authenticated) return reply.status(401).send('Unauthorized');
        const parsed = stationCreateSchema.safeParse(request.body);
        if (!parsed.success) return reply.code(400).send({ error: 'Invalid station', details: parsed.error.issues });
        const value = parsed.data;
        const id = `station-${randomUUID()}`;
        try {
            db.prepare(`INSERT INTO stations
                (id, name, slug, description, logo_path, primary_color, secondary_color, active, timezone, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
                .run(id, value.name, value.slug, value.description, value.logo_path ?? null,
                    value.primary_color, value.secondary_color, value.active ? 1 : 0, value.timezone, Date.now(), Date.now());
            return reply.code(201).send(db.prepare('SELECT * FROM stations WHERE id = ?').get(id));
        } catch (error: any) {
            if (error?.code === 'SQLITE_CONSTRAINT_UNIQUE') return reply.code(409).send({ error: 'Slug já cadastrado' });
            throw error;
        }
    });

    app.patch('/api/admin/stations/:id', async (request, reply) => {
        if (!((request as any).session as any).authenticated) return reply.status(401).send('Unauthorized');
        const { id } = request.params as { id: string };
        const station = db.prepare('SELECT * FROM stations WHERE id = ?').get(id) as any;
        if (!station) return reply.code(404).send({ error: 'Emissora não encontrada' });
        const patchSchema = stationCreateSchema.partial().omit({ slug: true });
        const parsed = patchSchema.safeParse(request.body);
        if (!parsed.success || Object.keys(parsed.data || {}).length === 0) {
            return reply.code(400).send({ error: 'Invalid station update', details: parsed.success ? [] : parsed.error.issues });
        }
        const value = parsed.data;
        const columns: Record<string, unknown> = { ...value };
        if (typeof columns.active === 'boolean') columns.active = columns.active ? 1 : 0;
        const entries = Object.entries(columns);
        db.prepare(`UPDATE stations SET ${entries.map(([key]) => `${key} = ?`).join(', ')}, updated_at = ? WHERE id = ?`)
            .run(...entries.map(([, val]) => val), Date.now(), id);
        return db.prepare('SELECT * FROM stations WHERE id = ?').get(id);
    });

    app.get('/api/admin/stations/:id/library', async (request, reply) => {
        if (!((request as any).session as any).authenticated) return reply.status(401).send('Unauthorized');
        const { id } = request.params as { id: string };
        if (!db.prepare('SELECT 1 FROM stations WHERE id = ?').get(id)) return reply.code(404).send({ error: 'Emissora não encontrada' });
        return {
            series: db.prepare(`SELECT slug_serie, allowed FROM station_series WHERE station_id = ? ORDER BY slug_serie`).all(id),
            bumpers: db.prepare(`SELECT b.id, b.slug, b.caminho_arquivo, sb.allowed FROM station_bumpers sb JOIN bumpers b ON b.id = sb.bumper_id WHERE sb.station_id = ? ORDER BY b.id`).all(id),
            calls: db.prepare(`SELECT c.id, c.slug_atual, c.slug_proximo, c.caminho_arquivo, sc.allowed FROM station_calls sc JOIN chamadas c ON c.id = sc.call_id WHERE sc.station_id = ? ORDER BY c.id`).all(id),
            available: {
                series: db.prepare('SELECT DISTINCT slug_serie FROM media ORDER BY slug_serie').all(),
                bumpers: db.prepare('SELECT id, slug, caminho_arquivo FROM bumpers ORDER BY id').all(),
                calls: db.prepare('SELECT id, slug_atual, slug_proximo, caminho_arquivo FROM chamadas ORDER BY id').all(),
            },
        };
    });

    const stationLibrarySchema = z.object({
        series: z.array(z.string().min(1).max(160)).max(10000),
        bumpers: z.array(z.number().int().positive()).max(10000),
        calls: z.array(z.number().int().positive()).max(10000),
    }).strict();

    app.put('/api/admin/stations/:id/library', async (request, reply) => {
        if (!((request as any).session as any).authenticated) return reply.status(401).send('Unauthorized');
        const { id } = request.params as { id: string };
        if (!db.prepare('SELECT 1 FROM stations WHERE id = ?').get(id)) return reply.code(404).send({ error: 'Emissora não encontrada' });
        const parsed = stationLibrarySchema.safeParse(request.body);
        if (!parsed.success) return reply.code(400).send({ error: 'Biblioteca inválida', details: parsed.error.issues });
        const value = parsed.data;
        const checkSeries = db.prepare('SELECT 1 FROM media WHERE slug_serie = ? LIMIT 1');
        const checkBumper = db.prepare('SELECT 1 FROM bumpers WHERE id = ?');
        const checkCall = db.prepare('SELECT 1 FROM chamadas WHERE id = ?');
        if (value.series.some(slug => !checkSeries.get(slug)) || value.bumpers.some(bumperId => !checkBumper.get(bumperId)) || value.calls.some(callId => !checkCall.get(callId))) {
            return reply.code(400).send({ error: 'A biblioteca inclui IDs ou slugs que não existem' });
        }

        const now = Date.now();
        const save = db.transaction(() => {
            db.prepare('DELETE FROM station_series WHERE station_id = ?').run(id);
            db.prepare('DELETE FROM station_bumpers WHERE station_id = ?').run(id);
            db.prepare('DELETE FROM station_calls WHERE station_id = ?').run(id);
            const seriesInsert = db.prepare('INSERT INTO station_series (station_id, slug_serie, created_at) VALUES (?, ?, ?)');
            for (const slug of new Set(value.series)) seriesInsert.run(id, slug, now);
            const bumperInsert = db.prepare('INSERT INTO station_bumpers (station_id, bumper_id, created_at) VALUES (?, ?, ?)');
            for (const bumperId of new Set(value.bumpers)) bumperInsert.run(id, bumperId, now);
            const callInsert = db.prepare('INSERT INTO station_calls (station_id, call_id, created_at) VALUES (?, ?, ?)');
            for (const callId of new Set(value.calls)) callInsert.run(id, callId, now);
        });
        save();
        return { success: true, station_id: id, series: new Set(value.series).size, bumpers: new Set(value.bumpers).size, calls: new Set(value.calls).size };
    });

    const clockTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
    const stationBlockSchema = z.object({
        name: z.string().trim().min(1).max(120),
        start_time: clockTime,
        end_time: clockTime,
        weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
        special_dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(366).default([]),
        visual_identity: z.string().max(200).nullable().default(null),
        interval_min_seconds: z.number().int().min(0).max(7200).default(0),
        interval_max_seconds: z.number().int().min(0).max(7200).default(0),
        repetition_rules: z.record(z.string(), z.unknown()).default({}),
        weights: z.record(z.string(), z.number().finite().min(0).max(10000)).default({}),
        active: z.boolean().default(false),
        priority: z.number().int().min(-1000).max(1000).default(0),
    }).refine(value => value.interval_max_seconds >= value.interval_min_seconds, {
        message: 'interval_max_seconds precisa ser maior ou igual ao mínimo', path: ['interval_max_seconds'],
    });

    app.get('/api/admin/stations/:id/blocks', async (request, reply) => {
        if (!((request as any).session as any).authenticated) return reply.status(401).send('Unauthorized');
        const { id } = request.params as { id: string };
        if (!db.prepare('SELECT 1 FROM stations WHERE id = ?').get(id)) return reply.code(404).send({ error: 'Emissora não encontrada' });
        const rows = db.prepare('SELECT * FROM station_blocks WHERE station_id = ? ORDER BY priority DESC, start_time, name').all(id) as any[];
        return rows.map(row => ({ ...row, weekdays: JSON.parse(row.weekdays_json), special_dates: JSON.parse(row.special_dates_json), repetition_rules: JSON.parse(row.repetition_rules_json), weights: JSON.parse(row.weights_json), weekdays_json: undefined, special_dates_json: undefined, repetition_rules_json: undefined, weights_json: undefined }));
    });

    app.get('/api/admin/stations/:id/blocks/active', async (request, reply) => {
        if (!((request as any).session as any).authenticated) return reply.status(401).send('Unauthorized');
        const { id } = request.params as { id: string };
        const query = request.query as { at?: string };
        const at = query.at === undefined ? Date.now() : Number(query.at);
        if (!Number.isSafeInteger(at) || at < 0) return reply.code(400).send({ error: 'Timestamp inválido' });
        if (!db.prepare('SELECT 1 FROM stations WHERE id = ?').get(id)) return reply.code(404).send({ error: 'Emissora não encontrada' });
        return { station_id: id, at, block: findActiveStationBlock(db, id, at) };
    });

    app.post('/api/admin/stations/:id/blocks', async (request, reply) => {
        if (!((request as any).session as any).authenticated) return reply.status(401).send('Unauthorized');
        const { id: stationId } = request.params as { id: string };
        if (!db.prepare('SELECT 1 FROM stations WHERE id = ?').get(stationId)) return reply.code(404).send({ error: 'Emissora não encontrada' });
        const parsed = stationBlockSchema.safeParse(request.body);
        if (!parsed.success) return reply.code(400).send({ error: 'Bloco inválido', details: parsed.error.issues });
        const block = parsed.data;
        const id = `block-${randomUUID()}`;
        const now = Date.now();
        db.prepare(`INSERT INTO station_blocks
            (id, station_id, name, start_time, end_time, weekdays_json, special_dates_json, visual_identity,
             interval_min_seconds, interval_max_seconds, repetition_rules_json, weights_json, active, priority, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(id, stationId, block.name, block.start_time, block.end_time, JSON.stringify([...new Set(block.weekdays)]),
                JSON.stringify(block.special_dates), block.visual_identity, block.interval_min_seconds, block.interval_max_seconds,
                JSON.stringify(block.repetition_rules), JSON.stringify(block.weights), block.active ? 1 : 0, block.priority, now, now);
        return reply.code(201).send({ id, station_id: stationId, ...block });
    });

    app.patch('/api/admin/stations/:stationId/blocks/:blockId', async (request, reply) => {
        if (!((request as any).session as any).authenticated) return reply.status(401).send('Unauthorized');
        const { stationId, blockId } = request.params as { stationId: string; blockId: string };
        const current = db.prepare('SELECT * FROM station_blocks WHERE id = ? AND station_id = ?').get(blockId, stationId) as any;
        if (!current) return reply.code(404).send({ error: 'Bloco não encontrado' });
        const patchSchema = stationBlockSchema.partial();
        const parsed = patchSchema.safeParse(request.body);
        if (!parsed.success || Object.keys(parsed.data || {}).length === 0) return reply.code(400).send({ error: 'Alteração inválida', details: parsed.success ? [] : parsed.error.issues });
        const merged = stationBlockSchema.safeParse({
            name: current.name, start_time: current.start_time, end_time: current.end_time,
            weekdays: JSON.parse(current.weekdays_json), special_dates: JSON.parse(current.special_dates_json),
            visual_identity: current.visual_identity, interval_min_seconds: current.interval_min_seconds,
            interval_max_seconds: current.interval_max_seconds, repetition_rules: JSON.parse(current.repetition_rules_json),
            weights: JSON.parse(current.weights_json), active: Boolean(current.active), priority: current.priority,
            ...parsed.data,
        });
        if (!merged.success) return reply.code(400).send({ error: 'Bloco inválido', details: merged.error.issues });
        const block = merged.data;
        db.prepare(`UPDATE station_blocks SET name = ?, start_time = ?, end_time = ?, weekdays_json = ?, special_dates_json = ?,
            visual_identity = ?, interval_min_seconds = ?, interval_max_seconds = ?, repetition_rules_json = ?, weights_json = ?, active = ?, priority = ?, updated_at = ?
            WHERE id = ? AND station_id = ?`).run(block.name, block.start_time, block.end_time, JSON.stringify([...new Set(block.weekdays)]),
            JSON.stringify(block.special_dates), block.visual_identity, block.interval_min_seconds, block.interval_max_seconds,
            JSON.stringify(block.repetition_rules), JSON.stringify(block.weights), block.active ? 1 : 0, block.priority, Date.now(), blockId, stationId);
        return { id: blockId, station_id: stationId, ...block };
    });

    app.delete('/api/admin/stations/:stationId/blocks/:blockId', async (request, reply) => {
        if (!((request as any).session as any).authenticated) return reply.status(401).send('Unauthorized');
        const { stationId, blockId } = request.params as { stationId: string; blockId: string };
        const result = db.prepare('DELETE FROM station_blocks WHERE id = ? AND station_id = ?').run(blockId, stationId);
        if (!result.changes) return reply.code(404).send({ error: 'Bloco não encontrado' });
        return { success: true };
    });

    };
}
