import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import fastify from 'fastify';
import Database from 'better-sqlite3';
import { adminTmdbRoutes } from '../src/routes/admin-tmdb';
import { TmdbService } from '../src/services/tmdb-service';

test('TMDB admin endpoints require authentication and expose only credential presence',async()=>{
    const db=new Database(':memory:');db.exec(`CREATE TABLE tmdb_cache(cache_key TEXT PRIMARY KEY,response_json TEXT,fetched_at INTEGER,expires_at INTEGER);
      CREATE TABLE tmdb_series_links(slug_serie TEXT PRIMARY KEY,tmdb_series_id INTEGER,series_name TEXT,original_name TEXT,language TEXT,default_order_name TEXT,source TEXT,linked_at INTEGER,updated_at INTEGER);`);
    const tmdb=new TmdbService(db,'fixture-key',async()=>new Response(JSON.stringify({results:[]}),{status:200}));
    const plugin={db,series:{show:{slug:'show',nome:'Show',pasta:'/nas/midia/Show',faixas:[]}},tmdb};
    const app=fastify();app.register(adminTmdbRoutes(plugin));
    const authenticated=fastify();authenticated.addHook('onRequest',async request=>{Object.defineProperty(request,'session',{value:{authenticated:true},configurable:true});});authenticated.register(adminTmdbRoutes(plugin));
    try{
        const unauthorized=await app.inject({method:'GET',url:'/api/admin/tmdb/status'});assert.equal(unauthorized.statusCode,401);
        const status=await authenticated.inject({method:'GET',url:'/api/admin/tmdb/status'});assert.equal(status.statusCode,200);assert.deepEqual(status.json(),{credentialConfigured:true});
        const search=await authenticated.inject({method:'POST',url:'/api/admin/tmdb/search',payload:{slug:'show'}});assert.equal(search.statusCode,200);
        const invalid=await authenticated.inject({method:'POST',url:'/api/admin/tmdb/series/show/link',payload:{tmdbId:'x'}});assert.equal(invalid.statusCode,400);
    }finally{await app.close();await authenticated.close();db.close();}
});
