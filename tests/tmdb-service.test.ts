import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyMigrations } from '../src/db/migrations';
import { EpisodeMatcher, normalizeTitle, TmdbService } from '../src/services/tmdb-service';
import { EpisodeReviewService } from '../src/services/episode-review';
import Fastify from 'fastify';
import { adminTmdbRoutes } from '../src/routes/admin-tmdb';

async function fixtureDb(){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'canalretro-tmdb-'));const dbPath=path.join(dir,'test.db');const db=new Database(dbPath);
    db.exec(`CREATE TABLE media(id INTEGER PRIMARY KEY,slug_serie TEXT NOT NULL,temporada INTEGER,episodio INTEGER,titulo TEXT NOT NULL,sinopse TEXT,caminho_arquivo TEXT NOT NULL,duracao_segundos REAL,thumb_path TEXT,faixas_permitidas TEXT,ultima_exibicao INTEGER DEFAULT 0,total_exibicoes INTEGER DEFAULT 0);
      CREATE TABLE filmes(id INTEGER PRIMARY KEY,titulo TEXT,sinopse TEXT,caminho_arquivo TEXT UNIQUE,thumb_path TEXT,duracao_segundos INTEGER,faixas_permitidas TEXT);
      CREATE TABLE bumpers(id INTEGER PRIMARY KEY,slug TEXT,caminho_arquivo TEXT,duracao_segundos INTEGER,faixas_permitidas TEXT);
      CREATE TABLE chamadas(id INTEGER PRIMARY KEY,slug_atual TEXT,slug_proximo TEXT,caminho_arquivo TEXT,duracao_segundos INTEGER);
      CREATE TABLE schedule(id INTEGER PRIMARY KEY,canal TEXT NOT NULL,start_time INTEGER NOT NULL,end_time INTEGER NOT NULL,status TEXT NOT NULL);`);
    await applyMigrations(db,dbPath);
    return{db,close(){db.close();fs.rmSync(dir,{recursive:true,force:true});}};
}
const response=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});

test('TMDB searches both localized/original queries, persists HTTP cache, and reads cache offline',async()=>{
    const fixture=await fixtureDb();let calls=0;
    const fetcher=async(input:string|URL)=>{calls++;const url=new URL(String(input));if(url.pathname==='/3/search/tv')return response({results:[{id:615,name:'Futurama',original_name:'Futurama',first_air_date:'1999-03-28',overview:'Resumo',poster_path:'/p.jpg'}]});throw new Error('unexpected endpoint');};
    try{
        const online=new TmdbService(fixture.db,'fixture-key',fetcher);const found=await online.searchSeries(['Futurama','Futurama (original)']);
        assert.equal(found.length,1);assert.equal(found[0]?.id,615);assert.equal(calls,2);
        const offline=new TmdbService(fixture.db,null,async()=>{throw new Error('network must not be used');});
        assert.equal((await offline.searchSeries(['Futurama','Futurama (original)'])).length,1);
        assert.equal((fixture.db.prepare('SELECT COUNT(*) n FROM tmdb_cache').get() as any).n,2);
    }finally{fixture.close();}
});

test('TMDB validates and caches Brazilian season episode fields and series linkage',async()=>{
    const fixture=await fixtureDb();
    const fetcher=async(input:string|URL)=>{const url=new URL(String(input));if(url.pathname==='/3/tv/615')return response({id:615,name:'Futurama',original_name:'Futurama',first_air_date:'1999-03-28',overview:'',seasons:[{season_number:0},{season_number:3}]});if(url.pathname==='/3/tv/615/season/3')return response({episodes:[{id:3001,season_number:3,episode_number:1,name:url.searchParams.get('language')==='en-US'?'Space Pilot 3000':'Piloto Espacial',overview:'Sinopse pt-BR',air_date:'2001-01-01',still_path:'/still.jpg',runtime:22,episode_type:'standard'}]});throw new Error('unexpected endpoint');};
    try{
        const service=new TmdbService(fixture.db,'fixture-key',fetcher);await service.linkSeries('futurama',615);
        const episodes=await service.getSeason(615,3);assert.equal(episodes[0]?.name,'Piloto Espacial');
        assert.equal(episodes[0]?.originalName,'Space Pilot 3000');
        assert.equal((fixture.db.prepare('SELECT season_number,episode_number,overview,still_path FROM tmdb_episode_catalog WHERE id=3001').get() as any).season_number,3);
        assert.equal((fixture.db.prepare("SELECT tmdb_series_id FROM tmdb_series_links WHERE slug_serie='futurama'").get() as any).tmdb_series_id,615);
    }finally{fixture.close();}
});

test('episode matching treats conflicting titles and grouped episodes as review items, not automatic matches',async()=>{
    const fixture=await fixtureDb();const db=fixture.db;
    try{
        db.prepare("INSERT INTO tmdb_series_links(slug_serie,tmdb_series_id,series_name,default_order_name,linked_at,updated_at) VALUES('futurama',615,'Futurama','season',1,1)").run();
        const cat=db.prepare("INSERT INTO tmdb_episode_catalog(id,tmdb_series_id,season_number,episode_number,name,overview,runtime,language,updated_at) VALUES(?,?,?,?,?,?,?,?,?)");
        cat.run(1001,615,1,1,'Título Correto','Sinopse correta',22,'pt-BR',1);cat.run(1002,615,1,2,'Segundo Título','Resumo',22,'pt-BR',1);cat.run(3001,615,3,1,'O Piloto Espacial','',22,'pt-BR',1);
        const add=db.prepare('INSERT INTO media(id,slug_serie,temporada,episodio,titulo,sinopse,caminho_arquivo,duracao_segundos,thumb_path,faixas_permitidas) VALUES(?,?,?,?,?,?,?,?,?,?)');
        add.run(1,'futurama',1,1,'Nome legado','', '/media/Futurama S01E01 - Titulo Correto.mkv',1320,'','[]');
        add.run(2,'futurama',1,2,'Nome legado','', '/media/Futurama S01E02 - Nome Conflitante.mkv',1320,'','[]');
        add.run(3,'futurama',1,1,'Fry no Ano 3000','', '/media/Futurama.E01S03.DVDRip.by.dark.avi',1356,'','[]');
        add.run(4,'futurama',10,13,'Venha Comigo - Final','', '/media/13E14E15E16 - Venha Comigo.mkv',2688,'','[]');
        add.run(5,'futurama',null,null,'Unknown','', '/media/Unknown title.mkv',1320,'','[]');
        add.run(6,'futurama',1,1,'Episódio 1','', '/media/001 Pica Pau - Biruta.avi',414,'','[]');
        const matcher=new EpisodeMatcher(db);const proposals=matcher.preview('futurama');
        assert.equal(proposals.find(p=>p.mediaId===1)?.status,'ambiguous');
        assert.equal(proposals.find(p=>p.mediaId===2)?.status,'ambiguous');
        const reversed=proposals.find(p=>p.mediaId===3)!;assert.equal(reversed.status,'ambiguous');assert.equal(reversed.catalogEpisodeId,3001);assert.ok(reversed.evidence.some(item=>item.includes('E##S##')));
        assert.equal(proposals.find(p=>p.mediaId===4)?.status,'ambiguous');
        assert.equal(proposals.find(p=>p.mediaId===5)?.status,'no_match');
        assert.equal(proposals.find(p=>p.mediaId===6)?.status,'ambiguous');
        assert.equal(proposals.find(p=>p.mediaId===6)?.catalogEpisodeId,null);
        assert.equal(proposals.length,6);
    }finally{fixture.close();}
});

test('approval is explicit, manual locks are honored, changes are undoable, and files can map to multiple catalog episodes',async()=>{
    const fixture=await fixtureDb();const db=fixture.db;
    try{
        db.prepare("INSERT INTO tmdb_series_links(slug_serie,tmdb_series_id,series_name,default_order_name,linked_at,updated_at) VALUES('show',100,'Show','season',1,1)").run();
        db.prepare("INSERT INTO tmdb_series_links(slug_serie,tmdb_series_id,series_name,default_order_name,linked_at,updated_at) VALUES('other',200,'Other','season',1,1)").run();
        db.prepare("INSERT INTO tmdb_episode_catalog(id,tmdb_series_id,season_number,episode_number,name,overview,runtime,language,updated_at) VALUES(1001,100,1,1,'Correct title','Correct overview',22,'pt-BR',1),(1002,100,1,2,'Second title','',11,'pt-BR',1)").run();
        db.prepare("INSERT INTO tmdb_episode_catalog(id,tmdb_series_id,season_number,episode_number,name,updated_at) VALUES(2001,200,1,1,'Other title',1)").run();
        db.prepare("INSERT INTO media(id,slug_serie,temporada,episodio,titulo,sinopse,caminho_arquivo,duracao_segundos,thumb_path,faixas_permitidas) VALUES(1,'show',1,1,'Old title','old overview','/media/Show S01E01 - Correct title.mkv',1320,'old.jpg','[]'),(2,'show',1,2,'Double story','', '/media/double.mkv',1320,'','[]')").run();
        const review=new EpisodeReviewService(db);const candidates=review.preview('show');const first=candidates.find(item=>item.mediaId===1)!;
        assert.equal((db.prepare('SELECT titulo FROM media WHERE id=1').get() as any).titulo,'Old title');
        review.approve(first.id,['title','overview']);assert.equal((db.prepare('SELECT titulo FROM media WHERE id=1').get() as any).titulo,'Correct title');
        review.undo(first.id);assert.equal((db.prepare('SELECT titulo FROM media WHERE id=1').get() as any).titulo,'Old title');
        const refreshed=review.preview('show').find(item=>item.mediaId===1)!;review.lockField(1,'title');assert.throws(()=>review.approve(refreshed.id,['title']),/locked/);
        review.unlockField(1,'title');review.approve(refreshed.id,['title']);
        const ids=review.manualAssociate(2,[1001,1002],['A','B']);assert.equal(ids.length,2);
        assert.throws(()=>review.manualAssociate(2,[2001]),/different series/);
        assert.equal((db.prepare('SELECT COUNT(*) n FROM media WHERE id=2').get() as any).n,1);
        assert.equal((db.prepare("SELECT COUNT(*) n FROM episode_match_candidates WHERE media_id=2 AND status='manual'").get() as any).n,2);
        assert.equal(normalizeTitle('Ação: O Piloto!'),'acao o piloto');
    }finally{fixture.close();}
});

test('manual metadata corrections lock only changed fields and undo restores prior lock state',async()=>{
    const fixture=await fixtureDb();const db=fixture.db;
    try{
        db.prepare("INSERT INTO media(id,slug_serie,temporada,episodio,titulo,sinopse,caminho_arquivo) VALUES(1,'show',1,1,'Old title','Old overview','/media/Show S01E01.mkv')").run();
        const review=new EpisodeReviewService(db);review.lockField(1,'overview','existing lock');
        const candidate=review.correctMetadata(1,{title:'Manual title'});
        assert.equal((db.prepare("SELECT reason FROM episode_metadata_locks WHERE media_id=1 AND field_name='title'").get() as any).reason,'manual metadata correction');
        assert.equal((db.prepare("SELECT reason FROM episode_metadata_locks WHERE media_id=1 AND field_name='overview'").get() as any).reason,'existing lock');
        review.undo(candidate);
        assert.equal((db.prepare('SELECT titulo FROM media WHERE id=1').get() as any).titulo,'Old title');
        assert.equal(db.prepare("SELECT 1 FROM episode_metadata_locks WHERE media_id=1 AND field_name='title'").get(),undefined);
        assert.equal((db.prepare("SELECT reason FROM episode_metadata_locks WHERE media_id=1 AND field_name='overview'").get() as any).reason,'existing lock');
    }finally{fixture.close();}
});

test('custom order, mass offsets and season edits can be undone without removing history',async()=>{
    const fixture=await fixtureDb();const db=fixture.db;
    try{
        db.prepare("INSERT INTO tmdb_series_links(slug_serie,tmdb_series_id,series_name,default_order_name,linked_at,updated_at) VALUES('show',100,'Show','season',1,1)").run();
        db.prepare("INSERT INTO tmdb_episode_catalog(id,tmdb_series_id,season_number,episode_number,name,updated_at) VALUES(1001,100,1,1,'First',1),(1002,100,1,2,'Second',1)").run();
        db.prepare("INSERT INTO media(id,slug_serie,temporada,episodio,titulo,caminho_arquivo) VALUES(1,'show',1,0,'Local zero','/media/000.mkv'),(2,'show',1,1,'Local one','/media/001.mkv')").run();
        const review=new EpisodeReviewService(db);review.setOrder('show','absolute',[1002,1001]);
        assert.equal((db.prepare("SELECT default_order_name FROM tmdb_series_links WHERE slug_serie='show'").get() as any).default_order_name,'absolute');
        assert.equal((db.prepare('SELECT catalog_episode_id FROM tmdb_episode_order WHERE slug_serie=? AND order_name=? AND order_index=0').get('show','absolute') as any).catalog_episode_id,1002);
        const mapped=review.preview('show').find(item=>item.mediaId===1);assert.equal(mapped?.catalogEpisodeId,1002);
        const changed=review.shift('show',1,1);assert.equal(changed,2);assert.equal((db.prepare('SELECT episodio FROM media WHERE id=1').get() as any).episodio,1);
        const history=db.prepare("SELECT id FROM episode_metadata_history WHERE operation='shift' ORDER BY id DESC").all() as any[];for(const row of history)review.undoHistory(row.id);
        assert.equal((db.prepare('SELECT episodio FROM media WHERE id=1').get() as any).episodio,0);
        assert.equal((db.prepare('SELECT COUNT(*) n FROM episode_metadata_history WHERE undone_at IS NOT NULL').get() as any).n,2);
    }finally{fixture.close();}
});

test('TMDB match listing reports totals and manual mapping/value locks for UI eligibility',async()=>{
    const fixture=await fixtureDb(),db=fixture.db;
    db.prepare("INSERT INTO tmdb_series_links(slug_serie,tmdb_series_id,series_name,default_order_name,linked_at,updated_at) VALUES('show',100,'Show','season',1,1)").run();
    db.prepare("INSERT INTO tmdb_episode_catalog(id,tmdb_series_id,season_number,episode_number,name,updated_at) VALUES(1001,100,1,1,'Catalog title',1)").run();
    db.prepare("INSERT INTO media(id,slug_serie,temporada,episodio,titulo,caminho_arquivo) VALUES(1,'show',1,1,'Local title','/media/Show S01E01.mkv'),(2,'show',1,2,'Unknown','/media/Show S01E02.mkv')").run();
    const review=new EpisodeReviewService(db),candidates=review.preview('show');review.lockField(1,'mapping');review.lockField(2,'title');
    const tmdb=new TmdbService(db,null,async()=>{throw new Error('offline');}),app=Fastify();app.decorateRequest('session',null);app.addHook('onRequest',async request=>{(request as any).session={authenticated:true};});app.register(adminTmdbRoutes({db,series:{show:{slug:'show',nome:'Show',pasta:'/tmp/show',faixas:[]}},tmdb}));
    try{const response=await app.inject({url:'/api/admin/tmdb/matches?slug=show&limit=1&offset=0'});assert.equal(response.statusCode,200);assert.equal(response.json().total,candidates.length);assert.equal(response.json().matches.length,1);const all=await app.inject({url:'/api/admin/tmdb/matches?slug=show&limit=40'}),rows=all.json().matches;assert.equal(rows.find((row:any)=>row.media_id===1).mapping_locked,1);assert.equal(rows.find((row:any)=>row.media_id===2).value_locked,1);}finally{await app.close();fixture.close();}
});

test('6C — sinopses locais exigem vínculo, prévia estável e campo vazio e desprotegido',async()=>{
 const f=await fixtureDb(),{db}=f;
 try{
  const service=new EpisodeReviewService(db);
  db.exec(`INSERT INTO tmdb_series_links(slug_serie,tmdb_series_id,series_name,default_order_name,linked_at,updated_at) VALUES('show',100,'Show','season',1,1);
    INSERT INTO tmdb_episode_catalog(id,tmdb_series_id,season_number,episode_number,name,overview,runtime,language,updated_at) VALUES(20,100,1,1,'Título','Resumo salvo',30,'pt-BR',1);
    INSERT INTO media(id,slug_serie,temporada,episodio,titulo,sinopse,caminho_arquivo,duracao_segundos,faixas_permitidas) VALUES(1,'show',1,1,'Local',NULL,'a',2000,'[]')`);
  const preview=()=>service.storedOverviews('show',1);
  assert.equal(preview().rows.length,0);
  const [id]=service.manualAssociate(1,[20]);
  const p=preview();
  assert.equal(p.rows.length,1);
  db.exec("INSERT INTO episode_metadata_locks(media_id,field_name,reason,locked_at) VALUES(1,'overview','manual',1)");
  assert.throws(()=>service.storedOverviews('show',1,p.token));
  db.exec("DELETE FROM episode_metadata_locks");
  service.storedOverviews('show',1,p.token);
  assert.equal(preview().rows.length,0);
  assert.deepEqual(db.prepare('SELECT titulo,sinopse,faixas_permitidas FROM media').get(),{titulo:'Local',sinopse:'Resumo salvo',faixas_permitidas:'[]'});
  service.undo(id);
  assert.equal(preview().rows.length,1);
  db.exec("UPDATE media SET sinopse='Manual'");
  assert.equal(preview().rows.length,0);
 }finally{f.close();}
});
