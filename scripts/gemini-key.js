'use strict';

const { StringDecoder } = require('node:string_decoder');

function normalizeGeminiCredential(value) {
    if (typeof value !== 'string') throw new Error('invalid');
    if (/[\u0000-\u001f\u007f-\u009f]/u.test(value)) throw new Error('invalid');
    const normalized = value.trim();
    if (!normalized) throw new Error('invalid');
    return normalized;
}

function readHidden(question, { input = process.stdin, output = process.stdout } = {}) {
    return new Promise((resolve, reject) => {
        let value = '';
        let settled = false;
        const decoder = new StringDecoder('utf8');
        const previousRaw = input.isRaw;
        output.write(question);
        if (typeof input.setRawMode === 'function') input.setRawMode(true);
        const cleanup = () => {
            if (settled) return;
            settled = true;
            input.removeListener('data', onData);
            input.removeListener('end', onEnd);
            if (typeof input.setRawMode === 'function') input.setRawMode(Boolean(previousRaw));
        };
        const onEnd = () => { cleanup(); reject(new Error('input ended')); };
        const onData = chunk => {
            const text = decoder.write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            for (const char of text) {
                if (char === '\u0003') { cleanup(); reject(new Error('cancelled')); return; }
                if (char === '\r' || char === '\n') { cleanup(); output.write('\n'); resolve(value); return; }
                if (char === '\u007f' || char === '\b') { value = Array.from(value).slice(0, -1).join(''); continue; }
                value += char;
            }
        };
        input.on('data', onData);
        input.once('end', onEnd);
        input.resume();
    });
}

module.exports = { normalizeGeminiCredential, readHidden };
