import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import Fastify from 'fastify';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyMigrations } from '../src/db/migrations';
import { adminStudioRoutes } from '../src/routes/admin-studio';
import { adminCategorizationRoutes } from '../src/routes/admin-categorization';

async function fixture(authenticated=true){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'canalretro-studio-')),dbPath=path.join(dir,'test.db'),db=new Database(dbPath);
    const bumperRoot=path.join(dir,'authorized-bumpers','manha');fs.mkdirSync(bumperRoot,{recursive:true});fs.writeFileSync(path.join(bumperRoot,'A very long Portuguese bumper filename that exceeds the default path parameter length.mp4'),Buffer.from('synthetic-video-sample'));
    db.exec(`CREATE TABLE media(id INTEGER PRIMARY KEY,slug_serie TEXT NOT NULL,temporada INTEGER,episodio INTEGER,titulo TEXT NOT NULL,sinopse TEXT,caminho_arquivo TEXT NOT NULL,duracao_segundos REAL,thumb_path TEXT,faixas_permitidas TEXT,ultima_exibicao INTEGER DEFAULT 0,total_exibicoes INTEGER DEFAULT 0);
      CREATE TABLE filmes(id INTEGER PRIMARY KEY,titulo TEXT,sinopse TEXT,caminho_arquivo TEXT UNIQUE,thumb_path TEXT,duracao_segundos INTEGER,faixas_permitidas TEXT);
      CREATE TABLE bumpers(id INTEGER PRIMARY KEY,slug TEXT,caminho_arquivo TEXT,duracao_segundos INTEGER,faixas_permitidas TEXT);
      CREATE TABLE chamadas(id INTEGER PRIMARY KEY,slug_atual TEXT,slug_proximo TEXT,caminho_arquivo TEXT,duracao_segundos INTEGER);
      CREATE TABLE schedule(id INTEGER PRIMARY KEY,canal TEXT NOT NULL,start_time INTEGER NOT NULL,end_time INTEGER NOT NULL,status TEXT NOT NULL);
      INSERT INTO media(id,slug_serie,temporada,episodio,titulo,sinopse,caminho_arquivo,duracao_segundos) VALUES(1,'show',1,1,'Old title','old summary','/media/Show S01E01.mkv',1320),(2,'show',1,2,'Second','', '/media/Show S01E02.mkv',1320);`);
    await applyMigrations(db,dbPath);
    const config:any={faixas:{noite:{inicio:'18:00',fim:'00:00'}},series:{show:{slug:'show',nome:'Show',pasta:'/nas/midia/show',faixas:[]}},filmes:{pasta:'/nas/midia/filmes',faixas:[]},bumpers:{manha:{pasta:bumperRoot,faixas:[]}},chamadas_path:'/nas/midia/chamadas',admin_password_hash:'private-hash',unknown_option:{preserved:true}};
    const app=Fastify();app.decorateRequest('session',null);app.addHook('onRequest',async request=>{(request as any).session={authenticated};});app.register(adminStudioRoutes({db,getConfig:()=>config,saveConfig:next=>Object.assign(config,next)}));app.register(adminCategorizationRoutes({db,series:config.series}));await app.ready();
    return{app,db,config,close:async()=>{await app.close();db.close();fs.rmSync(dir,{recursive:true,force:true});}};
}

test('Studio API requires a session and never returns the administrator password hash',async()=>{
    const f=await fixture(false);try{assert.equal((await f.app.inject({url:'/api/admin/config'})).statusCode,401);}finally{await f.close();}
    const auth=await fixture();try{const response=await auth.app.inject({url:'/api/admin/config'});assert.equal(response.statusCode,200);assert.equal('admin_password_hash' in response.json(),false);assert.deepEqual(response.json().unknown_option,{preserved:true});}finally{await auth.close();}
});

test('library category filters paginate matching series on the server',async()=>{
    const f=await fixture();try{
        const categoryId=(f.db.prepare("SELECT id FROM metadata_categories WHERE name='Comédia'").get() as any).id;
        f.db.prepare("INSERT INTO metadata_assignments(target_type,target_id,category_id,source,created_at,updated_at) VALUES('series','show',?,'manual',1,1)").run(categoryId);
        const filtered=await f.app.inject({url:`/api/admin/library/series?limit=1&mode=any&dimension=genre&categoryIds=${categoryId}`});
        assert.equal(filtered.statusCode,200);assert.equal(filtered.json().total,1);assert.equal(filtered.json().series[0].slug,'show');
        const unclassified=await f.app.inject({url:'/api/admin/library/series?mode=unclassified&dimension=genre'});
        assert.equal(unclassified.statusCode,200);assert.equal(unclassified.json().total,0);
        assert.equal((await f.app.inject({url:'/api/admin/library/series?mode=invalid'})).statusCode,400);
    }finally{await f.close();}
});

test('library pagination and search use real rows; manual edit creates a lock without renaming the file',async()=>{
    const f=await fixture();try{
        const series=await f.app.inject({url:'/api/admin/library/series?limit=1'});assert.equal(series.json().series[0].total,2);
        const episodes=await f.app.inject({url:'/api/admin/library/episodes?slug=show&limit=1&offset=1'});assert.equal(episodes.json().total,2);assert.equal(episodes.json().seasons[0],1);assert.equal(episodes.json().episodes[0].id,2);
        const changed=await f.app.inject({method:'PATCH',url:'/api/admin/library/episodes/1',payload:{title:'Manual title'}});assert.equal(changed.statusCode,200);assert.equal(changed.json().episode.caminho_arquivo,'/media/Show S01E01.mkv');assert.equal((f.db.prepare("SELECT reason FROM episode_metadata_locks WHERE media_id=1 AND field_name='title'").get() as any).reason,'manual metadata correction');
        assert.equal((await f.app.inject({method:'PATCH',url:'/api/admin/library/episodes/1',payload:{title:'Different'}})).statusCode,409);
    }finally{await f.close();}
});

test('settings reject the protected hash and preserve unknown fields on partial updates',async()=>{
    const f=await fixture();try{
        assert.equal((await f.app.inject({method:'PATCH',url:'/api/admin/config',payload:{admin_password_hash:'leak'}})).statusCode,400);
        const result=await f.app.inject({method:'PATCH',url:'/api/admin/config',payload:{faixas:{noite:{inicio:'19:00',fim:'01:00'}}}});assert.equal(result.statusCode,200);assert.deepEqual(f.config.unknown_option,{preserved:true});assert.equal(result.json().config.faixas.noite.inicio,'19:00');
    }finally{await f.close();}
});

test('remote bumper library stays inside configured roots and serves byte ranges',async()=>{
    const f=await fixture();try{
        const folders=await f.app.inject({url:'/api/admin/bumpers/folders'});assert.equal(folders.statusCode,200);assert.equal(folders.json().folders[0].name,'Manhã');
        const listing=await f.app.inject({url:'/api/admin/bumpers/files?folder=manha'});assert.equal(listing.statusCode,200);assert.equal(listing.json().files.length,1);const file=listing.json().files[0];assert.match(file.name,/long Portuguese bumper filename/);assert.equal(file.previewable,true);assert.ok(file.url.length<100);
        const ranged=await f.app.inject({url:file.url,headers:{range:'bytes=0-7'}});assert.equal(ranged.statusCode,206);assert.equal(ranged.headers['content-range'],'bytes 0-7/22');assert.equal(ranged.rawPayload.length,8);
        assert.equal((await f.app.inject({url:'/api/admin/bumpers/files?folder=manha&relative=../'})).statusCode,400);
        assert.equal((await f.app.inject({url:'/api/admin/bumpers/files?folder=../../etc'})).statusCode,400);
    }finally{await f.close();}
});
