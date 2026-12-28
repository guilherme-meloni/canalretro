const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Database = require('better-sqlite3');

const root = path.resolve(__dirname, '..');
const envDir = process.env.CANALRETRO_DEV_HOME || path.join(root, '.dev-v6');
const args = process.argv.slice(2);
const fromIndex = args.indexOf('--from-db');
const sourceDb = fromIndex >= 0 ? args[fromIndex + 1] : null;

async function main() {
    if (fs.existsSync(envDir)) throw new Error(`${envDir} já existe. Setup não sobrescreve ambiente existente.`);
    if (fromIndex >= 0 && (!sourceDb || sourceDb.startsWith('--'))) throw new Error('Uso: npm run dev:setup -- --from-db /caminho/canalretro.db');
    fs.mkdirSync(envDir, { mode: 0o700 });
    for (const name of ['data', 'cache', 'logs', 'tmp', 'state']) fs.mkdirSync(path.join(envDir, name), { mode: 0o700 });

    const mediaRoot = process.env.CANALRETRO_LIBRARY_ROOT || '/nas/midia';
    const config = {
        faixas: {
            manha: { inicio: '06:00', fim: '12:00' }, tarde: { inicio: '12:00', fim: '18:00' },
            noite: { inicio: '18:00', fim: '00:00' }, madrugada: { inicio: '00:00', fim: '06:00' },
        },
        series: {},
        filmes: { pasta: path.join(mediaRoot, 'Filmes'), faixas: ['manha', 'tarde', 'noite', 'madrugada'] },
        bumpers: {},
        chamadas_path: path.join(mediaRoot, 'chamadas'),
        admin_password_hash: '',
    };
    fs.writeFileSync(path.join(envDir, 'canal.config.json'), JSON.stringify(config, null, 2), { mode: 0o600, flag: 'wx' });
    fs.writeFileSync(path.join(envDir, 'session.secret'), crypto.randomBytes(48).toString('hex'), { mode: 0o600, flag: 'wx' });
    const targetDb = path.join(envDir, 'data', 'canalretro.db');
    if (sourceDb) {
        const resolvedSource = path.resolve(sourceDb);
        if (!fs.statSync(resolvedSource).isFile()) throw new Error('Banco de origem não é arquivo regular');
        const source = new Database(resolvedSource, { readonly: true, fileMustExist: true });
        try { await source.backup(targetDb); } finally { source.close(); }
        fs.chmodSync(targetDb, 0o600);
    } else {
        const empty = new Database(targetDb);
        empty.close();
        fs.chmodSync(targetDb, 0o600);
    }
    console.log(`Ambiente v6 criado em ${envDir}${sourceDb ? ' com snapshot SQLite consistente' : ' com banco vazio'}; porta 3001.`);
    console.log('A configuração é independente e não copia hash/senha de produção. A biblioteca configurada é consumida somente para leitura pelo scanner/player.');
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
