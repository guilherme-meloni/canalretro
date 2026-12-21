const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const envDir = process.env.CANALRETRO_DEV_HOME || path.join(root, '.dev-v6');
if (!fs.existsSync(path.join(envDir, 'canal.config.json'))) {
    console.error('Ambiente ausente. Execute npm run dev:setup primeiro.'); process.exit(2);
}
const build = spawnSync(process.execPath, [path.join(root, 'node_modules/typescript/bin/tsc'), '-p', path.join(root, 'tsconfig.dev.json')], { cwd: root, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status || 1);
const env = {
    ...process.env,
    CANALRETRO_PORT: '3001', CANALRETRO_HOST: '127.0.0.1',
    CANALRETRO_DB_PATH: path.join(envDir, 'data/canalretro.db'),
    CANALRETRO_CONFIG_PATH: path.join(envDir, 'canal.config.json'),
    CANALRETRO_SESSION_SECRET: fs.readFileSync(path.join(envDir, 'session.secret'), 'utf8').trim(),
    XDG_CACHE_HOME: path.join(envDir, 'cache'), XDG_STATE_HOME: path.join(envDir, 'state'),
    TMPDIR: path.join(envDir, 'tmp'), TEMP: path.join(envDir, 'tmp'), TMP: path.join(envDir, 'tmp'),
};
const log = fs.createWriteStream(path.join(envDir, 'logs/server.log'), { flags: 'a', mode: 0o600 });
const child = spawn(process.execPath, [path.join(root, 'dist-dev/index.js')], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
fs.writeFileSync(path.join(envDir, 'server.pid'), String(child.pid), { mode: 0o600 });
child.stdout.pipe(log); child.stderr.pipe(log);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', code => { try { fs.unlinkSync(path.join(envDir, 'server.pid')); } catch {} process.exitCode = code || 0; });
console.log(`CanalRetro v6 isolado iniciando em http://127.0.0.1:3001 (PID ${child.pid}). Log: .dev-v6/logs/server.log`);
