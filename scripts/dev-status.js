const fs = require('node:fs');
const path = require('node:path');
const { resolveDevAddress } = require('./dev-address');
const root = path.resolve(__dirname, '..');
const envDir = process.env.CANALRETRO_DEV_HOME || path.join(root, '.dev-v6');
if (!fs.existsSync(envDir)) { console.log('Ambiente v6 não configurado.'); process.exit(1); }
const pidPath = path.join(envDir, 'server.pid');
const metadataPath = path.join(envDir, 'server.addresses.json');
const pid = fs.existsSync(pidPath) ? Number(fs.readFileSync(pidPath, 'utf8')) : 0;
let alive = false;
if (pid > 0) { try { process.kill(pid, 0); alive = true; } catch {} }
let address;
try {
    if (alive && fs.existsSync(metadataPath)) address = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
    else { const resolved = resolveDevAddress(); address = { ...resolved, port: 3001, localhostProxy: resolved.host !== '127.0.0.1' }; }
}
catch (error) { console.error(`Falha ao detectar endereço de desenvolvimento: ${error.message}`); process.exit(2); }
const localhostURL = `http://127.0.0.1:${address.port}`;
const primaryURL = `http://${address.host}:${address.port}`;
console.log(JSON.stringify({ configured: true, running: alive, pid: alive ? pid : null, host: address.host, port: address.port, primaryURL, tailscaleURL: address.tailscaleIP && address.host === address.tailscaleIP ? `http://${address.tailscaleIP}:${address.port}` : null, localhostURL: address.localhostProxy || address.host === '127.0.0.1' ? localhostURL : null, bindSource: address.source, database: path.join(envDir, 'data/canalretro.db'), config: path.join(envDir, 'canal.config.json'), log: path.join(envDir, 'logs/server.log'), build: path.join(root, 'dist-dev') }, null, 2));
