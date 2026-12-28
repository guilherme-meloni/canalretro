const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');
const { resolveDevAddress } = require('./dev-address');

const root = path.resolve(__dirname, '..');
const envDir = process.env.CANALRETRO_DEV_HOME || path.join(root, '.dev-v6');
if (!fs.existsSync(path.join(envDir, 'canal.config.json'))) {
    console.error('Ambiente ausente. Execute npm run dev:setup primeiro.'); process.exit(2);
}
const build = spawnSync(process.execPath, [path.join(root, 'node_modules/typescript/bin/tsc'), '-p', path.join(root, 'tsconfig.dev.json')], { cwd: root, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status || 1);
const address = resolveDevAddress();
const port = 3001;
const env = {
    ...process.env,
    CANALRETRO_PORT: String(port), CANALRETRO_HOST: address.host,
    CANALRETRO_DB_PATH: path.join(envDir, 'data/canalretro.db'),
    CANALRETRO_CONFIG_PATH: path.join(envDir, 'canal.config.json'),
    CANALRETRO_AI_KEY_PATH: path.join(envDir, 'secrets/gemini-api-key'),
    CANALRETRO_DEV_MODE: '1',
    CANALRETRO_SESSION_SECRET: fs.readFileSync(path.join(envDir, 'session.secret'), 'utf8').trim(),
    XDG_CACHE_HOME: path.join(envDir, 'cache'), XDG_STATE_HOME: path.join(envDir, 'state'),
    TMPDIR: path.join(envDir, 'tmp'), TEMP: path.join(envDir, 'tmp'), TMP: path.join(envDir, 'tmp'),
};
const log = fs.createWriteStream(path.join(envDir, 'logs/server.log'), { flags: 'a', mode: 0o600 });
const child = spawn(process.execPath, [path.join(root, 'dist-dev/index.js')], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
fs.writeFileSync(path.join(envDir, 'server.pid'), String(child.pid), { mode: 0o600 });
child.stdout.pipe(log); child.stderr.pipe(log);
const metadataPath = path.join(envDir, 'server.addresses.json');
const useLocalProxy = address.host !== '127.0.0.1';
const proxy = useLocalProxy ? net.createServer(client => {
    const upstream = net.connect({ host: address.host, port });
    client.pipe(upstream); upstream.pipe(client);
    client.on('error', () => upstream.destroy()); upstream.on('error', () => client.destroy());
}) : null;
proxy?.on('error', error => {
    console.error(`Proxy local indisponível em 127.0.0.1:${port}: ${error.message}; mantendo o bind Tailscale.`);
    try { fs.writeFileSync(metadataPath, JSON.stringify({ host: address.host, source: address.source, tailscaleIP: address.tailscaleIP, port, localhostProxy: false }), { mode: 0o600 }); } catch {}
});
let shuttingDown = false;
function cleanup(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    if (proxy?.listening) proxy.close();
    if (signal && child.exitCode === null) child.kill(signal);
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => cleanup(signal));
if (proxy) proxy.listen({ host: '127.0.0.1', port });
fs.writeFileSync(metadataPath, JSON.stringify({ host: address.host, source: address.source, tailscaleIP: address.tailscaleIP, port, localhostProxy: useLocalProxy }), { mode: 0o600 });
child.on('error', error => { console.error(`Falha ao iniciar servidor v6: ${error.message}`); cleanup(); });
child.on('exit', code => {
    cleanup();
    for (const file of [path.join(envDir, 'server.pid'), metadataPath]) { try { fs.unlinkSync(file); } catch {} }
    log.end(); process.exitCode = code || 0;
});
const localURL = useLocalProxy ? `http://127.0.0.1:${port}` : null;
const remoteURL = `http://${address.host}:${port}`;
console.log(`CanalRetro v6 isolado iniciando em ${remoteURL}${localURL ? `; localhost: ${localURL}` : ''} (PID ${child.pid}). Log: ${path.join(envDir, 'logs/server.log')}`);
