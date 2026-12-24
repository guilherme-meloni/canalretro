'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { normalizeGeminiCredential, readHidden } = require('./gemini-key');

const root = path.resolve(process.env.CANALRETRO_DEV_HOME || path.join(__dirname, '../.dev-v6'));
const file = path.join(root, 'secrets/gemini-api-key');

async function main() {
    if (!fs.existsSync(path.join(root, 'canal.config.json'))) {
        console.error('Ambiente DEV não encontrado. Este comando não cria nem inicializa ambientes.');
        process.exitCode = 2;
        return;
    }
    if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
        console.error('Execute este comando em um terminal interativo.');
        process.exitCode = 2;
        return;
    }
    if (fs.existsSync(file)) {
        const answer = await readHidden('Uma chave já está configurada. Substituir? (s/N): ');
        if (!/^s(im)?$/i.test(answer.trim())) {
            console.log('Chave mantida.');
            return;
        }
    }
    let key;
    try {
        key = normalizeGeminiCredential(await readHidden('Chave do Gemini (entrada oculta): '));
    } catch {
        console.error('Entrada vazia ou inválida; nada foi salvo.');
        process.exitCode = 2;
        return;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.chmodSync(path.dirname(file), 0o700);
    const temporary = `${file}.tmp-${process.pid}`;
    try {
        fs.writeFileSync(temporary, `${key}\n`, { mode: 0o600, flag: 'wx' });
        fs.chmodSync(temporary, 0o600);
        fs.renameSync(temporary, file);
        fs.chmodSync(file, 0o600);
    } catch {
        try { fs.unlinkSync(temporary); } catch {}
        console.error('Não foi possível armazenar a chave no ambiente DEV.');
        process.exitCode = 1;
        return;
    }
    console.log('Chave armazenada com permissões restritas no ambiente DEV.');
}

if (require.main === module) {
    main().catch(() => {
        console.error('Não foi possível configurar a chave.');
        process.exitCode = 1;
    });
}

module.exports = { main };
