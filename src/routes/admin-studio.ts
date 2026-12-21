import Database from 'better-sqlite3';
import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { CanalConfig } from '../types';
import { getManagedScan } from '../services/scanner';
import { EpisodeReviewService } from '../services/episode-review';

type Options = { db: Database.Database; getConfig: () => CanalConfig; saveConfig: (next: CanalConfig) => void };
const paging = z.object({ limit: z.coerce.number().int().min(1).max(100).default(40), offset: z.coerce.number().int().min(0).max(1000000).default(0) });

export function adminStudioRoutes(options: Options): FastifyPluginAsync {
    return async function studioRoutes(app) {
        const auth = (request: any, reply: any) => {
            if (!request.session?.authenticated) { reply.code(401).send({ error: 'Sessão administrativa necessária' }); return false; }
            return true;
        };
        const configWithoutSecret = (value: CanalConfig) => {
            const { admin_password_hash: _secret, ...safe } = value;
            return safe;
        };

        app.get('/api/admin/config', async (request, reply) => {
            if (!auth(request, reply)) return;
            return configWithoutSecret(options.getConfig());
        });
        app.patch('/api/admin/config', async (request, reply) => {
            if (!auth(request, reply)) return;
            const body = request.body;
            if (!body || typeof body !== 'object' || Array.isArray(body)) return reply.code(400).send({ error: 'Configuração inválida' });
            const patch = { ...(body as Record<string, unknown>) };
            if ('admin_password_hash' in patch) return reply.code(400).send({ error: 'Campo protegido' });
            const next = { ...options.getConfig(), ...patch } as CanalConfig;
            if (!next.faixas || typeof next.faixas !== 'object' || !next.series || typeof next.series !== 'object') return reply.code(400).send({ error: 'Estrutura principal inválida' });
            options.saveConfig(next);
            return { success: true, config: configWithoutSecret(next) };
        });

        app.get('/api/admin/library/series', async (request, reply) => {
            if (!auth(request, reply)) return;
            const query = paging.safeParse(request.query);
            if (!query.success) return reply.code(400).send({ error: 'Paginação inválida' });
            const q = String((request.query as any)?.q || '').trim().slice(0, 160);
            const config = options.getConfig();
            const input = request.query as any;
            const mode = input.mode as string | undefined;
            const dimension = typeof input.dimension === 'string' ? input.dimension : undefined;
            const rawIds = typeof input.categoryIds === 'string' && input.categoryIds ? input.categoryIds.split(',') : [];
            const categoryIds = rawIds.map(Number);
            if (mode && !['any','all','none','unclassified'].includes(mode)) return reply.code(400).send({ error: 'Modo de filtro inválido' });
            if (rawIds.length > 300 || categoryIds.some((id: number) => !Number.isSafeInteger(id) || id < 1)) return reply.code(400).send({ error: 'Categorias inválidas' });
            if (mode && ['any','all'].includes(mode) && !categoryIds.length) return reply.code(400).send({ error: 'Selecione ao menos uma categoria' });
            if (dimension && !options.db.prepare('SELECT 1 FROM metadata_dimensions WHERE key=?').get(dimension)) return reply.code(400).send({ error: 'Dimensão inválida' });
            let terms = Object.entries(config.series);
            if (q) terms = terms.filter(([slug, series]) => `${slug} ${series.nome}`.toLocaleLowerCase('pt-BR').includes(q.toLocaleLowerCase('pt-BR')));
            if (mode) {
                const bySlug = options.db.prepare(`SELECT s.slug,
                  SUM(CASE WHEN a.approved=1 AND (? IS NULL OR d.key=?) THEN 1 ELSE 0 END) AS assigned,
                  SUM(CASE WHEN a.approved=1 AND a.category_id IN (${categoryIds.length ? categoryIds.map(()=>'?').join(',') : 'NULL'}) THEN 1 ELSE 0 END) AS matched
                  FROM metadata_series s LEFT JOIN metadata_assignments a ON a.target_type='series' AND a.target_id=s.slug
                  LEFT JOIN metadata_categories c ON c.id=a.category_id LEFT JOIN metadata_dimensions d ON d.id=c.dimension_id
                  GROUP BY s.slug`).all(dimension ?? null, dimension ?? null, ...categoryIds) as any[];
                const keep = new Set(bySlug.filter(row => mode === 'any' ? row.matched > 0 : mode === 'all' ? row.matched >= categoryIds.length : mode === 'none' ? row.matched === 0 : row.assigned === 0).map(row => row.slug));
                terms = terms.filter(([slug]) => keep.has(slug));
            }
            const total = terms.length;
            const rows = terms.slice(query.data.offset, query.data.offset + query.data.limit).map(([slug, series]) => {
                const count = options.db.prepare('SELECT COUNT(*) AS total, COUNT(DISTINCT temporada) AS seasons FROM media WHERE slug_serie=?').get(slug) as any;
                const review = options.db.prepare(`SELECT status,COUNT(*) AS total FROM episode_match_candidates c JOIN media m ON m.id=c.media_id WHERE m.slug_serie=? GROUP BY status`).all(slug) as any[];
                const linked = options.db.prepare('SELECT tmdb_series_id,series_name,original_name FROM tmdb_series_links WHERE slug_serie=?').get(slug) as any;
                return { slug, name: series.nome, poster: `/poster/${encodeURIComponent(slug)}`, total: count.total, seasons: count.seasons, tmdb: linked || null,
                    review: Object.fromEntries(review.map(item => [item.status, item.total])) };
            });
            return { series: rows, total, limit: query.data.limit, offset: query.data.offset };
        });

        app.get('/api/admin/library/episodes', async (request, reply) => {
            if (!auth(request, reply)) return;
            const query = request.query as { slug?: string; season?: string; q?: string; limit?: string; offset?: string };
            if (!query.slug || !options.getConfig().series[query.slug]) return reply.code(400).send({ error: 'Série inválida' });
            const page = paging.safeParse({ limit: query.limit, offset: query.offset });
            if (!page.success) return reply.code(400).send({ error: 'Paginação inválida' });
            const where = ['slug_serie=?']; const params: unknown[] = [query.slug];
            if (query.season && query.season !== 'all') { const season = Number(query.season); if (!Number.isInteger(season) || season < 0) return reply.code(400).send({ error: 'Temporada inválida' }); where.push('temporada=?'); params.push(season); }
            const q = (query.q || '').trim().slice(0, 160);
            if (q) { where.push('(titulo LIKE ? OR caminho_arquivo LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
            const clause = where.join(' AND ');
            const total = (options.db.prepare(`SELECT COUNT(*) AS total FROM media WHERE ${clause}`).get(...params) as any).total;
            const episodes = options.db.prepare(`SELECT id,slug_serie,titulo,temporada,episodio,sinopse,caminho_arquivo,thumb_path,duracao_segundos FROM media WHERE ${clause} ORDER BY temporada IS NULL,temporada,episodio IS NULL,episodio,id LIMIT ? OFFSET ?`).all(...params,page.data.limit,page.data.offset);
            const seasons = options.db.prepare('SELECT DISTINCT temporada FROM media WHERE slug_serie=? AND temporada IS NOT NULL ORDER BY temporada').all(query.slug).map((row: any) => row.temporada);
            return { episodes, seasons, total, limit: page.data.limit, offset: page.data.offset };
        });

        app.patch('/api/admin/library/episodes/:id', async (request, reply) => {
            if (!auth(request, reply)) return;
            const id = Number((request.params as any).id);
            if (!Number.isSafeInteger(id) || id < 1) return reply.code(400).send({ error: 'ID inválido' });
            const schema = z.object({ title: z.string().trim().min(1).max(500).optional(), overview: z.string().max(10000).optional(), season: z.number().int().min(0).nullable().optional(), episode: z.number().int().min(0).nullable().optional() }).strict();
            const parsed = schema.safeParse(request.body);
            if (!parsed.success || !Object.keys(parsed.data || {}).length) return reply.code(400).send({ error: 'Alteração inválida' });
            const current = options.db.prepare('SELECT id,slug_serie,titulo,sinopse,temporada,episodio FROM media WHERE id=?').get(id) as any;
            if (!current) return reply.code(404).send({ error: 'Episódio não encontrado' });
            const value = Object.fromEntries(Object.entries(parsed.data).filter(([key, next]) => {
                const field = ({ title: 'titulo', overview: 'sinopse', season: 'temporada', episode: 'episodio' } as Record<string, string>)[key]!;
                return current[field] !== next;
            })) as typeof parsed.data;
            if (!Object.keys(value).length) return { success: true, unchanged: true, episode: options.db.prepare('SELECT id,slug_serie,titulo,temporada,episodio,sinopse,caminho_arquivo,thumb_path,duracao_segundos FROM media WHERE id=?').get(id) };
            const review = new EpisodeReviewService(options.db);
            try {
                const candidateId = review.correctMetadata(id, { title: value.title, overview: value.overview, season: value.season, episode: value.episode });
                return { success: true, candidateId, episode: options.db.prepare('SELECT id,slug_serie,titulo,temporada,episodio,sinopse,caminho_arquivo,thumb_path,duracao_segundos FROM media WHERE id=?').get(id) };
            } catch (error) {
                const message = error instanceof Error ? error.message : 'Falha ao salvar metadados';
                if (message.includes('manually locked')) return reply.code(409).send({ error: 'Campo bloqueado para edição', detail: message });
                throw error;
            }
        });

        app.post('/api/admin/library/episodes/:id/lock', async (request, reply) => {
            if (!auth(request, reply)) return;
            const id = Number((request.params as any).id), body = request.body as any;
            if (!Number.isSafeInteger(id) || id < 1 || !['title','overview','season','episode','image','mapping'].includes(body?.field) || typeof body.locked !== 'boolean') return reply.code(400).send({ error: 'Bloqueio inválido' });
            if (!options.db.prepare('SELECT 1 FROM media WHERE id=?').get(id)) return reply.code(404).send({ error: 'Episódio não encontrado' });
            const review = new EpisodeReviewService(options.db);
            if (body.locked) review.lockField(id, body.field, typeof body.reason === 'string' ? body.reason.slice(0, 300) : 'locked in CanalRetro Studio');
            else review.unlockField(id, body.field);
            return { success: true, locked: body.locked, field: body.field };
        });
        app.get('/api/admin/library/episodes/:id/locks', async (request, reply) => {
            if (!auth(request, reply)) return;
            const id = Number((request.params as any).id);
            if (!Number.isSafeInteger(id) || id < 1) return reply.code(400).send({ error: 'ID inválido' });
            if (!options.db.prepare('SELECT 1 FROM media WHERE id=?').get(id)) return reply.code(404).send({ error: 'Episódio não encontrado' });
            return { locks: options.db.prepare('SELECT field_name,reason,locked_at FROM episode_metadata_locks WHERE media_id=? ORDER BY field_name').all(id) };
        });

        app.get('/api/admin/summary', async (request, reply) => {
            if (!auth(request, reply)) return;
            const scan = getManagedScan();
            const counts = options.db.prepare(`SELECT (SELECT COUNT(*) FROM media) AS episodes,(SELECT COUNT(*) FROM filmes) AS movies,(SELECT COUNT(*) FROM bumpers) AS bumpers,(SELECT COUNT(*) FROM chamadas) AS calls`).get();
            const current = options.db.prepare("SELECT id,tipo,media_id,slug_serie,start_time,end_time FROM schedule WHERE canal='retro' AND start_time<=? AND end_time>? ORDER BY start_time DESC LIMIT 1").get(Date.now(),Date.now());
            const pending = options.db.prepare("SELECT status,COUNT(*) AS total FROM episode_match_candidates WHERE status IN ('suggested','ambiguous','no_match') GROUP BY status").all();
            return { counts, scan, current, pending };
        });

        app.get('/api/admin/schedule', async (request, reply) => {
            if (!auth(request, reply)) return;
            const query = request.query as { stationId?: string; channel?: string; from?: string; to?: string; limit?: string };
            const from = Number(query.from || Date.now() - 6 * 60 * 60 * 1000), to = Number(query.to || Date.now() + 24 * 60 * 60 * 1000);
            const limit = Math.min(300, Math.max(1, Number(query.limit) || 200));
            if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || to <= from) return reply.code(400).send({ error: 'Intervalo inválido' });
            let rows: any[];
            if (query.stationId) rows = options.db.prepare(`SELECT s.id,s.tipo,s.media_id,s.slug_serie,s.caminho_arquivo,s.start_time,s.end_time,s.status,s.canal,s.station_id,COALESCE(m.titulo,f.titulo,s.tipo) AS title,m.temporada,m.episodio FROM schedule s LEFT JOIN media m ON s.tipo!='filme' AND m.id=s.media_id LEFT JOIN filmes f ON s.tipo='filme' AND f.id=s.media_id WHERE s.station_id=? AND s.start_time<? AND s.end_time>? ORDER BY s.start_time LIMIT ?`).all(query.stationId,to,from,limit) as any[];
            else {
                const channel = query.channel || 'retro';
                if (!['retro','filmes'].includes(channel)) return reply.code(400).send({ error: 'Canal inválido' });
                rows = options.db.prepare(`SELECT s.id,s.tipo,s.media_id,s.slug_serie,s.caminho_arquivo,s.start_time,s.end_time,s.status,s.canal,s.station_id,COALESCE(m.titulo,f.titulo,s.tipo) AS title,m.temporada,m.episodio FROM schedule s LEFT JOIN media m ON s.tipo!='filme' AND m.id=s.media_id LEFT JOIN filmes f ON s.tipo='filme' AND f.id=s.media_id WHERE s.canal=? AND s.start_time<? AND s.end_time>? ORDER BY s.start_time LIMIT ?`).all(channel,to,from,limit) as any[];
            }
            return { items: rows, from, to };
        });
    };
}
