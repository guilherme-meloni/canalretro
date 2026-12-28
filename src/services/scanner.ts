import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { CanalConfig } from '../types';
import { analyzeCollection, identifyEpisode } from './episode-identifier';

const mediaExtensions = new Set(['.mp4', '.mkv', '.avi', '.mov', '.ts', '.m4v', '.webm']);
const excludedNames = /^(?:backup|\.trash-1000|lost\+found|tmp|temp|temporary|cache|node_modules|\.git|dados|musicas|greta|novo)$/i;
const dbPath = process.env.CANALRETRO_DB_PATH || path.join(__dirname, '../../data/canalretro.db');
let defaultDb: Database.Database | undefined;
function getDb(): Database.Database {
    if (!defaultDb) { defaultDb = new Database(dbPath); defaultDb.pragma('busy_timeout = 5000'); }
    return defaultDb;
}

export type ScanOptions = {
    mode?: 'full' | 'incremental' | 'series' | 'reprocess';
    libraryKey?: string;
    dryRun?: boolean;
    onProgress?: (progress: ScanProgress) => void;
    control?: { paused: boolean; cancelled: boolean };
};
export type ScanProgress = { id: string; state: string; discovered: number; processed: number; errors: number; current?: string };
export type ScanReport = {
    id: string; mode: string; dryRun: boolean; roots: number; seriesFound: number; discovered: number; newFiles: number;
    unchanged: number; modified: number; moved: number; missing: number; duplicateCandidates: number;
    identified: number; ambiguous: number; unidentified: number; movies: number; otherMedia: number; seriesFiles: number; corrupt: number; partial: number;
    ffprobeCalls: number; errors: string[]; elapsedMs: number; rssStartBytes: number; rssEndBytes: number; rssPeakBytes: number; collections: Record<string, CollectionReport>;
};
export type CollectionReport = { files: number; identified: number; ambiguous: number; unidentified: number; movies: number; mode: string; samples: Array<{ file: string; status: string; season: number | null; episode: number | null; title: string }> };

type Found = { path: string; libraryKey: string; kind: 'series' | 'movie' | 'bumper' | 'call'; seriesName?: string; faixas?: string[] };

function within(root: string, candidate: string): boolean {
    const relative = path.relative(root, candidate);
    return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

function walk(root: string, out: Found[], base: Omit<Found, 'path'>, errors: string[]): void {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(root, { withFileTypes: true }); }
    catch (error) { errors.push(`read ${root}: ${String(error)}`); return; }
    for (const entry of entries) {
        if (entry.name.startsWith('.') || excludedNames.test(entry.name)) continue;
        const full = path.join(root, entry.name);
        try {
            if (entry.isSymbolicLink()) continue;
            if (entry.isDirectory()) { walk(full, out, base, errors); continue; }
            if (entry.isFile() && (mediaExtensions.has(path.extname(entry.name).toLowerCase()) || /\.(?:mp4|mkv|avi|mov|ts|m4v|webm)\.(?:part|partial|download|tmp)$/i.test(entry.name))) out.push({ ...base, path: full });
        } catch (error) { errors.push(`stat ${full}: ${String(error)}`); }
    }
}

function authorizedRoots(config: CanalConfig, key?: string): Array<{ key: string; path: string; kind: Found['kind']; name?: string; faixas?: string[] }> {
    const roots: ReturnType<typeof authorizedRoots> = [];
    for (const [slug, serie] of Object.entries(config.series || {})) roots.push({ key: slug, path: serie.pasta, kind: 'series', name: serie.nome, faixas: serie.faixas });
    if (config.filmes?.pasta) roots.push({ key: 'filmes', path: config.filmes.pasta, kind: 'movie', faixas: config.filmes.faixas });
    for (const [slug, bumper] of Object.entries(config.bumpers || {})) roots.push({ key: `bumper:${slug}`, path: bumper.pasta, kind: 'bumper', faixas: bumper.faixas });
    if (config.chamadas_path) roots.push({ key: 'chamadas', path: config.chamadas_path, kind: 'call' });
    return roots.filter(item => !key || item.key === key || (item.kind === 'series' && item.key === key));
}

export async function getFileDuration(filePath: string, timeoutMs = 20_000): Promise<number> {
    return new Promise((resolve, reject) => {
        const child = spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath], { stdio: ['ignore', 'pipe', 'pipe'] });
        let stdout = ''; let stderr = '';
        const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('ffprobe timeout')); }, timeoutMs);
        child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
        child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
        child.on('error', error => { clearTimeout(timer); reject(error); });
        child.on('close', code => {
            clearTimeout(timer);
            if (code !== 0) reject(new Error(stderr.slice(0, 500) || `ffprobe exited ${code}`));
            else { const duration = Number(stdout.trim()); if (!Number.isFinite(duration) || duration <= 0) reject(new Error('invalid media duration')); else resolve(duration); }
        });
    });
}

function quickSignature(stat: fs.Stats): string { return `${stat.size}:${Math.floor(stat.mtimeMs / 1000)}`; }
export async function runScan(config: CanalConfig, options: ScanOptions = {}, database?: Database.Database): Promise<ScanReport> {
    database ||= getDb();
    const started = Date.now();
    const rssStartBytes = process.memoryUsage().rss;
    const mode = options.mode || 'incremental';
    const id = randomUUID();
    const report: ScanReport = { id, mode, dryRun: !!options.dryRun, roots: 0, seriesFound: Object.keys(config.series || {}).length, discovered: 0, newFiles: 0, unchanged: 0,
        modified: 0, moved: 0, missing: 0, duplicateCandidates: 0, identified: 0, ambiguous: 0, unidentified: 0, movies: 0, otherMedia: 0, seriesFiles: 0,
        corrupt: 0, partial: 0, ffprobeCalls: 0, errors: [], elapsedMs: 0, rssStartBytes, rssEndBytes: rssStartBytes, rssPeakBytes: rssStartBytes, collections: {} };
    const roots = authorizedRoots(config, options.libraryKey);
    const found: Found[] = [];
    let unavailable = false;
    const authorizedBase = path.resolve(process.env.CANALRETRO_LIBRARY_ROOT || '/nas/midia');
    for (const root of roots) {
        if (!path.isAbsolute(root.path)) { report.errors.push(`ignored non-absolute library path: ${root.path}`); continue; }
        if (!within(authorizedBase,path.resolve(root.path))) { report.errors.push(`library outside authorized root: ${root.key}`); continue; }
        let realRoot: string;
        try { realRoot = fs.realpathSync(root.path); }
        catch { unavailable = true; report.errors.push(`library unavailable: ${root.key}`); continue; }
        if (!within(authorizedBase,realRoot)) { report.errors.push(`root resolves outside authorized root: ${root.key}`); continue; }
        report.roots++;
        walk(realRoot, found, { libraryKey: root.key, kind: root.kind, seriesName: root.name, faixas: root.faixas }, report.errors);
    }
    report.discovered = found.length;
    const run = database.prepare(`INSERT INTO scanner_runs (id,mode,library_key,state,discovered,started_at,updated_at,report_json) VALUES (?,?,?,?,?,?,?,?)`);
    if (!options.dryRun) run.run(id, mode, options.libraryKey || null, 'running', found.length, started, Date.now(), '{}');
    const seen = new Set<string>();
    const filesBySeries = new Map<string, Found[]>();
    for (const file of found.filter(item => item.kind === 'series')) {
        const list = filesBySeries.get(file.libraryKey) || []; list.push(file); filesBySeries.set(file.libraryKey, list);
    }
    const collectionModes = new Map<string, 'season' | 'absolute' | 'unknown'>();
    for (const [slug, files] of filesBySeries) collectionModes.set(slug, analyzeCollection(files.map(file => file.path), files[0]?.seriesName).mode);
    const insertMedia = database.prepare(`INSERT INTO media (slug_serie,temporada,episodio,titulo,sinopse,caminho_arquivo,duracao_segundos,thumb_path,faixas_permitidas) VALUES (?,?,?,?,?,?,?,?,?)`);
    const updateState = database.prepare(`INSERT INTO scanner_file_state (path,library_key,size_bytes,mtime_ms,quick_signature,last_seen_scan,state,updated_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(path) DO UPDATE SET library_key=excluded.library_key,size_bytes=excluded.size_bytes,mtime_ms=excluded.mtime_ms,quick_signature=excluded.quick_signature,last_seen_scan=excluded.last_seen_scan,state=excluded.state,updated_at=excluded.updated_at`);
    const upsertPending = database.prepare(`INSERT INTO scanner_pending (library_key,path,kind,proposed_json,reason,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(path) DO UPDATE SET library_key=excluded.library_key,kind=excluded.kind,proposed_json=excluded.proposed_json,reason=excluded.reason,updated_at=excluded.updated_at`);
    const knownPath = database.prepare('SELECT id, duracao_segundos, titulo FROM media WHERE caminho_arquivo=? UNION ALL SELECT id,duracao_segundos,titulo FROM filmes WHERE caminho_arquivo=? LIMIT 1');
    const knownOther = (table: string, filePath: string): any => database.prepare(`SELECT id FROM ${table} WHERE caminho_arquivo=? LIMIT 1`).get(filePath);
    const previousState = database.prepare('SELECT * FROM scanner_file_state WHERE path=?');
    const sameSig = database.prepare('SELECT path FROM scanner_file_state WHERE size_bytes=? AND quick_signature=? AND path<>? AND library_key=? LIMIT 1');
    let processed = 0;
    for (const item of found) {
        while (options.control?.paused && !options.control.cancelled) await new Promise(resolve => setTimeout(resolve, 100));
        if (options.control?.cancelled) break;
        if (options.mode === 'series' && item.kind !== 'series') continue;
        let stat: fs.Stats;
        try { stat = fs.statSync(item.path); } catch (error) { report.errors.push(`stat ${item.path}: ${String(error)}`); continue; }
        const sig = quickSignature(stat); seen.add(item.path);
        report.rssPeakBytes = Math.max(report.rssPeakBytes, process.memoryUsage().rss);
        const incomplete = stat.size === 0 || /\.(?:part|partial|download|tmp)$/i.test(item.path);
        if (incomplete) report.partial++;
        const prev = previousState.get(item.path) as any;
        const known = (item.kind === 'series' || item.kind === 'movie') ? knownPath.get(item.path, item.path) as any : knownOther(item.kind === 'bumper' ? 'bumpers' : 'chamadas', item.path);
        const isKnown = !!known || !!prev;
        const changed = !!prev && prev.quick_signature !== sig;
        if (!changed && isKnown && mode !== 'reprocess') report.unchanged++;
        else if (changed) report.modified++;
        else if (!isKnown) report.newFiles++;
        const matchingSignature = sameSig.get(stat.size, sig, item.path, item.libraryKey) as any;
        const movedFrom = matchingSignature && !fs.existsSync(matchingSignature.path) ? matchingSignature : null;
        if (matchingSignature && !movedFrom) report.duplicateCandidates++;
        const ident = item.kind === 'series' ? identifyEpisode(item.path, { seriesName: item.seriesName, collectionMode: collectionModes.get(item.libraryKey) || 'unknown' }) : null;
        if (ident?.status === 'identified') report.identified++;
        else if (ident && ['absolute_candidate','ambiguous','special'].includes(ident.status)) report.ambiguous++;
        else if (ident?.status === 'unidentified') report.unidentified++;
        if (ident?.status === 'movie_candidate' || item.kind === 'movie') report.movies++;
        if (item.kind === 'bumper' || item.kind === 'call') report.otherMedia++;

        let probedDuration = 0;
        let probeFailed = false;
        if (!options.dryRun && !known && !movedFrom && !incomplete) {
            report.ffprobeCalls++;
            try { probedDuration = await getFileDuration(item.path); }
            catch (error) { probeFailed = true; report.corrupt++; report.errors.push(`ffprobe ${item.path}: ${String(error)}`); }
        }

        if (!options.dryRun) {
            const perform = database.transaction(() => {
                if (item.kind === 'series' && ident) {
                    if (ident.status === 'identified' && !known && !probeFailed) {
                        const old = movedFrom;
                        if (old) {
                            report.moved++;
                            database.prepare('UPDATE media SET caminho_arquivo=? WHERE caminho_arquivo=?').run(item.path, old.path);
                            database.prepare("UPDATE scanner_file_state SET state='missing',updated_at=? WHERE path=?").run(Date.now(),old.path);
                        }
                        else {
                            insertMedia.run(item.libraryKey, ident.season, ident.episode, ident.title || path.basename(item.path,path.extname(item.path)), '', item.path, Math.round(probedDuration), '', JSON.stringify(item.faixas || []));
                        }
                    }
                    if (ident.status !== 'identified' || probeFailed || incomplete || mode === 'reprocess') upsertPending.run(item.libraryKey, item.path, probeFailed ? 'corrupt' : incomplete ? 'partial' : mode === 'reprocess' ? 'reprocess_candidate' : ident.status, JSON.stringify(ident), probeFailed ? 'ffprobe failed; inspect file' : incomplete ? 'zero-size or temporary media file' : mode === 'reprocess' ? 'identification proposal ready for review' : ident.evidence.join(',') || 'insufficient filename/folder evidence', Date.now());
                    if (changed) upsertPending.run(item.libraryKey, item.path, 'modified', JSON.stringify({ size: stat.size, mtimeMs: stat.mtimeMs }), 'file changed; technical metadata review/reprocess required', Date.now());
                } else if (movedFrom) {
                    report.moved++;
                    const table = item.kind === 'movie' ? 'filmes' : item.kind === 'bumper' ? 'bumpers' : 'chamadas';
                    database.prepare(`UPDATE ${table} SET caminho_arquivo=? WHERE caminho_arquivo=?`).run(item.path,movedFrom.path);
                    database.prepare("UPDATE scanner_file_state SET state='missing',updated_at=? WHERE path=?").run(Date.now(),movedFrom.path);
                } else if (item.kind === 'movie' && !known && !probeFailed) {
                    database.prepare('INSERT INTO filmes (titulo,sinopse,caminho_arquivo,thumb_path,duracao_segundos,faixas_permitidas) VALUES (?,?,?,?,?,?)')
                        .run(path.basename(item.path,path.extname(item.path)), '', item.path, '', Math.round(probedDuration), JSON.stringify(item.faixas || []));
                } else if (item.kind === 'bumper' && !known && !probeFailed) {
                    const slug = item.libraryKey.replace(/^bumper:/,'');
                    database.prepare('INSERT INTO bumpers (slug,caminho_arquivo,duracao_segundos,faixas_permitidas) VALUES (?,?,?,?)')
                        .run(slug,item.path,Math.round(probedDuration),JSON.stringify(item.faixas || []));
                } else if (item.kind === 'call' && !known && !probeFailed) {
                    const parent = path.basename(path.dirname(item.path));
                    const [current,next] = parent.includes('-') ? parent.split('-',2) : [null,parent];
                    database.prepare('INSERT INTO chamadas (slug_atual,slug_proximo,caminho_arquivo,duracao_segundos) VALUES (?,?,?,?)')
                        .run(current,next,item.path,Math.round(probedDuration));
                }
                updateState.run(item.path,item.libraryKey,stat.size,stat.mtimeMs,sig,id,probeFailed?'corrupt':incomplete?'partial':'present',Date.now());
            });
            perform();
        }
        processed++;
        options.onProgress?.({ id, state: 'running', discovered: found.length, processed, errors: report.errors.length, current: item.path });
    }
    if (!unavailable && !options.dryRun && !options.control?.cancelled) {
        const old = database.prepare(`SELECT path FROM scanner_file_state WHERE last_seen_scan<>?${options.libraryKey ? ' AND library_key=?' : ''} AND state='present'`).all(...(options.libraryKey ? [id, options.libraryKey] : [id])) as Array<{path:string}>;
        for (const row of old) { if (seen.has(row.path)) continue; report.missing++; database.prepare("UPDATE scanner_file_state SET state='missing',updated_at=? WHERE path=?").run(Date.now(),row.path); }
    }
    for (const [slug, files] of filesBySeries) {
        report.seriesFiles += files.length;
        const parsed = files.map(file => ({ file, id: identifyEpisode(file.path,{seriesName:file.seriesName,collectionMode:collectionModes.get(slug)||'unknown'}) }));
        const counts = parsed.reduce((acc,item) => { if (item.id.status==='identified') acc.identified++; else if (item.id.status==='unidentified') acc.unidentified++; else if (item.id.status==='movie_candidate') acc.movies++; else acc.ambiguous++; return acc; }, {identified:0,ambiguous:0,unidentified:0,movies:0});
        report.collections[slug] = { files:files.length,...counts,mode:collectionModes.get(slug)||'unknown',samples:parsed.slice(0,8).map(({file,id:ident})=>({file:path.basename(file.path),status:ident.status,season:ident.season,episode:ident.episode,title:ident.title})) };
    }
    report.elapsedMs=Date.now()-started;
    report.rssEndBytes=process.memoryUsage().rss;
    report.rssPeakBytes=Math.max(report.rssPeakBytes,report.rssEndBytes);
    if (!options.dryRun) database.prepare('UPDATE scanner_runs SET state=?,processed=?,errors=?,updated_at=?,report_json=? WHERE id=?').run(options.control?.cancelled?'cancelled':report.errors.length?'completed_with_errors':'completed',processed,report.errors.length,Date.now(),JSON.stringify(report),id);
    return report;
}

// Backwards-compatible entry point used at startup and by the legacy rescan endpoint.
export async function scanMedia(config: CanalConfig): Promise<ScanReport> { return runScan(config, { mode: 'incremental' }); }

type ManagedScan = { control: { paused: boolean; cancelled: boolean }; progress: ScanProgress; report?: ScanReport; error?: string; task: Promise<void> };
let managed: ManagedScan | null = null;
export function startManagedScan(config: CanalConfig, options: Omit<ScanOptions,'control'|'onProgress'> = {}): boolean {
    if (managed && ['running','paused','cancelling'].includes(managed.progress.state)) return false;
    const control = { paused: false, cancelled: false };
    const state: ManagedScan = { control, progress: { id: randomUUID(), state: 'running', discovered: 0, processed: 0, errors: 0 }, task: Promise.resolve() };
    managed = state;
    state.task = runScan(config, { ...options, control, onProgress(progress) { state.progress = progress; state.progress.state = control.paused ? 'paused' : 'running'; } })
        .then(report => { state.report = report; state.progress.state = control.cancelled ? 'cancelled' : 'completed'; })
        .catch(error => { state.error = String(error); state.progress.state = 'failed'; });
    return true;
}
export function getManagedScan(): Omit<ManagedScan,'task'|'control'> | null {
    if (!managed) return null;
    return { progress: { ...managed.progress }, report: managed.report, error: managed.error };
}
export function controlManagedScan(action: 'pause'|'resume'|'cancel'): boolean {
    if (!managed || !['running','paused'].includes(managed.progress.state)) return false;
    if (action === 'pause') { managed.control.paused = true; managed.progress.state = 'paused'; }
    if (action === 'resume') { managed.control.paused = false; managed.progress.state = 'running'; }
    if (action === 'cancel') { managed.control.cancelled = true; managed.control.paused = false; managed.progress.state = 'cancelling'; }
    return true;
}

/** Lists only immediate child directory names below an explicitly supplied library parent. */
export function discoverSeriesFolders(parentPath: string, config: CanalConfig, additionalExclusions: string[], database: Database.Database = getDb()): Array<{ path: string; name: string; state: 'suggested' }> {
    const authorizedBase = path.resolve(process.env.CANALRETRO_LIBRARY_ROOT || '/nas/midia');
    const parent = path.resolve(parentPath);
    if (!within(authorizedBase,parent)) throw new Error('Discovery parent must remain inside the authorized media root');
    const realParent = fs.realpathSync(parent);
    if (!within(authorizedBase,realParent)) throw new Error('Discovery parent resolves outside the authorized media root');
    const knownPaths = new Set<string>([
        ...Object.values(config.series || {}).map(series => path.resolve(series.pasta)),
        ...(config.filmes?.pasta ? [path.resolve(config.filmes.pasta)] : []),
        ...Object.values(config.bumpers || {}).map(bumper => path.resolve(bumper.pasta)),
        ...(config.chamadas_path ? [path.resolve(config.chamadas_path)] : []),
    ]);
    const candidates: Array<{path:string;name:string;state:'suggested'}> = [];
    const entries = fs.readdirSync(realParent,{withFileTypes:true});
    for (const entry of entries) {
        if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name.startsWith('.') || excludedNames.test(entry.name) || additionalExclusions.some(name => name.toLocaleLowerCase() === entry.name.toLocaleLowerCase())) continue;
        const candidatePath = path.join(realParent,entry.name);
        if (knownPaths.has(path.resolve(candidatePath))) continue;
        candidates.push({path:candidatePath,name:entry.name,state:'suggested'});
        database.prepare(`INSERT INTO scanner_pending (library_key,path,kind,proposed_json,reason,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(path) DO UPDATE SET kind=excluded.kind,proposed_json=excluded.proposed_json,reason=excluded.reason,updated_at=excluded.updated_at`)
            .run('discovery',candidatePath,'new_series',JSON.stringify({name:entry.name,path:candidatePath}),'administrator approval required; directory contents not scanned',Date.now());
    }
    return candidates;
}
