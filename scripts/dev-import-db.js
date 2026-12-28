const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

const root = path.resolve(__dirname, '..');
const envDir = process.env.CANALRETRO_DEV_HOME || path.join(root, '.dev-v6');
const sourcePath = path.resolve(process.argv[2] || path.join(root, 'data/canalretro.db'));
const allowedSource = path.join(root, 'data/canalretro.db');

async function main() {
    if (sourcePath !== allowedSource) throw new Error(`Origem permitida somente: ${allowedSource}`);
    if (!fs.existsSync(path.join(envDir, 'canal.config.json'))) throw new Error('Ambiente v6 não configurado');
    const pidPath = path.join(envDir, 'server.pid');
    if (fs.existsSync(pidPath)) {
        const pid = Number(fs.readFileSync(pidPath, 'utf8'));
        try { process.kill(pid, 0); throw new Error('Pare o processo dev antes de importar um banco'); } catch (error) { if (error.message.includes('Pare')) throw error; }
    }
    const targetPath = path.join(envDir, 'data/canalretro.db');
    const stagingPath = `${targetPath}.importing-${process.pid}`;
    const backupPath = `${targetPath}.before-import-${Date.now()}.bak`;
    const source = new Database(sourcePath, { readonly: true, fileMustExist: true });
    try {
        await source.backup(stagingPath);
    } finally { source.close(); }
    const staged = new Database(stagingPath, { readonly: true, fileMustExist: true });
    const check = staged.pragma('integrity_check', { simple: true });
    const hasMedia = staged.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='media'").get();
    const count = hasMedia ? staged.prepare('SELECT COUNT(*) AS n FROM media').get().n : 0;
    staged.close();
    if (check !== 'ok' || count === 0) { fs.rmSync(stagingPath, { force: true }); throw new Error(`Snapshot recusado: integrity=${check}, episodes=${count}`); }
    if (fs.existsSync(targetPath)) fs.renameSync(targetPath, backupPath);
    fs.renameSync(stagingPath, targetPath);
    fs.chmodSync(targetPath, 0o600);
    console.log(JSON.stringify({ imported: true, episodes: count, source: sourcePath, target: targetPath, previousDevDb: fs.existsSync(backupPath) ? backupPath : null, integrity: check }, null, 2));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
