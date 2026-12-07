import { randomInt, randomUUID } from 'node:crypto';
import type { WebSocket } from '@fastify/websocket';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const sourcePath = /^\/stream\/(?:[1-9]\d*|canal\/[A-Za-z0-9_.%~-]+\/[1-9]\d*)$/;
const programme = z.object({
    type: z.literal('state'),
    source: z.string().max(240).regex(sourcePath).or(z.literal('')),
    channel: z.string().max(100),
    title: z.string().max(180),
    next: z.string().max(180),
    clock: z.string().max(10),
    position: z.number().min(0).max(86400),
    volume: z.number().min(0).max(1),
    playing: z.boolean(),
    version: z.number().int().min(0),
});
const command = z.discriminatedUnion('action', [
    z.object({ action: z.literal('step'), direction: z.union([z.literal(-1), z.literal(1)]) }),
    z.object({ action: z.literal('select'), channel: z.string().min(1).max(100) }),
    z.object({ action: z.literal('volume'), volume: z.number().min(0).max(1) }),
    z.object({ action: z.literal('skip') }),
]);
const messages = z.discriminatedUnion('type', [
    programme,
    z.object({ type: z.literal('host') }),
    z.object({ type: z.literal('join'), code: z.string().length(6) }),
    z.object({ type: z.literal('confirm') }),
    z.object({ type: z.literal('disconnect') }),
    z.object({ type: z.literal('command'), command }),
    z.object({ type: z.literal('audio'), enabled: z.boolean(), version: z.number().int().min(0) }),
]);

interface Pair {
    code: string;
    expires: number;
    tv: WebSocket;
    controller?: WebSocket;
    audioKey?: string;
    latest?: z.infer<typeof programme>;
    activeAudio?: () => void;
}

const codes = new Map<string, Pair>();
const sockets = new Map<WebSocket, Pair>();
const audioKeys = new Map<string, Pair>();

function send(socket: WebSocket | undefined, message: object) {
    if (socket && socket.readyState === socket.OPEN && socket.bufferedAmount < 65536) {
        socket.send(JSON.stringify(message));
    }
}

function end(pair: Pair, reason: string) {
    codes.delete(pair.code);
    sockets.delete(pair.tv);
    if (pair.controller) sockets.delete(pair.controller);
    if (pair.audioKey) audioKeys.delete(pair.audioKey);
    pair.activeAudio?.();
    send(pair.tv, { type: 'closed', reason });
    send(pair.controller, { type: 'closed', reason });
}

export function openRemoteAudio(key: string, source: string, position: number, cancel: () => void) {
    const pair = audioKeys.get(key);
    if (!pair?.latest?.playing || pair.latest.source !== source ||
        !Number.isFinite(position) || Math.abs(position - pair.latest.position) > 10) return null;

    pair.activeAudio?.();
    pair.activeAudio = cancel;
    return () => {
        if (pair.activeAudio === cancel) delete pair.activeAudio;
    };
}

export const remoteRoutes: FastifyPluginAsync = async server => {
    const clients = new Set<WebSocket>();
    const live = new Set<WebSocket>();
    const attempts = new Map<string, { count: number; until: number }>();
    const heartbeat = setInterval(() => {
        const now = Date.now();
        for (const pair of codes.values()) if (pair.expires <= now) end(pair, 'Código expirado.');
        for (const [ip, limit] of attempts) if (limit.until <= now) attempts.delete(ip);
        for (const socket of clients) {
            if (!live.delete(socket)) socket.terminate();
            else socket.ping();
        }
    }, 10000);
    heartbeat.unref();
    server.addHook('onClose', async () => clearInterval(heartbeat));

    server.get('/api/controle', {
        websocket: true,
        preValidation: async (request, reply) => {
            const origin = request.headers.origin;
            if (!origin || !/^https?:\/\//.test(origin) || URL.parse(origin)?.host !== request.host.toLowerCase()) {
                return reply.code(403).send();
            }
        }
    }, (socket, request) => {
        if (clients.size >= 128) {
            socket.close(1013);
            return;
        }
        clients.add(socket);
        live.add(socket);
        socket.on('pong', () => live.add(socket));
        socket.on('close', () => {
            const pair = sockets.get(socket);
            if (pair) end(pair, 'Controle desconectado.');
            clients.delete(socket);
            live.delete(socket);
        });

        let lastState = 0;
        let commandAt = 0;
        socket.on('message', raw => {
            let input: unknown;
            try { input = JSON.parse(raw.toString()); } catch { return; }
            const parsed = messages.safeParse(input);
            if (!parsed.success) return;
            const data = parsed.data;
            const existing = sockets.get(socket);
            const now = Date.now();

            if (data.type === 'host' && !existing) {
                let code: string;
                do { code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join(''); }
                while (codes.has(code));
                const pair: Pair = { code, expires: now + 180000, tv: socket };
                codes.set(code, pair);
                sockets.set(socket, pair);
                send(socket, { type: 'code', code, expires: pair.expires });
                return;
            }
            if (data.type === 'join' && !existing) {
                const limit = attempts.get(request.ip);
                const count = limit && limit.until > now ? limit.count : 0;
                if (count >= 12) {
                    send(socket, { type: 'error', reason: 'Muitas tentativas. Aguarde um minuto.' });
                    return;
                }
                attempts.set(request.ip, { count: count + 1, until: count ? limit!.until : now + 60000 });
                const pair = codes.get(data.code);
                if (!pair || pair.expires <= now || pair.controller) {
                    send(socket, { type: 'error', reason: 'Código inválido, ocupado ou expirado.' });
                    return;
                }
                pair.controller = socket;
                sockets.set(socket, pair);
                send(socket, { type: 'waiting' });
                send(pair.tv, { type: 'request' });
                return;
            }
            if (!existing) return;
            if (data.type === 'disconnect') {
                end(existing, 'Controle desconectado.');
                return;
            }
            const onTV = existing.tv === socket;
            if (data.type === 'confirm' && onTV && existing.controller && !existing.audioKey && now < existing.expires) {
                codes.delete(existing.code);
                existing.audioKey = randomUUID();
                audioKeys.set(existing.audioKey, existing);
                send(existing.tv, { type: 'linked' });
                send(existing.controller, { type: 'linked', audioKey: existing.audioKey });
                return;
            }
            if (!existing.audioKey) return;

            if (data.type === 'state' && onTV && now - lastState >= 200) {
                lastState = now;
                if (!data.playing || existing.latest?.source !== data.source || existing.latest.version !== data.version) {
                    existing.activeAudio?.();
                    send(existing.tv, { type: 'audio', enabled: false });
                }
                existing.latest = data;
                send(existing.controller, data);
            } else if (data.type === 'command' && !onTV && now - commandAt >= 85) {
                commandAt = now;
                send(existing.tv, data);
            } else if (data.type === 'audio' && !onTV && (!data.enabled || existing.latest?.playing && existing.latest.version === data.version)) {
                send(existing.tv, data);
            }
        });
    });
};
