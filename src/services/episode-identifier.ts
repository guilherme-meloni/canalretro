import path from 'node:path';

export type EpisodeSegment = 'A' | 'B' | null;
export type EpisodeIdentification = {
    status: 'identified' | 'absolute_candidate' | 'ambiguous' | 'unidentified' | 'movie_candidate' | 'special';
    season: number | null;
    episode: number | null;
    secondEpisode: number | null;
    segment: EpisodeSegment;
    title: string;
    pattern: string;
    evidence: string[];
};

const seasonWords: Record<string, number> = {
    primeira: 1, primeiro: 1, segunda: 2, segundo: 2, terceira: 3, terceiro: 3,
    quarta: 4, quarto: 4, quinta: 5, quinto: 5, sexta: 6, sexto: 6,
    setima: 7, sétima: 7, sétimo: 7, setimo: 7, oitava: 8, oitavo: 8,
    nona: 9, nono: 9, decima: 10, décima: 10, decimo: 10, décimo: 10,
};
const technical = /\b(?:2160p|1080p|720p|480p|h[ ._-]?264|h[ ._-]?265|x264|x265|hevc|avc|web[ ._-]?dl|webrip|bluray|blu[ ._-]?ray|brrip|dvdrip|aac|ac3|eac3|dts|truehd|hdr|10bit|8bit|dublado|dual[ ._-]?audio|legendado|pt[ ._-]?br|yash?soft|rmz)\b/ig;
const releaseYear = /\b(?:19|20)\d{2}\b/g;
const forbiddenEpisodeNumbers = new Set([480, 720, 1080, 2160]);

export function seasonFromPath(filePath: string): number | null {
    for (const part of filePath.split(/[\\/]/).reverse()) {
        let match = part.match(/\b(?:season|temporada|temp\.?|t|s)\s*[-_. ]?\s*(\d{1,2})\b/i);
        if (match) return Number(match[1]);
        match = part.match(/\b(\d{1,2})\s*(?:ª|a|º|o)?\s*temporada\b/i);
        if (match) return Number(match[1]);
        const word = part.match(/\b(primeira|primeiro|segunda|segundo|terceira|terceiro|quarta|quarto|quinta|quinto|sexta|sexto|s[eé]tima|s[eé]timo|oitava|oitavo|nona|nono|d[eé]cima|d[eé]cimo)\s+temporada\b/i);
        if (word) return seasonWords[word[1].toLowerCase()] ?? null;
    }
    return null;
}

function stripTech(text: string): string {
    return text.replace(technical, ' ').replace(releaseYear, ' ').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function cleanTitle(stem: string, prefix: string, seriesName?: string): string {
    let title = stem.slice(prefix.length).replace(/^[\s._:;\-–—()[\]]+/, '');
    if (seriesName) title = stripSeriesPrefix(title, seriesName);
    return stripTech(title).replace(/^(?:[-–—:|]+\s*)+/, '').trim();
}

function escapeRegExp(text: string): string { return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function stripSeriesPrefix(text: string, seriesName: string): string {
    const candidates = [seriesName];
    const lastWord = seriesName.trim().split(/\s+/).at(-1) || '';
    if (lastWord && !/^\d+$/.test(lastWord)) candidates.push(lastWord);
    for (const candidate of candidates) {
        const expression = new RegExp(`^${escapeRegExp(candidate)}\\b[\\s._:;\\-–—]*`, 'i');
        if (expression.test(text)) return text.replace(expression, '');
    }
    return text;
}
function isTechnicalOrYear(number: number): boolean { return forbiddenEpisodeNumbers.has(number) || (number >= 1900 && number <= 2099); }

export function identifyEpisode(filePath: string, options: { seriesName?: string; collectionMode?: 'season' | 'absolute' | 'unknown'; movieHint?: boolean } = {}): EpisodeIdentification {
    const stem = path.basename(filePath, path.extname(filePath));
    const folderSeason = seasonFromPath(filePath);
    const evidence: string[] = [];
    if (folderSeason !== null) evidence.push(`season-folder:${folderSeason}`);

    if (options.movieHint || /\b(?:o\s+filme|filme|movie|longa[- ]metragem)\b/i.test(stem)) {
        return { status: 'movie_candidate', season: null, episode: null, secondEpisode: null, segment: null, title: stripTech(stem), pattern: 'movie-title', evidence: ['movie-name'] };
    }
    if (/\b(?:especial|special|ova|filme\s+de\s+tv)\b/i.test(stem)) {
        return { status: 'special', season: folderSeason ?? 0, episode: null, secondEpisode: null, segment: null, title: stripTech(stem), pattern: 'special', evidence: [...evidence, 'special-marker'] };
    }

    const seasonEpisode = /(?:^|[\s._([{\-])(?:s|t)(\d{1,2})[\s._-]*e(?:p)?[\s._-]*(\d{1,3})([ab])?(?:[\s._-]*(?:e|[-+&])\s*(\d{1,3})([ab])?)?(?![a-z0-9])/i.exec(stem);
    if (seasonEpisode && !isTechnicalOrYear(Number(seasonEpisode[2]))) {
        const season = Number(seasonEpisode[1]);
        const episode = Number(seasonEpisode[2]);
        const second = seasonEpisode[4] ? Number(seasonEpisode[4]) : null;
        const segment = (seasonEpisode[3] || seasonEpisode[5] || '').toUpperCase() as EpisodeSegment | '';
        const prefix = seasonEpisode[0];
        return { status: 'identified', season, episode, secondEpisode: second, segment: segment || null,
            title: cleanTitle(stem, prefix, options.seriesName), pattern: 'season-episode', evidence: [...evidence, 'filename-season-episode'] };
    }
    const xPattern = /(?:^|[\s._([{\-])(\d{1,2})\s*x\s*(\d{1,3})([ab])?(?:\s*[-+&]\s*(\d{1,3})([ab])?)?(?![a-z0-9])/i.exec(stem);
    if (xPattern && !isTechnicalOrYear(Number(xPattern[2]))) {
        const prefix = xPattern[0];
        const season = Number(xPattern[1]);
        return { status: 'identified', season, episode: Number(xPattern[2]), secondEpisode: xPattern[4] ? Number(xPattern[4]) : null,
            segment: ((xPattern[3] || xPattern[5] || '').toUpperCase() || null) as EpisodeSegment,
            title: cleanTitle(stem, prefix, options.seriesName), pattern: 'season-x-episode', evidence: [...evidence, 'filename-season-x-episode'] };
    }
    const numbered = /(?:^|[\s._([{\-])(?:epis[oó]dio|ep)\s*0*(\d{1,4})([ab])?(?:\s*[-+&]\s*0*(\d{1,4})([ab])?)?(?![a-z0-9])/i.exec(stem);
    if (numbered && !isTechnicalOrYear(Number(numbered[1]))) {
        const episode = Number(numbered[1]);
        return { status: 'identified', season: folderSeason ?? 1, episode, secondEpisode: numbered[4] ? Number(numbered[4]) : null,
            segment: ((numbered[2] || numbered[5] || '').toUpperCase() || null) as EpisodeSegment,
            title: cleanTitle(stem, numbered[0], options.seriesName), pattern: 'episode-label', evidence: [...evidence, 'filename-episode-label'] };
    }

    let remainder = stem.trim();
    if (options.seriesName) remainder = stripSeriesPrefix(remainder, options.seriesName);
    const absolute = /^(\d{1,4})([ab])?(?:\s*[-+&]\s*(\d{1,4})([ab])?)?\b[\s._:;\-–—]*/i.exec(remainder);
    if (absolute) {
        const value = Number(absolute[1]);
        if (!isTechnicalOrYear(value)) {
            const title = stripTech(remainder.slice(absolute[0].length));
            const mode = options.collectionMode || 'unknown';
            const season = mode === 'season' ? folderSeason : null;
            const resolved = mode === 'absolute' || (mode === 'season' && folderSeason !== null);
            return { status: resolved ? 'identified' : 'absolute_candidate', season, episode: value,
                secondEpisode: absolute[3] ? Number(absolute[3]) : null,
                segment: ((absolute[2] || absolute[4] || '').toUpperCase() || null) as EpisodeSegment,
                title, pattern: 'leading-absolute', evidence: [...evidence, 'leading-number', ...(!resolved ? ['collection-review-required'] : [`collection-mode:${mode}`])] };
        }
    }
    return { status: 'unidentified', season: folderSeason, episode: null, secondEpisode: null, segment: null,
        title: stripTech(stem), pattern: 'title-only', evidence };
}

export function analyzeCollection(paths: string[], seriesName?: string): { mode: 'season' | 'absolute' | 'unknown'; identified: number; ambiguous: number; samples: EpisodeIdentification[] } {
    const parsed = paths.map(file => identifyEpisode(file, { seriesName }));
    const absolute = parsed.filter(item => item.status === 'absolute_candidate' && item.episode !== null).map(item => item.episode!);
    const leadingRatio = paths.length ? absolute.length / paths.length : 0;
    const sorted = [...new Set(absolute)].sort((a, b) => a - b);
    const sequential = sorted.length >= 3 && sorted[sorted.length - 1]! - sorted[0]! <= sorted.length * 1.5;
    const mode: 'season' | 'absolute' | 'unknown' = leadingRatio >= 0.65 && sequential ? 'absolute' :
        parsed.some(item => item.evidence.some(value => value.startsWith('season-folder:')) || (item.status === 'identified' && item.season !== null)) ? 'season' : 'unknown';
    return { mode, identified: parsed.filter(item => item.status === 'identified').length,
        ambiguous: parsed.filter(item => item.status === 'absolute_candidate' || item.status === 'unidentified').length, samples: parsed.slice(0, 20) };
}
