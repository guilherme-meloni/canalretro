import crypto from 'crypto';

/**
 * Gera um float em [0, 1) usando entropia real do SO (crypto.randomInt),
 * em vez do PRNG determinístico do processo (Math.random / xorshift128+).
 */
export function secureRandom(): number {
    return crypto.randomInt(0, 2 ** 32) / 2 ** 32;
}

/**
 * Gera um inteiro em [0, max) usando entropia real do SO.
 * Substitui o padrão Math.floor(Math.random() * max).
 */
export function secureRandomInt(max: number): number {
    if (max <= 0) return 0;
    return crypto.randomInt(0, max);
}

/**
 * Aplica um "jitter" multiplicativo ao score de um item, pra quebrar
 * multiplicadores redondos (ex: bônus de diversidade 2x) que deixavam
 * o schedule com padrões previsíveis mesmo com sampling ponderado.
 * Faixa: score * [0.7, 1.3]
 */
export function withJitter(score: number): number {
    return score * (0.7 + secureRandom() * 0.6);
}
