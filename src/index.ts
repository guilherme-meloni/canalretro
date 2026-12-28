import fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyCookie from '@fastify/cookie';
import fastifySession from '@fastify/session';
import fastifyView from '@fastify/view';
import fastifyWebsocket from '@fastify/websocket';
import path from 'path';
import fs from 'fs';
import Database from 'better-sqlite3';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { CanalConfig } from './types';
import { initDb } from './init-db';
import { scanMedia, startManagedScan, getManagedScan, controlManagedScan, discoverSeriesFolders } from './services/scanner';
import { Scheduler } from './services/scheduler';
import { MovieScheduler } from './services/movie-scheduler';
import { SeriesScheduler } from './services/series-scheduler';
import { openRemoteAudio, remoteRoutes } from './services/remote';
import { stationAdminRoutes } from './routes/admin-stations';
import { MultiStationScheduler } from './services/multi-station-scheduler';
import { adminTmdbRoutes } from './routes/admin-tmdb';
import { adminStudioRoutes } from './routes/admin-studio';
import { adminCategorizationRoutes } from './routes/admin-categorization';
import { adminAIRoutes } from './routes/admin-ai';
import { AIAssistantService, readGeminiKey } from './services/ai-assistant';
import { GeminiProvider } from './services/gemini-provider';
import { AIAnalysisService } from './services/ai-analysis';

const configPath = process.env.CANALRETRO_CONFIG_PATH || path.join(__dirname, '../canal.config.json');
let config: CanalConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));

const dbPath = process.env.CANALRETRO_DB_PATH || path.join(__dirname, '../data/canalretro.db');
const db = new Database(dbPath);
// WAL: leitores e escritores não se bloqueiam mutuamente. busy_timeout: se
// mesmo assim colidir com outro processo escrevendo (ex: script do TMDB
// rodando junto), espera em vez de estourar erro na hora e derrubar o server.
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

const server = fastify({
    logger: {
        serializers: {
            req(request) {
                return {
                    method: request.method,
                    url: request.url?.replace(/([?&]audio=)[^&]*/g, '$1[oculto]'),
                    host: request.host,
                    remoteAddress: request.ip,
                    remotePort: request.socket?.remotePort,
                };
            },
        },
    },
});
server.register(fastifyWebsocket, { options: { maxPayload: 4096, perMessageDeflate: false } });
server.register(remoteRoutes);

// Schedulers
const scheduler = new Scheduler(config);
const movieScheduler = new MovieScheduler(config);
const seriesScheduler = new SeriesScheduler(config);
const multiStationScheduler = new MultiStationScheduler(db);

// Run schedulers every 5 seconds
setInterval(() => {
    scheduler.run().catch(console.error);
    movieScheduler.run().catch(console.error);
    seriesScheduler.run().catch(console.error);
    try { multiStationScheduler.run(); } catch (error) { console.error('Multi-station scheduler error:', error); }
}, 5000);

// Static files
server.register(fastifyStatic, {
    root: path.join(__dirname, '../public'),
    prefix: '/',
});
server.get('/tv', async (_request, reply) => reply.sendFile('tv/index.html'));

// Cookie & Session
server.register(fastifyCookie);
server.register(fastifySession, {
    secret: process.env.CANALRETRO_SESSION_SECRET || 'a-very-long-and-secure-secret-key-for-session',
    cookie: { secure: false } // Change to true if using HTTPS
});

function isNative(filePath: string): boolean {
    const ext = path.extname(filePath).toLowerCase();
    return ['.mp4', '.m4v', '.webm'].includes(ext);
}

function nextProgram(item: { tipo: string; media_id: number | null; start_time: number } | undefined, now: number) {
    if (!item?.media_id) return null;
    const table = item.tipo === 'filme' ? 'filmes' : 'media';
    const media = db.prepare(`SELECT titulo FROM ${table} WHERE id = ?`).get(item.media_id) as { titulo: string } | undefined;
    return {
        titulo: media?.titulo || (item.tipo === 'filme' ? 'Filme' : 'Episódio'),
        inicio: item.start_time,
        em_segundos: Math.max(0, (item.start_time - now) / 1000)
    };
}

// API: Now Playing (Modo 1)
server.get('/api/now', async (request, reply) => {
    const now = Date.now();
    // canal = 'retro': a tabela schedule agora é compartilhada com os canais
    // 'filmes' e 'dormir' — sem esse filtro, um item deles poderia vazar aqui.
    const current = db.prepare("SELECT * FROM schedule WHERE canal = 'retro' AND start_time <= ? AND end_time > ?").get(now, now) as any;

    if (!current) {
        return { error: 'Nothing playing' };
    }

    const mediaInfo = current.media_id ? db.prepare("SELECT * FROM media WHERE id = ?").get(current.media_id) as any : null;
    const next = db.prepare("SELECT * FROM schedule WHERE canal = 'retro' AND start_time >= ? ORDER BY start_time ASC LIMIT 1").get(current.end_time) as any;
    
    const nextEpisode = db.prepare(`
        SELECT tipo, media_id, start_time FROM schedule
        WHERE canal = 'retro' AND tipo = 'episodio_parte' AND ordem_no_bloco = 1
        AND start_time >= ? ORDER BY start_time LIMIT 1
    `).get(current.end_time) as Parameters<typeof nextProgram>[0];

    let serie = null;
    let episodio = null;

    if (mediaInfo) {
        serie = { ...(config.series[mediaInfo.slug_serie] || { nome: mediaInfo.slug_serie }), thumb: `/poster/${encodeURIComponent(mediaInfo.slug_serie)}` };
        episodio = {
            temporada: mediaInfo.temporada,
            numero: mediaInfo.episodio,
            titulo: mediaInfo.titulo,
            sinopse: mediaInfo.sinopse,
            thumb: mediaInfo.thumb_path
        };
    }

    const seek = (now - current.start_time) / 1000 + current.seek_inicio;
    const caminho = isNative(current.caminho_arquivo) ? `/stream/${current.id}` : `/stream/${current.id}?t=${seek}`;

    return {
        item_id: current.id,
        tipo: current.tipo,
        caminho,
        seek_segundos: seek,
        duracao_restante: (current.end_time - now) / 1000,
        serie,
        poster: serie?.thumb || null,
        episodio,
        proximo: next ? { tipo: next.tipo, nome: next.tipo === 'episodio_parte' ? 'Episódio' : next.tipo } : null,
        proximo_programa: nextProgram(nextEpisode, now),
        faixa_atual: current.faixa_horaria
    };
});

// API: Series Channel Now (Modo 2) — e também Filmes/Dormir (canais lineares na tabela schedule)
server.get('/api/canal/:slug/now', async (request, reply) => {
    const { slug } = request.params as { slug: string };

    if (slug === 'filmes' || slug === 'dormir') {
        return getLinearNow(slug);
    }

    const station = db.prepare('SELECT * FROM stations WHERE slug = ? AND active = 1 AND legacy_channel IS NULL').get(slug) as any;
    if (station) return getStationNow(station);

    const now = Date.now();
    const channel = db.prepare("SELECT * FROM serie_channels WHERE slug_serie = ?").get(slug) as any;

    if (!channel) return reply.status(404).send({ error: 'Channel not found' });

    const media = db.prepare("SELECT * FROM media WHERE id = ?").get(channel.episodio_atual_id) as any;
    const serie = config.series[slug];

    const shuffleRestante = JSON.parse(channel.shuffle_restante);
    const totalEpisodes = db.prepare("SELECT COUNT(*) as count FROM media WHERE slug_serie = ?").get(slug) as { count: number };
    const currentProgress = totalEpisodes.count - shuffleRestante.length;

    const seek = (now - channel.start_time) / 1000;
    const caminho = isNative(media.caminho_arquivo) ? `/stream/canal/${slug}/${media.id}` : `/stream/canal/${slug}/${media.id}?t=${seek}`;

    // shuffle_restante[0] já é o próximo episódio garantido pelo
    // SeriesScheduler (é de lá que ele tira o episódio quando o atual acaba).
    let proximo = null;
    if (shuffleRestante.length > 0) {
        const proximoMedia = db.prepare("SELECT temporada, episodio, titulo FROM media WHERE id = ?").get(shuffleRestante[0]) as any;
        if (proximoMedia) {
            proximo = { temporada: proximoMedia.temporada, numero: proximoMedia.episodio, titulo: proximoMedia.titulo };
        }
    }

    return {
        item_id: media.id,
        caminho,
        seek_segundos: seek,
        duracao_restante: (channel.end_time - now) / 1000,
        serie: { nome: serie.nome, thumb: `/poster/${encodeURIComponent(slug)}` },
        episodio: {
            temporada: media.temporada,
            numero: media.episodio,
            titulo: media.titulo,
            sinopse: media.sinopse,
            progress: `ep ${currentProgress} de ${totalEpisodes.count}`
        },
        proximo,
        proximo_programa: proximo ? { titulo: proximo.titulo, inicio: channel.end_time, em_segundos: (channel.end_time - now) / 1000 } : null
    };
});

async function getStationNow(station: any) {
    const now = Date.now();
    const current = db.prepare('SELECT * FROM schedule WHERE station_id = ? AND start_time <= ? AND end_time > ? ORDER BY start_time DESC LIMIT 1')
        .get(station.id, now, now) as any;
    if (!current) return { error: 'Nothing playing', station: { id: station.id, slug: station.slug, name: station.name } };
    const media = current.tipo === 'episodio_completo'
        ? db.prepare('SELECT * FROM media WHERE id = ?').get(current.media_id) as any
        : null;
    const next = db.prepare('SELECT * FROM schedule WHERE station_id = ? AND start_time >= ? ORDER BY start_time LIMIT 1').get(station.id, current.end_time) as any;
    const seek = (now - current.start_time) / 1000 + Number(current.seek_inicio || 0);
    return {
        item_id: current.id,
        tipo: current.tipo,
        caminho: isNative(current.caminho_arquivo) ? `/stream/${current.id}` : `/stream/${current.id}?t=${seek.toFixed(3)}`,
        seek_segundos: seek,
        duracao_restante: (current.end_time - now) / 1000,
        serie: { nome: station.name, thumb: station.logo_path },
        episodio: media ? { temporada: media.temporada, numero: media.episodio, titulo: media.titulo, sinopse: media.sinopse } : null,
        proximo: next ? { tipo: next.tipo, nome: next.tipo } : null,
        faixa_atual: current.faixa_horaria,
        station_id: station.id,
    };
}

// Canais lineares que usam a tabela `schedule` mas não são o Retro: 'filmes'
// (mesma engine de blocos+bumpers, catálogo diferente) e 'dormir' (um item
// só, escolhido manualmente, sem fila e sem próximo).
async function getLinearNow(canal: string) {
    const now = Date.now();
    const current = db.prepare("SELECT * FROM schedule WHERE canal = ? AND start_time <= ? AND end_time > ?").get(canal, now, now) as any;

    if (!current) {
        const ended = canal === 'dormir' ? db.prepare(
            "SELECT bloco_id, end_time FROM schedule WHERE canal = 'dormir' ORDER BY end_time DESC LIMIT 1"
        ).get() as { bloco_id: string; end_time: number } | undefined : undefined;
        return {
            error: 'Nothing playing',
            ...(ended && ended.end_time <= now ? { sessaoEncerrada: ended.bloco_id } : {})
        };
    }

    let info: any = null;
    if (current.media_id) {
        info = (canal === 'filmes' || current.tipo === 'filme')
            ? db.prepare("SELECT * FROM filmes WHERE id = ?").get(current.media_id)
            : db.prepare("SELECT * FROM media WHERE id = ?").get(current.media_id);
    }

    // Dormir agora pode ter até 5 itens em fila (ver /api/sono/iniciar) —
    // usa a mesma busca de "próximo" dos outros canais lineares. Continua
    // parando sozinho quando a fila acaba, porque nada reabastece o canal
    // 'dormir' automaticamente (só o próprio usuário, escolhendo de novo).
    const next = db.prepare("SELECT * FROM schedule WHERE canal = ? AND start_time >= ? ORDER BY start_time ASC LIMIT 1").get(canal, current.end_time) as any;

    const scheduledProgram = canal === 'filmes' ? db.prepare(`
        SELECT tipo, media_id, start_time FROM schedule
        WHERE canal = 'filmes' AND tipo = 'filme' AND ordem_no_bloco = 1
        AND start_time >= ? ORDER BY start_time LIMIT 1
    `).get(current.end_time) as Parameters<typeof nextProgram>[0] : next;

    const seek = (now - current.start_time) / 1000 + current.seek_inicio;
    const caminho = isNative(current.caminho_arquivo) ? `/stream/${current.id}` : `/stream/${current.id}?t=${seek}`;

    return {
        item_id: current.id,
        ...(canal === 'dormir' ? { sessao: current.bloco_id } : {}),
        tipo: current.tipo,
        caminho,
        seek_segundos: seek,
        duracao_restante: (current.end_time - now) / 1000,
        serie: info ? { nome: info.titulo, thumb: info.thumb_path } : null,
        episodio: info ? { titulo: info.titulo, sinopse: info.sinopse } : null,
        proximo: next ? { tipo: next.tipo, nome: next.tipo === 'filme' ? 'Filme' : (next.tipo === 'bumper' ? 'Comercial' : next.tipo) } : null,
        proximo_programa: nextProgram(scheduledProgram, now),
        faixa_atual: current.faixa_horaria
    };
}

// API: List Channels
server.get('/api/canais', async () => {
    const channels = Object.entries(config.series).map(([slug, s]) => ({
        slug,
        nome: s.nome,
        poster: `/poster/${encodeURIComponent(slug)}`
    }));

    return [
        // `retro` remains the public slug for existing web, TV and Android clients.
        { slug: 'retro', nome: 'Cartoon Network', type: 'retro', poster: '/assets/images/retro-poster.jpg' },
        { slug: 'filmes', nome: 'Canal Filmes', type: 'retro', poster: '/assets/images/filme-poster.jpg' },
        ...(db.prepare('SELECT slug, name, logo_path FROM stations WHERE active = 1 AND legacy_channel IS NULL ORDER BY name').all() as any[])
            .map(station => ({ slug: station.slug, nome: station.name, type: 'station', poster: station.logo_path })),
        ...channels
    ];
});

// API do modo TV. O canal 01 sempre consulta a grade persistida original;
// os demais canais são playlists virtuais determinísticas do catálogo.
function tvChannels() {
    const channels = [
        // Keep the stable legacy id; only the user-facing name changes.
        { id: 'retro', number: 1, name: 'Cartoon Network', type: 'original', accent: '#fabd2f' },
        { id: 'filmes', number: 2, name: 'Canal Filmes', type: 'movies-linear', accent: '#fe8019' },
    ];
    for (const [slug, series] of Object.entries(config.series)) channels.push({
        id: slug, number: channels.length + 1, name: series.nome, type: 'series',
        accent: ['#83a598', '#b8bb26', '#d3869b', '#fb4934', '#fabd2f'][channels.length % 5]
    });
    for (const station of db.prepare("SELECT slug, name, primary_color FROM stations WHERE active = 1 AND legacy_channel IS NULL ORDER BY name").all() as any[]) {
        channels.push({ id: station.slug, number: channels.length + 1, name: station.name, type: 'station', accent: station.primary_color } as any);
    }
    return channels;
}
const tvReference = 1700000000000;
function tvHash(value: string) {
    let h = 2166136261;
    for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
    return h >>> 0;
}
function tvEpisodes() {
    return db.prepare("SELECT id, slug_serie, titulo, temporada, episodio, sinopse, thumb_path, duracao_segundos, caminho_arquivo FROM media WHERE duracao_segundos > 0 ORDER BY id").all() as any[];
}
function tvPlaylist(channel: any, requestedIds?: number[]) {
    let items = tvEpisodes();
    if (requestedIds) {
        const byId = new Map(items.map(item => [item.id, item]));
        items = requestedIds.map(id => byId.get(id)).filter(Boolean);
    } else if (channel.type === 'classic') items = items.filter(item => item.temporada != null && item.temporada <= 4);
    else if (channel.type === 'modern') {
        const seasons = items.map(item => Number(item.temporada)).filter(Number.isFinite);
        const threshold = Math.max(1, (seasons.length ? Math.max(...seasons) : 1) - 3);
        items = items.filter(item => Number(item.temporada) >= threshold);
    } else if (channel.type === 'editorial' || channel.type === 'radio') items = [];
    if (channel.type === 'shuffle') items.sort((a, b) => tvHash('canal24h-v1:' + a.id) - tvHash('canal24h-v1:' + b.id) || a.id - b.id);
    return items;
}
function tvVirtualNow(channel: any, now: number, ids?: number[]) {
    const playlist = tvPlaylist(channel, ids);
    if (!playlist.length) return { available: false, channel, reason: channel.type === 'editorial' ? 'Seleção editorial ainda não configurada.' : channel.type === 'favorites' ? 'Adicione episódios aos favoritos neste dispositivo.' : 'Este canal ainda não tem conteúdo disponível.' };
    const durations = playlist.map(item => Math.max(1, Number(item.duracao_segundos)));
    const total = durations.reduce((sum, duration) => sum + duration, 0);
    let offset = ((Math.floor((now - tvReference) / 1000) % total) + total) % total;
    let index = 0;
    while (offset >= durations[index] && index < durations.length - 1) { offset -= durations[index]; index++; }
    const item = playlist[index];
    const start = now - offset * 1000;
    const next = playlist[(index + 1) % playlist.length];
    return { available: true, channel, program: item, next, start, end: start + durations[index] * 1000, position: offset, duration: durations[index], playlistId: channel.id + ':v1:' + item.id + ':' + (start - offset * 1000) };
}
server.get('/api/tv/catalog', async () => ({
    serverTime: Date.now(),
    channels: tvChannels().map(channel => ({ ...channel, enabled: true })),
    episodes: tvEpisodes().map(({ caminho_arquivo, ...item }) => item),
}));
server.get('/api/tv/now/:channelId', async (request, reply) => {
    const { channelId } = request.params as { channelId: string };
    const channel = tvChannels().find(item => item.id === channelId);
    if (!channel) return reply.code(404).send({ error: 'Canal não encontrado' });
    const now = Date.now();
    if ((channel as any).type === 'station') {
        const station = db.prepare('SELECT * FROM stations WHERE slug = ? AND active = 1').get(channelId) as any;
        const data = await getStationNow(station) as any;
        if (data.error) return { serverTime: now, available: false, channel, reason: 'Emissora sem programação ou conteúdo.' };
        const current = db.prepare('SELECT * FROM schedule WHERE station_id = ? AND start_time <= ? AND end_time > ? ORDER BY start_time DESC LIMIT 1').get(station.id, now, now) as any;
        return { serverTime: now, available: true, channel, program: data.episodio, stream: data.caminho, native: isNative(current.caminho_arquivo), start: current.start_time, end: current.end_time, position: data.seek_segundos, duration: (current.end_time - current.start_time) / 1000, next: data.proximo, playlistId: station.id + ':' + current.id };
    }
    if (channel.type === 'movies-linear') {
        const data = await getLinearNow('filmes') as any;
        if (data.error) return { serverTime: now, available: false, channel, reason: 'Canal Filmes sem programação no momento.' };
        const current = db.prepare("SELECT * FROM schedule WHERE canal = 'filmes' AND start_time <= ? AND end_time > ? ORDER BY start_time DESC LIMIT 1").get(now, now) as any;
        return { serverTime: now, available: true, channel, program: { titulo: data.serie?.nome || data.episodio?.titulo || 'Filmes', sinopse: data.episodio?.sinopse }, stream: data.caminho, native: isNative(current.caminho_arquivo), start: current.start_time, end: current.end_time, position: data.seek_segundos, duration: (current.end_time - current.start_time) / 1000, next: data.proximo_programa ? { titulo: data.proximo_programa.titulo } : null, playlistId: 'filmes:' + current.id };
    }
    if (channel.type === 'series') {
        const linear = db.prepare('SELECT * FROM serie_channels WHERE slug_serie = ?').get(channelId) as any;
        if (!linear) return { serverTime: now, available: false, channel, reason: 'A série ainda não tem programação.' };
        const media = db.prepare('SELECT * FROM media WHERE id = ?').get(linear.episodio_atual_id) as any;
        if (!media) return { serverTime: now, available: false, channel, reason: 'Episódio indisponível.' };
        const pos = Math.max(0, (now - linear.start_time) / 1000);
        const remainingIds = JSON.parse(linear.shuffle_restante || '[]');
        const next = remainingIds.length ? db.prepare('SELECT titulo FROM media WHERE id = ?').get(remainingIds[0]) as any : null;
        return { serverTime: now, available: true, channel, program: { ...media, caminho_arquivo: undefined }, stream: '/stream/canal/' + encodeURIComponent(channelId) + '/' + media.id + (isNative(media.caminho_arquivo) ? '' : '?t=' + pos.toFixed(3)), native: isNative(media.caminho_arquivo), start: linear.start_time, end: linear.end_time, position: pos, duration: media.duracao_segundos, next, playlistId: channelId + ':' + media.id + ':' + linear.start_time };
    }
    if (channel.type !== 'original') {
        const query = request.query as { ids?: string };
        const ids = query.ids ? query.ids.split(',').map(Number).filter(Number.isSafeInteger) : undefined;
        const virtual = tvVirtualNow(channel, now, ids);
        if (virtual.available) return { serverTime: now, ...virtual, native: isNative(virtual.program.caminho_arquivo), program: { ...virtual.program, caminho_arquivo: undefined } };
        return { serverTime: now, ...virtual };
    }
    const current = db.prepare("SELECT * FROM schedule WHERE canal = 'retro' AND start_time <= ? AND end_time > ? ORDER BY start_time DESC LIMIT 1").get(now, now) as any;
    if (!current) return { serverTime: now, available: false, channel, reason: 'A programação original está temporariamente indisponível.' };
    const media = current.media_id ? db.prepare('SELECT * FROM media WHERE id = ?').get(current.media_id) as any : null;
    const next = db.prepare("SELECT * FROM schedule WHERE canal = 'retro' AND start_time >= ? ORDER BY start_time LIMIT 1").get(current.end_time) as any;
    const nextMedia = next?.media_id ? db.prepare('SELECT titulo FROM media WHERE id = ?').get(next.media_id) as any : null;
    const pos = (now - current.start_time) / 1000 + Number(current.seek_inicio || 0);
    const native = isNative(current.caminho_arquivo);
    return { serverTime: now, available: true, channel, program: media ? { ...media, caminho_arquivo: undefined } : { titulo: current.tipo === 'bumper' ? 'Intervalo' : 'Canal 24H' }, stream: '/stream/' + current.id + (native ? '' : '?t=' + pos.toFixed(3)), native, start: current.start_time, end: current.end_time, position: pos, duration: (current.end_time - current.start_time) / 1000, next: nextMedia || null, playlistId: 'retro:' + current.id };
});

// Catálogo e stream do modo Filme sob demanda. Este fluxo não usa schedule,
// então pausa e busca do player não alteram a programação dos canais.
server.get('/api/filmes/catalogo', async () => {
    return (db.prepare("SELECT id, titulo, sinopse, thumb_path, duracao_segundos, caminho_arquivo FROM filmes ORDER BY titulo COLLATE NOCASE").all() as any[])
        .map(filme => ({ ...filme, seek_nativo: isNative(filme.caminho_arquivo), caminho_arquivo: undefined }));
});

server.get('/stream/filme/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { t } = request.query as { t?: string };
    const filme = db.prepare("SELECT caminho_arquivo FROM filmes WHERE id = ?").get(id) as { caminho_arquivo: string } | undefined;
    if (!filme) return reply.status(404).send('Filme não encontrado');
    return streamFile(filme.caminho_arquivo, Math.max(0, Number(t) || 0), request, reply);
});

const posterFormats = [
    ['jpg', 'image/jpeg'],
    ['jpeg', 'image/jpeg'],
    ['png', 'image/png'],
    ['webp', 'image/webp'],
] as const;

// Look for common artwork names in the configured series folder.
server.get('/poster/:slug', async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const serie = Object.hasOwn(config.series, slug) ? config.series[slug] : undefined;
    if (!serie) return reply.code(404).send({ error: 'Poster not found' });

    try {
        const entries = await fs.promises.readdir(serie.pasta, { withFileTypes: true });
        for (const basename of ['poster', 'folder']) {
            for (const [extension, contentType] of posterFormats) {
                const filename = `${basename}.${extension}`;
                const entry = entries.find(file =>
                    (file.isFile() || file.isSymbolicLink()) && file.name.toLowerCase() === filename
                );
                if (entry) {
                    const poster = await fs.promises.open(path.join(serie.pasta, entry.name), 'r');
                    return reply.type(contentType).send(poster.createReadStream());
                }
            }
        }
    } catch (error) {
        request.log.debug({ err: error, slug }, 'Could not read series artwork');
    }

    return reply.code(404).send({ error: 'Poster not found' });
});

// Streaming: HTTP Range support + On-the-fly Transcoding
server.get('/stream/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { t, audio } = request.query as { t?: string; audio?: string };
    const item = db.prepare("SELECT * FROM schedule WHERE id = ?").get(id) as any;

    if (!item) return reply.status(404).send('Not found');
    return streamFile(item.caminho_arquivo, parseFloat(t || '0'), request, reply, audio);
});

server.get('/stream/canal/:slug/:media_id', async (request, reply) => {
    const { media_id } = request.params as { media_id: string };
    const { t, audio } = request.query as { t?: string; audio?: string };
    const media = db.prepare("SELECT * FROM media WHERE id = ?").get(media_id) as any;

    if (!media) return reply.status(404).send('Not found');
    return streamFile(media.caminho_arquivo, parseFloat(t || '0'), request, reply, audio);
});

// Stream de áudio nativo: converte qualquer arquivo em MP3 sem depender do
// pareamento WebSocket usado pelo controle remoto do player web.
server.get('/stream-audio/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { t } = request.query as { t?: string };
    const item = db.prepare("SELECT * FROM schedule WHERE id = ?").get(id) as any;

    if (!item) return reply.status(404).send('Not found');
    return streamFile(item.caminho_arquivo, parseFloat(t || '0'), request, reply, undefined, true);
});

server.get('/stream-audio/canal/:slug/:media_id', async (request, reply) => {
    const { media_id } = request.params as { slug: string; media_id: string };
    const { t } = request.query as { t?: string };
    const media = db.prepare("SELECT * FROM media WHERE id = ?").get(media_id) as any;

    if (!media) return reply.status(404).send('Not found');
    return streamFile(media.caminho_arquivo, parseFloat(t || '0'), request, reply, undefined, true);
});

// Disk Warm-up: pre-open next file when current is near end
const warmedFiles = new Map<string, fs.ReadStream>();

setInterval(() => {
    const now = Date.now();
    const current = db.prepare("SELECT * FROM schedule WHERE canal = 'retro' AND start_time <= ? AND end_time > ?").get(now, now) as any;
    if (current && (current.end_time - now) < 30000) {
        const next = db.prepare("SELECT * FROM schedule WHERE canal = 'retro' AND start_time >= ? ORDER BY start_time ASC LIMIT 1").get(current.end_time) as any;
        if (next && !warmedFiles.has(next.caminho_arquivo)) {
            console.log(`Warming up next file: ${next.caminho_arquivo}`);
            const stream = fs.createReadStream(next.caminho_arquivo, { start: 0, end: 1024 }); // Just touch it
            warmedFiles.set(next.caminho_arquivo, stream);
            setTimeout(() => warmedFiles.delete(next.caminho_arquivo), 60000);
        }
    }
}, 10000);

async function streamFile(
    filePath: string,
    startTime: number,
    request: any,
    reply: any,
    audioKey?: string,
    forceAudioOnly = false
) {
    if (!fs.existsSync(filePath)) return reply.status(404).send('File not found');

    const ext = path.extname(filePath).toLowerCase();
    const isNative = ['.mp4', '.m4v', '.webm'].includes(ext);

    if (isNative && audioKey === undefined && !forceAudioOnly) {
        const stat = fs.statSync(filePath);
        const fileSize = stat.size;
        const range = request.headers.range;

        if (range) {
            const parts = range.replace(/bytes=/, "").split("-");
            const start = parseInt(parts[0], 10);
            const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
            const chunksize = (end - start) + 1;
            const file = fs.createReadStream(filePath, { start, end });

            // Fecha o file descriptor se o cliente desconectar/trocar de canal
            // no meio do stream (ex: skip rápido), evitando handles pendurados.
            request.raw.on('close', () => {
                if (!file.destroyed) file.destroy();
            });

            const head = {
                'Content-Range': `bytes ${start}-${end}/${fileSize}`,
                'Accept-Ranges': 'bytes',
                'Content-Length': chunksize,
                'Content-Type': ext === '.webm' ? 'video/webm' : 'video/mp4',
            };
            reply.code(206).headers(head);
            return reply.send(file);
        } else {
            const head = {
                'Content-Length': fileSize,
                'Content-Type': ext === '.webm' ? 'video/webm' : 'video/mp4',
            };
            reply.code(200).headers(head);
            const file = fs.createReadStream(filePath);
            request.raw.on('close', () => {
                if (!file.destroyed) file.destroy();
            });
            return reply.send(file);
        }
    } else {
        // Non-native format (AVI, MKV, etc) -> Transcode on the fly
        request.log.debug({ file: path.basename(filePath), startTime, audioOnly: audioKey !== undefined || forceAudioOnly }, 'Starting FFmpeg');

        const seek = Number.isFinite(startTime) ? Math.max(0, startTime) : 0;
        const audioOnly = audioKey !== undefined || forceAudioOnly;
        let process: ReturnType<typeof spawn> | undefined;
        let cancelled = false;
        const cancel = () => {
            if (!reply.raw.writableFinished && process?.exitCode === null && process.signalCode === null) {
                cancelled = true;
                process.kill('SIGKILL');
            }
        };
        const release = audioKey !== undefined
            ? openRemoteAudio(audioKey, request.url.split('?')[0], startTime, cancel)
            : null;
        if (audioKey !== undefined && !release) return reply.code(403).send('Controle não conectado');

        const output = audioOnly ? [
            '-map', '0:a:0', '-vn', '-c:a', 'libmp3lame', '-b:a', '128k', '-write_xing', '0',
            '-flush_packets', '1', '-f', 'mp3', 'pipe:1'
        ] : [
            '-map', '0:v:0', '-map', '0:a:0?',
            '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency',
            '-threads', '2', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
            '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
            '-frag_duration', '500000', '-flush_packets', '1', '-f', 'mp4', 'pipe:1'
        ];
        const child = spawn('ffmpeg', [
            '-nostdin', '-hide_banner', '-loglevel', 'error',
            '-ss', String(seek), '-threads', audioOnly ? '1' : '2', '-i', filePath, ...output
        ], { stdio: ['ignore', 'pipe', 'pipe'] });
        process = child;

        reply.raw.once('close', cancel);
        let stderr = '';
        child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-4000); });
        child.once('close', (code, signal) => {
            release?.();
            reply.raw.off('close', cancel);
            if (!cancelled && (code !== 0 || signal)) {
                request.log.error({ code, signal, stderr, file: path.basename(filePath) }, 'FFmpeg transcode failed');
            }
        });

        try {
            await once(child, 'spawn');
        } catch (error) {
            request.log.error({ err: error }, 'Could not start FFmpeg');
            return reply.code(503).send('Transcodificação indisponível');
        }

        return reply.type(audioOnly ? 'audio/mpeg' : 'video/mp4').header('Cache-Control', 'no-store').send(child.stdout);
    }
}

server.get('/api/admin/check-setup', async () => {
    return { needsSetup: !config.admin_password_hash };
});

// Admin Setup / Login
server.post('/admin/setup', async (request, reply) => {
    const password = (request.body as any)?.password;
    if (typeof password !== 'string' || password.length < 8 || password.length > 256) return reply.status(400).send({ error: 'A senha deve ter entre 8 e 256 caracteres' });
    if (config.admin_password_hash) return reply.status(403).send('Forbidden');
    
    const { hash } = await import('bcrypt');
    const hashedPassword = await hash(password, 10);
    config.admin_password_hash = hashedPassword;
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
    return { success: true };
});

server.post('/api/admin/login', async (request, reply) => {
    const password = (request.body as any)?.password;
    if (typeof password !== 'string' || password.length > 256) return reply.status(400).send({ error: 'Senha inválida' });
    const { compare } = await import('bcrypt');
    
    if (await compare(password, config.admin_password_hash)) {
        (request.session as any).authenticated = true;
        return { success: true };
    }
    return reply.status(401).send({ error: 'Invalid password' });
});

server.post('/api/admin/logout', async (request, reply) => {
    await new Promise<void>((resolve, reject) => (request.session as any).destroy((error: Error | null) => error ? reject(error) : resolve()));
    return { success: true };
});

server.get('/api/admin/status', async (request, reply) => {
    if (!(request.session as any).authenticated) return reply.status(401).send('Unauthorized');
    
    const now = Date.now();
    const playing = db.prepare("SELECT * FROM schedule WHERE status = 'playing'").get() as any;
    const queued = db.prepare("SELECT * FROM schedule WHERE status = 'queued' ORDER BY start_time ASC LIMIT 8").all();
    
    const { admin_password_hash: _adminPasswordHash, ...safeConfig } = config;
    return {
        playing,
        queued,
        config: safeConfig
    };
});

server.register(stationAdminRoutes(db));
server.register(adminTmdbRoutes({ db, series: config.series }));
server.register(adminStudioRoutes({ db, getConfig: () => config, saveConfig: next => {
    config = next;
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
} }));
server.register(adminCategorizationRoutes({ db, series: config.series }));

server.post('/api/admin/rescan', async (request, reply) => {
    if (!(request.session as any).authenticated) return reply.status(401).send('Unauthorized');
    const body = (request.body || {}) as { mode?: string; libraryKey?: string; dryRun?: boolean };
    const mode = ['full','incremental','series','reprocess'].includes(body.mode || '') ? body.mode as 'full'|'incremental'|'series'|'reprocess' : 'incremental';
    if (body.libraryKey !== undefined && typeof body.libraryKey !== 'string') return reply.status(400).send({ error: 'libraryKey must be a string' });
    if (body.libraryKey && !config.series[body.libraryKey] && body.libraryKey !== 'filmes' && body.libraryKey !== 'chamadas' && !Object.keys(config.bumpers || {}).some(slug => `bumper:${slug}` === body.libraryKey)) return reply.status(400).send({ error: 'Unknown library key' });
    const started = startManagedScan(config, { mode, libraryKey: body.libraryKey, dryRun: !!body.dryRun });
    return reply.status(started ? 202 : 409).send({ success: started, scan: getManagedScan() });
});

server.get('/api/admin/scanner', async (request, reply) => {
    if (!(request.session as any).authenticated) return reply.status(401).send('Unauthorized');
    return { scan: getManagedScan() };
});

server.post('/api/admin/scanner/discover', async (request, reply) => {
    if (!(request.session as any).authenticated) return reply.status(401).send('Unauthorized');
    const body = (request.body || {}) as { parentPath?: string; exclude?: string[] };
    if (typeof body.parentPath !== 'string' || !Array.isArray(body.exclude) || body.exclude.length > 200 || body.exclude.some(item => typeof item !== 'string' || item.length > 128))
        return reply.status(400).send({ error: 'parentPath and an explicit exclude array are required' });
    try { return { suggestions: discoverSeriesFolders(body.parentPath, config, body.exclude) }; }
    catch (error) { return reply.status(400).send({ error: String(error) }); }
});

server.post('/api/admin/scanner/:action', async (request, reply) => {
    if (!(request.session as any).authenticated) return reply.status(401).send('Unauthorized');
    const action = (request.params as { action: string }).action;
    if (!['pause','resume','cancel'].includes(action)) return reply.status(400).send({ error: 'Invalid scanner action' });
    const success = controlManagedScan(action as 'pause'|'resume'|'cancel');
    return reply.status(success ? 200 : 409).send({ success, scan: getManagedScan() });
});

server.post('/api/admin/config', async (request, reply) => {
    if (!(request.session as any).authenticated) return reply.status(401).send('Unauthorized');
    const newConfig = request.body as Partial<CanalConfig>;
    if (!newConfig || typeof newConfig !== 'object' || Array.isArray(newConfig)) return reply.status(400).send({ error: 'Invalid configuration' });
    if (Object.hasOwn(newConfig, 'admin_password_hash')) return reply.status(400).send({ error: 'Protected field' });
    const nextConfig = { ...config, ...newConfig } as CanalConfig;
    if (!nextConfig.faixas || typeof nextConfig.faixas !== 'object' || !nextConfig.series || typeof nextConfig.series !== 'object') return reply.status(400).send({ error: 'Invalid configuration structure' });
    config = nextConfig;
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
    const { admin_password_hash: _secret, ...safeConfig } = config;
    return { success: true, config: safeConfig };
});

server.post('/api/skip', async (request, reply) => {
    const { channel } = request.body as { channel: string };

    if (channel === 'retro' || channel === 'filmes') {
        // Skip para um canal linear (Retro ou Filmes) — mesma lógica pros dois,
        // só troca qual scheduler é reacionado depois.
        const now = Date.now();
        const current = db.prepare("SELECT id, start_time, end_time FROM schedule WHERE canal = ? AND start_time <= ? AND end_time > ?").get(channel, now, now) as any;

        if (current) {
            db.prepare("UPDATE schedule SET end_time = ? WHERE id = ?").run(now, current.id);

            // Os itens já enfileirados depois deste continuam com o horário
            // de início antigo (calculado como se o item atual fosse tocar
            // até o fim original). Só encurtar o end_time cria um buraco real
            // na agenda até o horário em que o próximo item JÁ estava
            // programado pra começar — em filmes (blocos longos) isso pode
            // ser minutos de "sem sinal". Apaga a fila restante e deixa o
            // scheduler recriar do zero a partir de agora, sem buraco.
            db.prepare("DELETE FROM schedule WHERE canal = ? AND status = 'queued' AND id != ?").run(channel, current.id);

            console.log(`Skipped item ${current.id} on ${channel} channel.`);
            try {
                await (channel === 'retro' ? scheduler : movieScheduler).run();
            } catch (err) {
                console.error(`Erro ao reagendar ${channel} após skip:`, err);
            }
        } else {
            return reply.status(404).send({ error: `No item currently playing on ${channel} channel.` });
        }
    } else if (channel === 'dormir') {
        const now = Date.now();
        const current = db.prepare("SELECT id FROM schedule WHERE canal = 'dormir' AND start_time <= ? AND end_time > ?").get(now, now) as any;

        if (!current) {
            return reply.status(404).send({ error: 'No item currently playing on dormir channel.' });
        }

        db.prepare("UPDATE schedule SET end_time = ? WHERE id = ?").run(now, current.id);

        // O modo dormir não tem scheduler enchendo a fila sozinho — em vez
        // de apagar o restante (perderia os próximos episódios que a pessoa
        // escolheu), reempurra os itens que sobraram pra começarem agora,
        // em sequência, cada um mantendo sua própria duração.
        const restantes = db.prepare("SELECT * FROM schedule WHERE canal = 'dormir' AND status = 'queued' AND id != ? ORDER BY start_time ASC").all(current.id) as any[];
        let cursor = now;
        for (const item of restantes) {
            const duracao = item.end_time - item.start_time;
            db.prepare("UPDATE schedule SET start_time = ?, end_time = ? WHERE id = ?").run(cursor, cursor + duracao, item.id);
            cursor += duracao;
        }

        console.log(`Skipped item ${current.id} on dormir channel.`);
    } else {
        // Skip para um canal de série
        const serieChannel = db.prepare("SELECT * FROM serie_channels WHERE slug_serie = ?").get(channel) as any;

        if (!serieChannel) {
            return reply.status(404).send({ error: 'Series channel not found.' });
        }

        // Marcar o episódio atual como 'terminado' e forçar o próximo
        db.prepare("UPDATE serie_channels SET end_time = ? WHERE slug_serie = ?").run(Date.now(), channel);
        console.log(`Skipped item on series channel: ${channel}`);
        // Forçar re-execução dos schedulers para o próximo item entrar imediatamente
        seriesScheduler.run().catch(console.error);
    }

    return { success: true };
});

// API: Modo Dormir — catálogo pra escolher e início da sessão única
server.get('/api/sono/catalogo', async () => {
    const filmes = db.prepare("SELECT id, titulo, thumb_path, duracao_segundos FROM filmes ORDER BY titulo ASC").all() as any[];
    const episodios = db.prepare("SELECT id, slug_serie, temporada, episodio, titulo, thumb_path, duracao_segundos FROM media ORDER BY slug_serie, temporada, episodio").all() as any[];

    return {
        filmes: filmes.map(f => ({
            id: f.id, tipo: 'filme', titulo: f.titulo,
            thumb: f.thumb_path, duracao_segundos: f.duracao_segundos
        })),
        // Campos separados (slug/nome/temporada/episodio) em vez de um texto
        // pronto — o front agrupa por série e ordena por T/E a partir daqui.
        episodios: episodios.map(e => ({
            id: e.id, tipo: 'episodio', titulo: e.titulo,
            slug_serie: e.slug_serie,
            nome_serie: config.series[e.slug_serie]?.nome || e.slug_serie,
            temporada: e.temporada, episodio: e.episodio,
            thumb: e.thumb_path || `/poster/${e.slug_serie}`,
            duracao_segundos: e.duracao_segundos
        }))
    };
});

server.post('/api/sono/iniciar', async (request, reply) => {
    const { itens } = request.body as { itens: Array<{ tipo: 'filme' | 'episodio', id: number }> };

    if (!Array.isArray(itens) || itens.length === 0) {
        return reply.status(400).send({ error: 'Escolha pelo menos 1 item.' });
    }
    if (itens.length > 5) {
        return reply.status(400).send({ error: 'Máximo de 5 itens no modo dormir.' });
    }

    // Resolve todos os itens ANTES de mexer no banco — se algum id não
    // existir, cancela tudo em vez de gravar uma fila pela metade.
    const resolvidos = itens.map(({ tipo, id }) => {
        const tabela = tipo === 'filme' ? 'filmes' : 'media';
        const item = db.prepare(`SELECT * FROM ${tabela} WHERE id = ?`).get(id) as any;
        return item ? { tipo, item } : null;
    });

    if (resolvidos.some(r => r === null)) {
        return reply.status(404).send({ error: 'Um ou mais itens escolhidos não foram encontrados.' });
    }

    // Só uma sessão por vez no modo dormir — limpa a anterior e recria do
    // zero, encadeando os itens em sequência (fim de um = início do próximo).
    const blocoId = randomUUID();
    db.transaction(() => {
        db.prepare("DELETE FROM schedule WHERE canal = 'dormir'").run();
        let cursor = Date.now();

        for (const [index, r] of resolvidos.entries()) {
            const { tipo, item } = r!;
            const inicio = cursor;
            const fim = cursor + item.duracao_segundos * 1000;

            db.prepare(`
                INSERT INTO schedule (bloco_id, tipo, media_id, caminho_arquivo, seek_inicio, seek_fim, start_time, end_time, status, faixa_horaria, ordem_no_bloco, canal)
                VALUES (?, ?, ?, ?, 0, ?, ?, ?, 'queued', NULL, ?, 'dormir')
            `).run(
                blocoId,
                tipo === 'filme' ? 'filme' : 'episodio_completo',
                item.id, item.caminho_arquivo, item.duracao_segundos,
                inicio, fim, index + 1
            );

            cursor = fim;
        }

    })();

    return { success: true, sessao: blocoId };
});

// Start Server
const start = async () => {
    try {
        await initDb();
        if (process.env.CANALRETRO_DEV_MODE === '1') {
            const aiService = new AIAssistantService(db, new GeminiProvider(readGeminiKey));
            const aiAnalysis = new AIAnalysisService(db, aiService, config.series);
            server.register(adminAIRoutes(db, aiService, aiAnalysis));
        }
        // Preserve queued rows on restart: their absolute timestamps are the
        // pseudo-live contract shared by all viewers. Schedulers can append
        // missing future items without resetting the current transmission.

        // Inicia o servidor Fastify.
        const port = Number(process.env.CANALRETRO_PORT || 3000);
        const host = process.env.CANALRETRO_HOST || '0.0.0.0';
        await server.listen({ port, host });
        console.log(`Server listening on http://${host}:${port}`);
        
        // Primeira varredura de mídia ao iniciar para popular o banco de dados.
        await scanMedia(config);
    } catch (err) {
        server.log.error(err);
        process.exit(1);
    }
};

start();

