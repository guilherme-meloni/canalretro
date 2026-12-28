import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const API_BASE = 'https://api.themoviedb.org/3';
const DEFAULT_TTL = 30 * 24 * 60 * 60 * 1000;

export type TmdbSearchResult = { id: number; name: string; originalName: string; firstAirDate: string | null; overview: string; posterPath: string | null; matchedQuery: string };
export type TmdbEpisode = { id: number; seasonNumber: number; episodeNumber: number; name: string; originalName: string; overview: string; airDate: string | null; stillPath: string | null; runtime: number | null; episodeType: string };
type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export function readTmdbApiKey(envPath = path.resolve(process.cwd(), '.env')): string | null {
    if (process.env.TMDB_API_KEY?.trim()) return process.env.TMDB_API_KEY.trim();
    try {
        const line = fs.readFileSync(envPath, 'utf8').split(/\r?\n/).find(value => /^\s*TMDB_API_KEY\s*=/.test(value));
        if (!line) return null;
        const value = line.slice(line.indexOf('=') + 1).trim().replace(/^['"]|['"]$/g, '');
        return value || null;
    } catch { return null; }
}

function object(value: unknown): Record<string, any> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('TMDB response schema invalid');
    return value as Record<string, any>;
}
function finiteInt(value: unknown): number | null { const n = Number(value); return Number.isInteger(n) ? n : null; }

export class TmdbService {
    private nextRequestAt = 0;
    constructor(private readonly db: Database.Database, private readonly apiKey: string | null = readTmdbApiKey(), private readonly fetcher: FetchLike = fetch, private readonly now: () => number = Date.now) {}

    hasCredential(): boolean { return Boolean(this.apiKey); }

    private cached(key: string): { value: any; stale: boolean } | null {
        const row = this.db.prepare('SELECT response_json,expires_at FROM tmdb_cache WHERE cache_key=?').get(key) as any;
        if (!row) return null;
        try { return { value: JSON.parse(row.response_json), stale: Number(row.expires_at) <= this.now() }; } catch { return null; }
    }

    private async request(endpoint: string, params: Record<string, string>, ttl = DEFAULT_TTL): Promise<any> {
        const search = new URLSearchParams(params);
        const cacheKey = `${endpoint}?${search.toString()}`;
        const cache = this.cached(cacheKey);
        if (cache && !cache.stale) return cache.value;
        if (!this.apiKey) {
            if (cache) return cache.value;
            throw new Error('TMDB credential unavailable and no cached response');
        }
        const withKey = new URLSearchParams(params); withKey.set('api_key', this.apiKey);
        let lastError = 'TMDB request failed';
        for (let attempt = 0; attempt < 3; attempt++) {
            const wait = Math.max(0, this.nextRequestAt - this.now());
            if (wait) await new Promise(resolve => setTimeout(resolve, wait));
            this.nextRequestAt = this.now() + 250;
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 12_000);
            try {
                const response = await this.fetcher(`${API_BASE}${endpoint}?${withKey.toString()}`, { headers: { accept: 'application/json' }, signal: controller.signal });
                if (response.status === 429 || response.status >= 500) {
                    const retryAfter = Number(response.headers.get('retry-after'));
                    lastError = `TMDB temporary HTTP ${response.status}`;
                    if (attempt < 2) { await new Promise(resolve => setTimeout(resolve, Math.min(10_000, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 500 * 2 ** attempt))); continue; }
                }
                if (!response.ok) {
                    if (cache) return cache.value;
                    if (response.status === 401 || response.status === 403) throw new Error('TMDB rejected the configured credential');
                    throw new Error(`TMDB HTTP ${response.status}`);
                }
                const data = object(await response.json());
                this.db.prepare(`INSERT INTO tmdb_cache(cache_key,response_json,fetched_at,expires_at) VALUES(?,?,?,?)
                    ON CONFLICT(cache_key) DO UPDATE SET response_json=excluded.response_json,fetched_at=excluded.fetched_at,expires_at=excluded.expires_at`)
                    .run(cacheKey, JSON.stringify(data), this.now(), this.now() + ttl);
                return data;
            } catch (error) {
                if (cache) return cache.value;
                if (error instanceof Error && error.name === 'AbortError') lastError = 'TMDB request timed out';
                else if (error instanceof Error && /TMDB (?:HTTP|rejected|response)/.test(error.message)) throw error;
                else lastError = 'TMDB network request unavailable';
            } finally { clearTimeout(timeout); }
        }
        if (cache) return cache.value;
        throw new Error(lastError);
    }

    async searchSeries(queries: string[], language = 'pt-BR'): Promise<TmdbSearchResult[]> {
        const uniqueQueries = [...new Set(queries.map(value => value.trim()).filter(Boolean))].slice(0, 3);
        const results = new Map<number,TmdbSearchResult>();
        for (const query of uniqueQueries) {
            const data = await this.request('/search/tv', { query, language, include_adult: 'false', page: '1' }, 14 * 24 * 60 * 60 * 1000);
            if (!Array.isArray(data.results)) throw new Error('TMDB search response schema invalid');
            for (const raw of data.results) {
                const row = object(raw); const id = finiteInt(row.id);
                if (id === null || typeof row.name !== 'string') continue;
                results.set(id, { id, name: row.name, originalName: typeof row.original_name === 'string' ? row.original_name : '',
                    firstAirDate: typeof row.first_air_date === 'string' ? row.first_air_date : null, overview: typeof row.overview === 'string' ? row.overview : '',
                    posterPath: typeof row.poster_path === 'string' ? row.poster_path : null, matchedQuery: query });
            }
        }
        return [...results.values()];
    }

    async linkSeries(slug: string, tmdbId: number, language = 'pt-BR'): Promise<TmdbSearchResult> {
        if (!Number.isInteger(tmdbId) || tmdbId <= 0) throw new Error('Invalid TMDB series ID');
        const raw = await this.request(`/tv/${tmdbId}`, { language });
        if (finiteInt(raw.id) !== tmdbId || typeof raw.name !== 'string') throw new Error('TMDB series response schema invalid');
        const result: TmdbSearchResult = { id: tmdbId, name: raw.name, originalName: typeof raw.original_name === 'string' ? raw.original_name : '',
            firstAirDate: typeof raw.first_air_date === 'string' ? raw.first_air_date : null, overview: typeof raw.overview === 'string' ? raw.overview : '',
            posterPath: typeof raw.poster_path === 'string' ? raw.poster_path : null, matchedQuery: '' };
        this.db.prepare(`INSERT INTO tmdb_series_links(slug_serie,tmdb_series_id,series_name,original_name,language,source,linked_at,updated_at)
            VALUES(?,?,?,?,?,'user',?,?) ON CONFLICT(slug_serie) DO UPDATE SET tmdb_series_id=excluded.tmdb_series_id,series_name=excluded.series_name,
            original_name=excluded.original_name,language=excluded.language,source='user',updated_at=excluded.updated_at`)
            .run(slug,tmdbId,result.name,result.originalName,language,this.now(),this.now());
        return result;
    }

    async getSeason(tmdbId: number, seasonNumber: number, language = 'pt-BR', persist = true): Promise<TmdbEpisode[]> {
        if (!Number.isInteger(seasonNumber) || seasonNumber < 0) throw new Error('Invalid season number');
        const data = await this.request(`/tv/${tmdbId}/season/${seasonNumber}`, { language });
        if (!Array.isArray(data.episodes)) throw new Error('TMDB season response schema invalid');
        const originalNames=new Map<number,string>();
        if(language==='pt-BR'){
            try{const original=await this.request(`/tv/${tmdbId}/season/${seasonNumber}`,{language:'en-US'});if(Array.isArray(original.episodes))for(const value of original.episodes){const row=object(value);const id=finiteInt(row.id);if(id!==null&&typeof row.name==='string')originalNames.set(id,row.name);}}catch{/* localized catalog remains useful offline without the optional original-language response */}
        }
        const episodes: TmdbEpisode[] = [];
        const save = this.db.prepare(`INSERT INTO tmdb_episode_catalog(id,tmdb_series_id,season_number,episode_number,name,original_name,overview,air_date,still_path,runtime,episode_type,language,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET tmdb_series_id=excluded.tmdb_series_id,season_number=excluded.season_number,episode_number=excluded.episode_number,
            name=excluded.name,original_name=excluded.original_name,overview=excluded.overview,air_date=excluded.air_date,still_path=excluded.still_path,runtime=excluded.runtime,episode_type=excluded.episode_type,language=excluded.language,updated_at=excluded.updated_at`);
        const write = this.db.transaction((items: TmdbEpisode[]) => { for (const episode of items) save.run(episode.id,tmdbId,episode.seasonNumber,episode.episodeNumber,episode.name,episode.originalName,episode.overview,episode.airDate,episode.stillPath,episode.runtime,episode.episodeType,language,this.now()); });
        for (const value of data.episodes) {
            const row = object(value); const id = finiteInt(row.id); const ep = finiteInt(row.episode_number);
            if (id === null || ep === null || typeof row.name !== 'string') continue;
            episodes.push({ id, seasonNumber: finiteInt(row.season_number) ?? seasonNumber, episodeNumber: ep, name: row.name,
                originalName: originalNames.get(id) || '', overview: typeof row.overview === 'string' ? row.overview : '',
                airDate: typeof row.air_date === 'string' ? row.air_date : null, stillPath: typeof row.still_path === 'string' ? row.still_path : null,
                runtime: finiteInt(row.runtime), episodeType: typeof row.episode_type === 'string' ? row.episode_type : 'standard' });
        }
        if(persist) write(episodes);
        return episodes;
    }

    async refreshSeries(slug: string, language = 'pt-BR'): Promise<{ series: TmdbSearchResult; seasons: number; episodes: number }> {
        const link = this.db.prepare('SELECT tmdb_series_id FROM tmdb_series_links WHERE slug_serie=?').get(slug) as any;
        if (!link) throw new Error('Series has no TMDB link');
        const raw = await this.request(`/tv/${link.tmdb_series_id}`, { language });
        if (!Array.isArray(raw.seasons)) throw new Error('TMDB series response schema invalid');
        const series = await this.linkSeries(slug,Number(link.tmdb_series_id),language);
        let episodeCount = 0;
        for (const season of raw.seasons) {
            const number = finiteInt(object(season).season_number);
            if (number !== null && number >= 0) episodeCount += (await this.getSeason(Number(link.tmdb_series_id),number,language)).length;
        }
        return { series, seasons: raw.seasons.length, episodes: episodeCount };
    }
}

export function normalizeTitle(input: string): string {
    return input.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR')
        .replace(/\b(?:dublado|dual audio|pt br|720p|1080p|2160p|h264|h265|x264|x265|web dl|webrip|bluray|dvdrip)\b/g,' ')
        .replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
}

function tokenSimilarity(a: string, b: string): number {
    if (!a || !b) return 0;
    if (a === b) return 100;
    const aa = new Set(a.split(' ')); const bb = new Set(b.split(' '));
    const intersection = [...aa].filter(token => bb.has(token)).length;
    const jaccard = intersection / new Set([...aa,...bb]).size;
    const compactA = a.replace(/\s/g,''); const compactB = b.replace(/\s/g,'');
    let edits = 0; const rows = Array.from({length:compactA.length+1},(_,i)=>i);
    let prev = rows;
    for (let i=1;i<=compactB.length;i++) { const cur=[i]; for(let j=1;j<=compactA.length;j++) cur[j]=Math.min(cur[j-1]!+1,prev[j]!+1,prev[j-1]!+(compactA[j-1]===compactB[i-1]?0:1)); prev=cur; }
    edits=prev[compactA.length]!;
    const editScore=1-edits/Math.max(compactA.length,compactB.length,1);
    return Math.round(Math.max(jaccard,editScore)*100);
}

export type LocalEpisode = { id:number; slug:string; path:string; title:string; season:number|null; episode:number|null; duration:number|null };
export type MatchProposal = { mediaId:number; catalogEpisodeId:number|null; associationOrder:number; segmentLabel:string|null; status:'suggested'|'ambiguous'|'no_match'; source:'local'|'scanner'; evidence:string[]; reason:string; score:number|null };

export class EpisodeMatcher {
    constructor(private readonly db: Database.Database, private readonly now: () => number = Date.now) {}

    preview(slug: string, limit = 2000): MatchProposal[] {
        const link=this.db.prepare('SELECT tmdb_series_id,series_name,default_order_name FROM tmdb_series_links WHERE slug_serie=?').get(slug) as any;
        if(!link) throw new Error('Series has no TMDB link');
        const media=this.db.prepare('SELECT id,slug_serie,caminho_arquivo,titulo,temporada,episodio,duracao_segundos FROM media WHERE slug_serie=? ORDER BY id LIMIT ?').all(slug,Math.max(1,Math.min(limit,5000))) as any[];
        const catalog=this.db.prepare('SELECT id,season_number,episode_number,name,overview,runtime FROM tmdb_episode_catalog WHERE tmdb_series_id=?').all(link.tmdb_series_id) as any[];
        const proposals:MatchProposal[]=[];
        for(const row of media){
            const stem=path.basename(row.caminho_arquivo,path.extname(row.caminho_arquivo));
            const reversed=/\bE(\d{1,3})[._-]?S(\d{1,2})\b/i.exec(stem);
            const grouped=/(?:S\d{1,2}E|^|[ ._-])(\d{1,2}(?:E\d{1,2}){1,})\b/i.exec(stem);
            const paired=/\bS(\d{1,2})[._ -]*E(\d{1,3})([AB])?\s*[-+&]\s*E?(\d{1,3})([AB])?\b/i.exec(stem);
            const segment=/\bS(\d{1,2})[._ -]*E(\d{1,3})([AB])\b/i.exec(stem);
            const movieCandidate=/\b(?:o\s+filme|filme|movie|longa[- ]metragem)\b/i.test(stem);
            const season=reversed?Number(reversed[2]):row.temporada;
            const episode=reversed?Number(reversed[1]):row.episodio;
            const explicitOrder=/\b(?:S\d{1,2}E\d{1,3}|T\d{1,2}E\d{1,3}|\d{1,2}x\d{1,3}|(?:EP|EPIS[ÓO]DIO)\s*\d{1,4})\b/i.test(stem)||Boolean(reversed);
            const tailWord=normalizeTitle(link.series_name).split(' ').at(-1)||'';
            const absolutePrefix=/^\d{1,4}(?:\s|[-_.])/.test(stem)||Boolean(tailWord&&new RegExp(`^${tailWord.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\s+\\d{1,4}(?:\\s|[-_.])`,'i').test(normalizeTitle(stem)));
            let fileTitle=stem.replace(/\bE\d{1,3}[._-]?S\d{1,2}\b/i,'').replace(/\bS\d{1,2}E\d{1,3}\b/i,'').replace(/\b\d{1,2}(?:E\d{1,2}){1,}\b/i,'');
            const seriesName=normalizeTitle(link.series_name);const normalizedFile=normalizeTitle(fileTitle);
            let localTitle=seriesName&&normalizedFile.startsWith(seriesName+' ')?normalizedFile.slice(seriesName.length+1):normalizedFile;
            if(/^(?:by|dark|rmz|episodio|episode)(?:\s+(?:by|dark|rmz|episodio|episode))*$/.test(localTitle))localTitle='';
            const storedTitle=normalizeTitle(row.titulo);const usefulStoredTitle=storedTitle!==normalizeTitle(stem)&&!/^episodio\s+\d+$/.test(storedTitle)?storedTitle:'';
            if(movieCandidate){proposals.push({mediaId:row.id,catalogEpisodeId:null,associationOrder:0,segmentLabel:null,status:'no_match',source:'scanner',evidence:['movie marker in filename'],reason:'Separated film candidate; do not map as an ordinary episode.',score:null});continue;}
            const evidence:string[]=[];
            if(link.default_order_name&&link.default_order_name!=='season')evidence.push(`series uses episode order “${link.default_order_name}”`);
            let pool:any[]=[];
            if(link.default_order_name&&link.default_order_name!=='season'&&episode!==null){const order=this.db.prepare('SELECT catalog_episode_id FROM tmdb_episode_order WHERE slug_serie=? AND order_name=? AND order_index=?').get(slug,link.default_order_name,episode) as any;if(order)pool=catalog.filter(item=>item.id===order.catalog_episode_id);}
            else pool=catalog.filter(item=>item.season_number===season&&item.episode_number===episode);
            if(reversed){evidence.push('reversed filename pattern E##S##');evidence.push(`proposed season ${season} from filename`);evidence.push(`proposed episode ${episode} from filename`);}
            else if(season!==null&&episode!==null)evidence.push('existing local season/episode values');
            if(grouped){
                proposals.push({mediaId:row.id,catalogEpisodeId:null,associationOrder:0,segmentLabel:null,status:'ambiguous',source:'scanner',evidence:[`grouped episode numbers ${grouped[1]!.split('E').join(', ')}`,`runtime ${Math.round(row.duracao_segundos||0)} seconds`],reason:'File appears to contain multiple episode parts; confirm the TMDB season and each episode before linking.',score:null});
                continue;
            }
            if(absolutePrefix&&!explicitOrder&&(!link.default_order_name||link.default_order_name==='season')){
                proposals.push({mediaId:row.id,catalogEpisodeId:null,associationOrder:0,segmentLabel:null,status:'ambiguous',source:'scanner',evidence:[`absolute collection number ${episode??'unknown'}`,`series order is not configured`],reason:'Absolute numbering cannot be mapped to season order without an explicit administrator-defined TMDB order.',score:null});continue;
            }
            if(paired){
                const pairedSeason=Number(paired[1]);const episodeNumbers=[Number(paired[2]),Number(paired[4])];
                for(let index=0;index<episodeNumbers.length;index++){
                    const item=catalog.find(candidate=>candidate.season_number===pairedSeason&&candidate.episode_number===episodeNumbers[index]);
                    proposals.push({mediaId:row.id,catalogEpisodeId:item?.id??null,associationOrder:index,segmentLabel:paired[index===0?3:5]?.toUpperCase()||null,status:'ambiguous',source:'scanner',evidence:[`explicit paired numbering S${pairedSeason}E${episodeNumbers[index]}`,`runtime ${Math.round(row.duracao_segundos||0)} seconds (auxiliary only)`],reason:'Paired episode file needs review of both catalog entries before application.',score:null});
                }
                continue;
            }
            const titleForMatch=localTitle||usefulStoredTitle;
            if(!localTitle&&usefulStoredTitle)evidence.push('existing local metadata title');
            if(segment)evidence.push(`segment marker ${segment[3].toUpperCase()}`);
            if(!pool.length&&titleForMatch){
                const ranked=catalog.map(item=>({item,score:tokenSimilarity(titleForMatch,normalizeTitle(item.name))})).filter(item=>item.score>=70).sort((a,b)=>b.score-a.score);
                if(ranked.length&&(!ranked[1]||ranked[0]!.score-ranked[1].score>=12)) {
                    if(season!==null&&episode!==null){proposals.push({mediaId:row.id,catalogEpisodeId:ranked[0]!.item.id,associationOrder:0,segmentLabel:null,status:'ambiguous',source:'local',evidence:[`normalized filename title resembles catalog episode “${ranked[0]!.item.name}”`,`local number is S${season}E${episode}`,`catalog number is S${ranked[0]!.item.season_number}E${ranked[0]!.item.episode_number}`],reason:'Title and local numbering point to different catalog records.',score:ranked[0]!.score});continue;}
                    pool=[ranked[0]!.item];evidence.push('normalized title similarity');
                }
            }
            if(!pool.length){proposals.push({mediaId:row.id,catalogEpisodeId:null,associationOrder:0,segmentLabel:null,status:'no_match',source:'scanner',evidence,reason:'No catalog episode met the season/episode and title evidence rules.',score:null});continue;}
            if(pool.length>1){proposals.push({mediaId:row.id,catalogEpisodeId:null,associationOrder:0,segmentLabel:null,status:'ambiguous',source:'scanner',evidence,reason:'More than one catalog episode matches the available evidence.',score:null});continue;}
            const candidate=pool[0]!;const score=tokenSimilarity(titleForMatch,normalizeTitle(candidate.name));
            const runtime=Number(row.duracao_segundos||0);const runtimeEvidence=runtime&&candidate.runtime?Math.abs(runtime-candidate.runtime)<=180:'unknown';
            if(runtimeEvidence===true)evidence.push('duration is consistent (auxiliary evidence only)');
            const titleConflict=Boolean(titleForMatch&&score<35&& !reversed);
            const storedConflict=Boolean(localTitle&&usefulStoredTitle&&tokenSimilarity(usefulStoredTitle,normalizeTitle(candidate.name))<35&&score>=70);
            if(titleConflict||storedConflict){proposals.push({mediaId:row.id,catalogEpisodeId:candidate.id,associationOrder:0,segmentLabel:null,status:'ambiguous',source:'scanner',evidence:[...evidence,storedConflict?`existing local title conflicts with catalog title “${candidate.name}”`:`title differs from catalog title “${candidate.name}”`],reason:'Numbering or filename title conflicts with existing metadata; review before applying.',score});continue;}
            if(score>=70)evidence.push(`normalized title similarity score ${score}/100 (heuristic, not probability)`);
            const status:MatchProposal['status']=score>=70?'suggested':'ambiguous';
            proposals.push({mediaId:row.id,catalogEpisodeId:candidate.id,associationOrder:0,segmentLabel:segment?segment[3].toUpperCase():null,status,source:'scanner',evidence,
                reason:status==='suggested'?'Season/episode and normalized title evidence align; administrator approval is still required.':'Numbering aligns but title evidence is insufficient for automatic confidence.',score});
        }
        return proposals;
    }

    store(proposals: MatchProposal[]): number {
        const stmt=this.db.prepare(`INSERT INTO episode_match_candidates(media_id,catalog_episode_id,association_order,segment_label,status,source,evidence_json,reason,score,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(media_id,catalog_episode_id,association_order) DO UPDATE SET segment_label=excluded.segment_label,status=excluded.status,source=excluded.source,evidence_json=excluded.evidence_json,reason=excluded.reason,score=excluded.score,updated_at=excluded.updated_at
            WHERE episode_match_candidates.locked=0 AND episode_match_candidates.status NOT IN ('confirmed','manual','blocked','rejected')`);
        const updateNull=this.db.prepare(`UPDATE episode_match_candidates SET segment_label=?,status=?,source=?,evidence_json=?,reason=?,score=?,updated_at=?
            WHERE id=? AND locked=0 AND status NOT IN ('confirmed','manual','blocked','rejected')`);
        const findNull=this.db.prepare('SELECT id FROM episode_match_candidates WHERE media_id=? AND catalog_episode_id IS NULL AND association_order=? LIMIT 1');
        const tx=this.db.transaction((items:MatchProposal[])=>{for(const item of items){
            if(item.catalogEpisodeId===null){const existing=findNull.get(item.mediaId,item.associationOrder) as any;if(existing){updateNull.run(item.segmentLabel,item.status,item.source,JSON.stringify(item.evidence),item.reason,item.score,this.now(),existing.id);continue;}}
            stmt.run(item.mediaId,item.catalogEpisodeId,item.associationOrder,item.segmentLabel,item.status,item.source,JSON.stringify(item.evidence),item.reason,item.score,this.now(),this.now());
        }});
        tx(proposals);return proposals.length;
    }
}
