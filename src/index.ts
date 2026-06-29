import fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyCookie from '@fastify/cookie';
import fastifySession from '@fastify/session';
import fastifyView from '@fastify/view';
import path from 'path';
import fs from 'fs';
import Database from 'better-sqlite3';
import ffmpeg from 'fluent-ffmpeg';
import { CanalConfig } from './types';
import { scanMedia } from './services/scanner';
import { Scheduler } from './services/scheduler';
import { SeriesScheduler } from './services/series-scheduler';

const configPath = path.join(__dirname, '../canal.config.json');
let config: CanalConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));

const dbPath = path.join(__dirname, '../data/canalretro.db');
const db = new Database(dbPath);

const server = fastify({ logger: true });

// Schedulers
const scheduler = new Scheduler(config);
const seriesScheduler = new SeriesScheduler(config);

// Run schedulers every 5 seconds
setInterval(() => {
    scheduler.run().catch(console.error);
    seriesScheduler.run().catch(console.error);
}, 5000);

// Static files
server.register(fastifyStatic, {
    root: path.join(__dirname, '../public'),
    prefix: '/',
});

// Cookie & Session
server.register(fastifyCookie);
server.register(fastifySession, {
    secret: 'a-very-long-and-secure-secret-key-for-session',
    cookie: { secure: false } // Change to true if using HTTPS
});

function isNative(filePath: string): boolean {
    const ext = path.extname(filePath).toLowerCase();
    return ['.mp4', '.m4v', '.webm'].includes(ext);
}

// API: Now Playing (Modo 1)
server.get('/api/now', async (request, reply) => {
    const now = Date.now();
    const current = db.prepare("SELECT * FROM schedule WHERE start_time <= ? AND end_time > ?").get(now, now) as any;

    if (!current) {
        return { error: 'Nothing playing' };
    }

    const mediaInfo = current.media_id ? db.prepare("SELECT * FROM media WHERE id = ?").get(current.media_id) as any : null;
    const next = db.prepare("SELECT * FROM schedule WHERE start_time >= ? ORDER BY start_time ASC LIMIT 1").get(current.end_time) as any;
    
    let serie = null;
    let episodio = null;

    if (mediaInfo) {
        serie = config.series[mediaInfo.slug_serie] || { nome: mediaInfo.slug_serie };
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
        episodio,
        proximo: next ? { tipo: next.tipo, nome: next.tipo === 'episodio_parte' ? 'Episódio' : next.tipo } : null,
        faixa_atual: current.faixa_horaria
    };
});

// API: Series Channel Now (Modo 2)
server.get('/api/canal/:slug/now', async (request, reply) => {
    const { slug } = request.params as { slug: string };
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

    return {
        item_id: media.id,
        caminho,
        seek_segundos: seek,
        duracao_restante: (channel.end_time - now) / 1000,
        serie: { nome: serie.nome, thumb: serie.pasta + '/poster.jpg' },
        episodio: {
            temporada: media.temporada,
            numero: media.episodio,
            titulo: media.titulo,
            progress: `ep ${currentProgress} de ${totalEpisodes.count}`
        }
    };
});

// API: List Channels
server.get('/api/canais', async () => {
    const channels = Object.entries(config.series).map(([slug, s]) => ({
        slug,
        nome: s.nome,
        poster: `/poster/${slug}`
    }));

    return [
        { slug: 'retro', nome: 'Canal Retro', type: 'retro', poster: '/assets/images/retro-poster.jpg' },
        ...channels
    ];
});

// Serve posters dynamically from NAS path
server.get('/poster/:slug', async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const serie = config.series[slug];
    
    if (!serie) return reply.status(404).send('Not found');
    
    const posterPath = path.join(serie.pasta, 'poster.jpg');
    if (fs.existsSync(posterPath)) {
        const stream = fs.createReadStream(posterPath);
        reply.type('image/jpeg');
        return reply.send(stream);
    }
    
    // Fallback placeholder
    return reply.redirect(`https://placehold.co/400x600/3c3836/ebdbb2?text=${encodeURIComponent(serie.nome)}`);
});

// Streaming: HTTP Range support + On-the-fly Transcoding
server.get('/stream/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { t } = request.query as { t?: string };
    const item = db.prepare("SELECT * FROM schedule WHERE id = ?").get(id) as any;

    if (!item) return reply.status(404).send('Not found');
    return streamFile(item.caminho_arquivo, parseFloat(t || '0'), request, reply);
});

server.get('/stream/canal/:slug/:media_id', async (request, reply) => {
    const { media_id } = request.params as { media_id: string };
    const { t } = request.query as { t?: string };
    const media = db.prepare("SELECT * FROM media WHERE id = ?").get(media_id) as any;

    if (!media) return reply.status(404).send('Not found');
    return streamFile(media.caminho_arquivo, parseFloat(t || '0'), request, reply);
});

// Disk Warm-up: pre-open next file when current is near end
const warmedFiles = new Map<string, fs.ReadStream>();

setInterval(() => {
    const now = Date.now();
    const current = db.prepare("SELECT * FROM schedule WHERE start_time <= ? AND end_time > ?").get(now, now) as any;
    if (current && (current.end_time - now) < 30000) {
        const next = db.prepare("SELECT * FROM schedule WHERE start_time >= ? ORDER BY start_time ASC LIMIT 1").get(current.end_time) as any;
        if (next && !warmedFiles.has(next.caminho_arquivo)) {
            console.log(`Warming up next file: ${next.caminho_arquivo}`);
            const stream = fs.createReadStream(next.caminho_arquivo, { start: 0, end: 1024 }); // Just touch it
            warmedFiles.set(next.caminho_arquivo, stream);
            setTimeout(() => warmedFiles.delete(next.caminho_arquivo), 60000);
        }
    }
}, 10000);

async function streamFile(filePath: string, startTime: number, request: any, reply: any) {
    if (!fs.existsSync(filePath)) return reply.status(404).send('File not found');

    const ext = path.extname(filePath).toLowerCase();
    const isNative = ['.mp4', '.m4v', '.webm'].includes(ext);

    if (isNative) {
        const stat = fs.statSync(filePath);
        const fileSize = stat.size;
        const range = request.headers.range;

        if (range) {
            const parts = range.replace(/bytes=/, "").split("-");
            const start = parseInt(parts[0], 10);
            const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
            const chunksize = (end - start) + 1;
            const file = fs.createReadStream(filePath, { start, end });
            
            const head = {
                'Content-Range': `bytes ${start}-${end}/${fileSize}`,
                'Accept-Ranges': 'bytes',
                'Content-Length': chunksize,
                'Content-Type': 'video/mp4',
            };
            reply.code(206).headers(head);
            return reply.send(file);
        } else {
            const head = {
                'Content-Length': fileSize,
                'Content-Type': 'video/mp4',
            };
            reply.code(200).headers(head);
            return reply.send(fs.createReadStream(filePath));
        }
    } else {
        // Non-native format (AVI, MKV, etc) -> Transcode on the fly
        console.log(`Transcoding on-the-fly: ${path.basename(filePath)} from ${startTime}s`);
        
        const command = ffmpeg(filePath)
            .seekInput(startTime)
            .format('mp4')
            .videoCodec('libx264')
            .audioCodec('aac')
            .outputOptions([
                '-movflags frag_keyframe+empty_moov+default_base_moof',
                '-preset ultrafast',
                '-tune zerolatency',
                '-threads 0',
                '-crf 23',
                '-pix_fmt yuv420p' // Compatibility for some players
            ])
            .on('error', (err) => {
                if (err.message.includes('SIGKILL') || err.message.includes('Output stream closed')) {
                    return; // Ignore expected terminations
                }
                console.error('FFmpeg Error:', err.message);
            });

        reply.headers({
            'Content-Type': 'video/mp4',
            'Cache-Control': 'no-cache',
            'Connection': 'keep-alive'
        });

        return reply.send(command.pipe());
    }
}

server.get('/api/admin/check-setup', async () => {
    return { needsSetup: !config.admin_password_hash };
});

// Admin Setup / Login
server.post('/admin/setup', async (request, reply) => {
    const { password } = request.body as any;
    if (config.admin_password_hash) return reply.status(403).send('Forbidden');
    
    const { hash } = await import('bcrypt');
    const hashedPassword = await hash(password, 10);
    config.admin_password_hash = hashedPassword;
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
    return { success: true };
});

server.post('/api/admin/login', async (request, reply) => {
    const { password } = request.body as any;
    const { compare } = await import('bcrypt');
    
    if (await compare(password, config.admin_password_hash)) {
        (request.session as any).authenticated = true;
        return { success: true };
    }
    return reply.status(401).send({ error: 'Invalid password' });
});

server.get('/api/admin/status', async (request, reply) => {
    if (!(request.session as any).authenticated) return reply.status(401).send('Unauthorized');
    
    const now = Date.now();
    const playing = db.prepare("SELECT * FROM schedule WHERE status = 'playing'").get() as any;
    const queued = db.prepare("SELECT * FROM schedule WHERE status = 'queued' ORDER BY start_time ASC LIMIT 8").all();
    
    return {
        playing,
        queued,
        config
    };
});

server.post('/api/admin/rescan', async (request, reply) => {
    if (!(request.session as any).authenticated) return reply.status(401).send('Unauthorized');
    await scanMedia(config);
    return { success: true };
});

server.post('/api/admin/config', async (request, reply) => {
    if (!(request.session as any).authenticated) return reply.status(401).send('Unauthorized');
    const newConfig = request.body as CanalConfig;
    config = { ...config, ...newConfig };
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
    return { success: true };
});

server.post('/api/skip', async (request, reply) => {
    const { channel } = request.body as { channel: string };

    if (channel === 'retro') {
        // Skip para o canal Retro (principal)
        const now = Date.now();
        const current = db.prepare("SELECT id, start_time, end_time FROM schedule WHERE start_time <= ? AND end_time > ?").get(now, now) as any;

        if (current) {
            db.prepare("UPDATE schedule SET end_time = ? WHERE id = ?").run(now, current.id);
            console.log(`Skipped item ${current.id} on retro channel.`);
            // Forçar re-execução dos schedulers para o próximo item entrar imediatamente
            scheduler.run().catch(console.error);
        } else {
            return reply.status(404).send({ error: 'No item currently playing on retro channel.' });
        }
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

// Start Server
const start = async () => {
    try {
        // Limpa a fila de itens 'queued' ao iniciar. Isso força uma regeneração completa do schedule com base nas faixas horárias e conteúdo mais recentes do config.
        db.prepare("DELETE FROM schedule WHERE status = 'queued'").run();
        console.log('Fila de agendamento (queued) limpa para sincronização com config.');

        // Inicia o servidor Fastify.
        await server.listen({ port: 3000, host: '0.0.0.0' });
        console.log('Server listening on http://localhost:3000');
        
        // Primeira varredura de mídia ao iniciar para popular o banco de dados.
        await scanMedia(config);
    } catch (err) {
        server.log.error(err);
        process.exit(1);
    }
};

start();
};

start();
TE FROM schedule WHERE status = 'queued'").run();
        console.log('Fila de agendamento (queued) limpa para sincronização com config.');

        await server.listen({ port: 3000, host: '0.0.0.0' });
        console.log('Server listening on http://localhost:3000');
        
        // Initial scan
        await scanMedia(config);
    } catch (err) {
        server.log.error(err);
        process.exit(1);
    }
};

start();
' });
        console.log('Server listening on http://localhost:3000');
        
        // Initial scan
        await scanMedia(config);
    } catch (err) {
        server.log.error(err);
        process.exit(1);
    }
};

start();
