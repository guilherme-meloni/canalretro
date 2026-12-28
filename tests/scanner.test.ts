import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverSeriesFolders, runScan } from '../src/services/scanner';

function setupDb(): Database.Database {
    const db = new Database(':memory:');
    db.exec(`
      CREATE TABLE media(id INTEGER PRIMARY KEY,slug_serie TEXT,temporada INTEGER,episodio INTEGER,titulo TEXT,sinopse TEXT,caminho_arquivo TEXT UNIQUE,duracao_segundos INTEGER,thumb_path TEXT,faixas_permitidas TEXT);
      CREATE TABLE filmes(id INTEGER PRIMARY KEY,titulo TEXT,sinopse TEXT,caminho_arquivo TEXT UNIQUE,thumb_path TEXT,duracao_segundos INTEGER,faixas_permitidas TEXT);
      CREATE TABLE bumpers(id INTEGER PRIMARY KEY,slug TEXT,caminho_arquivo TEXT,duracao_segundos INTEGER,faixas_permitidas TEXT);
      CREATE TABLE chamadas(id INTEGER PRIMARY KEY,slug_atual TEXT,slug_proximo TEXT,caminho_arquivo TEXT,duracao_segundos INTEGER);
      CREATE TABLE scanner_file_state(path TEXT PRIMARY KEY,library_key TEXT,size_bytes INTEGER,mtime_ms REAL,quick_signature TEXT,last_seen_scan TEXT,state TEXT,updated_at INTEGER);
      CREATE TABLE scanner_pending(id INTEGER PRIMARY KEY,library_key TEXT,path TEXT UNIQUE,kind TEXT,proposed_json TEXT,reason TEXT,state TEXT DEFAULT 'pending',updated_at INTEGER);
      CREATE TABLE scanner_runs(id TEXT PRIMARY KEY,mode TEXT,library_key TEXT,state TEXT,discovered INTEGER DEFAULT 0,processed INTEGER DEFAULT 0,errors INTEGER DEFAULT 0,started_at INTEGER,updated_at INTEGER,report_json TEXT DEFAULT '{}');
    `);
    return db;
}

test('incremental scanner safely ignores hidden, excluded and symlink entries and does not probe known files', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'canalretro-scan-'));
    const library = path.join(tmp,'show'); fs.mkdirSync(library);
    const file = path.join(library,'Show S01E01.mkv'); fs.writeFileSync(file,'test bytes');
    fs.mkdirSync(path.join(library,'Backup')); fs.writeFileSync(path.join(library,'Backup','Show S01E02.mkv'),'x');
    fs.writeFileSync(path.join(library,'.hidden.mkv'),'x');
    const external = path.join(tmp,'outside'); fs.mkdirSync(external); fs.writeFileSync(path.join(external,'Show S01E03.mkv'),'x');
    try { fs.symlinkSync(external,path.join(library,'linked')); } catch {}
    const db=setupDb();
    const previousRoot=process.env.CANALRETRO_LIBRARY_ROOT; process.env.CANALRETRO_LIBRARY_ROOT=tmp;
    db.prepare('INSERT INTO media VALUES (1,?,?,?,?,?,?,?,?,?)').run('show',1,1,'Manual title','',file,300,'','[]');
    try {
        const config:any={series:{show:{slug:'show',nome:'Show',pasta:library,faixas:[]}},filmes:{},bumpers:{},chamadas_path:''};
        const dry=await runScan(config,{dryRun:true},db);
        assert.equal(dry.discovered,1); assert.equal(dry.unchanged,1); assert.equal(dry.ffprobeCalls,0);
        assert.equal((db.prepare('SELECT COUNT(*) n FROM scanner_file_state').get() as any).n,0);
        const saved=await runScan(config,{},db);
        assert.equal(saved.discovered,1); assert.equal(saved.ffprobeCalls,0);
        assert.equal((db.prepare('SELECT titulo FROM media WHERE id=1').get() as any).titulo,'Manual title');
        assert.equal((db.prepare('SELECT COUNT(*) n FROM scanner_file_state').get() as any).n,1);
    } finally { db.close(); if(previousRoot===undefined) delete process.env.CANALRETRO_LIBRARY_ROOT; else process.env.CANALRETRO_LIBRARY_ROOT=previousRoot; fs.rmSync(tmp,{recursive:true,force:true}); }
});

test('unavailable library never marks previously known files missing', async () => {
    const db=setupDb(); const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'canalretro-offline-'));
    const previousRoot=process.env.CANALRETRO_LIBRARY_ROOT; process.env.CANALRETRO_LIBRARY_ROOT=tmp;
    db.prepare("INSERT INTO scanner_file_state VALUES ('/offline/one.mkv','show',10,1,'10:1','old','present',1)").run();
    try {
        const config:any={series:{show:{slug:'show',nome:'Show',pasta:path.join(tmp,'unmounted'),faixas:[]}},filmes:{},bumpers:{},chamadas_path:''};
        const report=await runScan(config,{},db);
        assert.equal(report.missing,0);
        assert.equal((db.prepare('SELECT state FROM scanner_file_state').get() as any).state,'present');
    } finally { db.close(); if(previousRoot===undefined) delete process.env.CANALRETRO_LIBRARY_ROOT; else process.env.CANALRETRO_LIBRARY_ROOT=previousRoot; fs.rmSync(tmp,{recursive:true,force:true}); }
});

test('folder discovery creates review suggestions only and skips hidden or excluded names', () => {
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'canalretro-discovery-'));
    fs.mkdirSync(path.join(tmp,'Possible Show')); fs.mkdirSync(path.join(tmp,'Private')); fs.mkdirSync(path.join(tmp,'.hidden'));
    const previous=process.env.CANALRETRO_LIBRARY_ROOT; process.env.CANALRETRO_LIBRARY_ROOT=tmp;
    const db=setupDb();
    try {
        const suggestions=discoverSeriesFolders(tmp,{series:{},filmes:{} as any,bumpers:{},chamadas_path:''} as any,['Private'],db);
        assert.deepEqual(suggestions.map(item=>item.name),['Possible Show']);
        const pending=db.prepare('SELECT kind,reason FROM scanner_pending').get() as any;
        assert.equal(pending.kind,'new_series'); assert.match(pending.reason,/approval required/);
    } finally { db.close(); if(previous===undefined) delete process.env.CANALRETRO_LIBRARY_ROOT; else process.env.CANALRETRO_LIBRARY_ROOT=previous; fs.rmSync(tmp,{recursive:true,force:true}); }
});

test('cancel stops before the next file and does not mark unseen rows as missing', async () => {
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'canalretro-cancel-')); const library=path.join(tmp,'show'); fs.mkdirSync(library);
    const files=['Show S01E01.mkv','Show S01E02.mkv'].map(name=>path.join(library,name)); files.forEach(file=>fs.writeFileSync(file,'known'));
    const db=setupDb(); const control={paused:false,cancelled:false};
    const previousRoot=process.env.CANALRETRO_LIBRARY_ROOT; process.env.CANALRETRO_LIBRARY_ROOT=tmp;
    files.forEach((file,index)=>db.prepare('INSERT INTO media VALUES (?,?,?,?,?,?,?,?,?,?)').run(index+1,'show',1,index+1,'Manual','',file,300,'','[]'));
    try {
        const report=await runScan({series:{show:{slug:'show',nome:'Show',pasta:library,faixas:[]}},filmes:{} as any,bumpers:{},chamadas_path:''} as any,
            {control,onProgress(progress){if(progress.processed===1) control.cancelled=true;}},db);
        assert.equal(report.discovered,2); assert.equal(report.missing,0);
        assert.equal((db.prepare('SELECT COUNT(*) n FROM scanner_file_state').get() as any).n,1);
    } finally { db.close(); if(previousRoot===undefined) delete process.env.CANALRETRO_LIBRARY_ROOT; else process.env.CANALRETRO_LIBRARY_ROOT=previousRoot; fs.rmSync(tmp,{recursive:true,force:true}); }
});

test('detects a same-signature move without probing and preserves manual metadata', async () => {
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'canalretro-move-')); const library=path.join(tmp,'show'); fs.mkdirSync(library);
    const oldPath=path.join(tmp,'removed','Show S01E01.mkv'); fs.mkdirSync(path.dirname(oldPath)); fs.writeFileSync(oldPath,'same bytes');
    const st=fs.statSync(oldPath); const newPath=path.join(library,'Show S01E01.mkv'); fs.copyFileSync(oldPath,newPath); fs.utimesSync(newPath,st.atime,st.mtime); fs.unlinkSync(oldPath);
    const db=setupDb();
    const previousRoot=process.env.CANALRETRO_LIBRARY_ROOT; process.env.CANALRETRO_LIBRARY_ROOT=tmp;
    db.prepare('INSERT INTO media VALUES (1,?,?,?,?,?,?,?,?,?)').run('show',1,1,'Manually corrected title','',oldPath,300,'','[]');
    db.prepare('INSERT INTO scanner_file_state VALUES (?,?,?,?,?,?,?,?)').run(oldPath,'show',st.size,st.mtimeMs,`${st.size}:${Math.floor(st.mtimeMs/1000)}`,'prior','present',1);
    try {
        const report=await runScan({series:{show:{slug:'show',nome:'Show',pasta:library,faixas:[]}},filmes:{} as any,bumpers:{},chamadas_path:''} as any,{},db);
        assert.equal(report.moved,1); assert.equal(report.ffprobeCalls,0);
        const row=db.prepare('SELECT caminho_arquivo,titulo FROM media WHERE id=1').get() as any;
        assert.equal(row.caminho_arquivo,newPath); assert.equal(row.titulo,'Manually corrected title');
    } finally { db.close(); if(previousRoot===undefined) delete process.env.CANALRETRO_LIBRARY_ROOT; else process.env.CANALRETRO_LIBRARY_ROOT=previousRoot; fs.rmSync(tmp,{recursive:true,force:true}); }
});

test('scan report partitions series, film, bumper and call files without unexplained rows', async () => {
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'canalretro-counts-'));
    const series=path.join(tmp,'show'), movies=path.join(tmp,'movies'), bumpers=path.join(tmp,'bumpers'), calls=path.join(tmp,'calls');
    for (const dir of [series,movies,bumpers,calls]) fs.mkdirSync(dir);
    fs.writeFileSync(path.join(series,'Show S01E01.mkv'),'x'); fs.writeFileSync(path.join(movies,'Film.mkv'),'x');
    fs.writeFileSync(path.join(bumpers,'CN.mp4'),'x'); fs.writeFileSync(path.join(calls,'Next.mp4'),'x');
    const db=setupDb(); const previousRoot=process.env.CANALRETRO_LIBRARY_ROOT; process.env.CANALRETRO_LIBRARY_ROOT=tmp;
    try {
        const report=await runScan({series:{show:{slug:'show',nome:'Show',pasta:series,faixas:[]}},filmes:{pasta:movies,faixas:[]},bumpers:{generic:{pasta:bumpers,faixas:[]}},chamadas_path:calls} as any,{dryRun:true},db);
        assert.equal(report.discovered,4); assert.equal(report.seriesFiles,1); assert.equal(report.otherMedia,2);
        assert.equal(report.identified+report.ambiguous+report.unidentified+report.movies+report.otherMedia,report.discovered);
    } finally { db.close(); if(previousRoot===undefined) delete process.env.CANALRETRO_LIBRARY_ROOT; else process.env.CANALRETRO_LIBRARY_ROOT=previousRoot; fs.rmSync(tmp,{recursive:true,force:true}); }
});
