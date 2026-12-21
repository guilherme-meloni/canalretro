const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const envDir = process.env.CANALRETRO_DEV_HOME || path.join(root, '.dev-v6');
if (!fs.existsSync(envDir)) { console.log('Ambiente v6 não configurado.'); process.exit(1); }
const pidPath = path.join(envDir, 'server.pid');
const pid = fs.existsSync(pidPath) ? Number(fs.readFileSync(pidPath, 'utf8')) : 0;
let alive = false;
if (pid > 0) { try { process.kill(pid, 0); alive = true; } catch {} }
console.log(JSON.stringify({ configured: true, running: alive, pid: alive ? pid : null, url: 'http://127.0.0.1:3001', database: path.join(envDir, 'data/canalretro.db'), config: path.join(envDir, 'canal.config.json'), log: path.join(envDir, 'logs/server.log'), build: path.join(root, 'dist-dev') }, null, 2));
