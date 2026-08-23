import Database from 'better-sqlite3';
import { BumperEntry } from '../types';
import { secureRandom, withJitter } from '../utils/random';

export function getCurrentFaixa(faixasConfig: { [key: string]: { inicio: string; fim: string } }, time: number): string {
    const date = new Date(time);
    const hours = date.getHours();
    const minutes = date.getMinutes();
    const timeStr = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;

    for (const [name, range] of Object.entries(faixasConfig)) {
        if (isTimeInRange(timeStr, range.inicio, range.fim)) {
            return name;
        }
    }
    return 'manha'; // fallback
}

export function isTimeInRange(time: string, start: string, end: string): boolean {
    if (start < end) {
        return time >= start && time < end;
    } else {
        // Overnight range (e.g. 22:00 to 06:00)
        return time >= start || time < end;
    }
}

export function weightedSample(items: { media: any, score: number }[]): any | null {
    // Jitter: perturba cada score em ±30% antes de sortear, quebrando
    // multiplicadores "redondos" que deixariam o schedule previsível.
    const jittered = items.map(item => ({
        media: item.media,
        score: withJitter(item.score)
    }));

    const totalScore = jittered.reduce((sum, item) => sum + item.score, 0);
    let random = secureRandom() * totalScore;
    for (const item of jittered) {
        random -= item.score;
        if (random <= 0) return item.media;
    }
    return jittered[0]?.media || null;
}

/**
 * Seleciona um bumper pra faixa horária dada.
 * serieSlug: passa o slug da série (ou 'filmes') pra dar peso dobrado a
 * bumpers com peso_serie_slug correspondente. null = sem tema preferencial.
 * Retorna null se não houver NENHUM bumper cadastrado pra essa faixa —
 * quem chama decide o que fazer nesse caso (ver movie-scheduler.ts: sem
 * bumper disponível, o conteúdo simplesmente não é cortado ali).
 */
export function selectBumper(db: Database.Database, faixa: string, serieSlug: string | null): BumperEntry | null {
    const allBumpers = db.prepare("SELECT * FROM bumpers").all() as any[];
    const candidates = allBumpers.filter(b => {
        const faixas = JSON.parse(b.faixas_permitidas);
        return faixas.includes(faixa);
    });

    if (candidates.length === 0) return null;

    const scored = candidates.map(b => {
        let score = 10;
        if (serieSlug && b.peso_serie_slug === serieSlug) {
            score = 20; // peso dobrado para bumpers temáticos
        }
        return { media: b, score };
    });

    return weightedSample(scored);
}
