const fs = require('node:fs');
const path = require('node:path');
require('ts-node/register');

const root = path.resolve(__dirname, '..');
const envDir = process.env.CANALRETRO_DEV_HOME || path.join(root, '.dev-v6');
process.env.CANALRETRO_CONFIG_PATH ||= path.join(envDir, 'canal.config.json');
process.env.CANALRETRO_DB_PATH ||= path.join(envDir, 'data/canalretro.db');
const config = JSON.parse(fs.readFileSync(process.env.CANALRETRO_CONFIG_PATH, 'utf8'));
const args = process.argv.slice(2);
const rootIndex = args.indexOf('--root');
const excludeIndex = args.indexOf('--exclude');
const exclusions = excludeIndex >= 0 ? (args[excludeIndex + 1] || '').split(',').filter(Boolean) : [];
const allowed = new Set(['full','incremental','series','reprocess']);
const modeArg = args.find(arg => allowed.has(arg));
const mode = modeArg || 'incremental';
const seriesIndex = args.indexOf('--series');
const libraryKey = seriesIndex >= 0 ? args[seriesIndex + 1] : undefined;
const dryRun = args.includes('--dry-run');
(async () => {
    await require(path.join(root, 'dist-dev/init-db.js')).initDb();
    const scanner = require(path.join(root, 'dist-dev/services/scanner.js'));
    if (args[0] === 'discover') {
        if (rootIndex < 0 || excludeIndex < 0) throw new Error('Uso: npm run scan:dev -- discover --root /nas/midia --exclude pasta-pessoal,outro');
        const suggestions = scanner.discoverSeriesFolders(args[rootIndex + 1],config,exclusions);
        process.stdout.write(`${JSON.stringify({suggestions},null,2)}\n`);
        return;
    }
    const report = await scanner.runScan(config, { mode, libraryKey, dryRun });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = report.errors.length ? 1 : 0;
})().catch(error => { console.error(error); process.exitCode = 1; });
