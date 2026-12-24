import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import Database from 'better-sqlite3';
import {Enrichment,searchTitle,compare} from '../src/services/enrichment';
import {permitted,publicEndpoint} from '../src/services/source-http';
import {TmdbService} from '../src/services/tmdb-service';
const episode={target:{type:'episode',id:'1'},seriesSlug:'demo',series:{name:'O Incrível Mundo de Gumball',original_name:'The Amazing World of Gumball'},item:{titulo:'Gumball 19 O Robô - Ripado por Nilmax.mkv',temporada:1,episodio:19,duracao_segundos:687},research:{external:true,deep:true}};
test('episode without TMDB: TVmaze, Wikidata, Wikipedia, failure isolation and shared cache',async()=>{
 const db=new Database(':memory:');
 let calls=0;
 const service=new Enrichment(db,async url=>{
  calls++;
  if(url.includes('tvmaze.com/search'))return [{show:{id:12,name:episode.series.original_name}}];
  if(url.includes('tvmaze.com/shows'))return [{id:19,name:'O Robô',number:21,season:1,runtime:11,summary:'<b>Resumo</b>'}];
  if(url.includes('wbsearchentities'))return {search:[{id:'Q1'}]};
  if(url.includes('wbgetentities'))return {entities:{Q1:{labels:{pt:{value:'O Robô'}}}}};
  if(url.includes('pt.wikipedia'))return {query:{pages:[{pageid:17,title:'O Robô',extract:'Episódio'}]}};
  throw Error('secret');
 },new TmdbService(db,null));
 const first=await service.run(episode);
 assert.equal(first.title,'O Robô');
 assert.equal(first.candidates.length,3);
 assert.ok(first.candidates.some(x=>x.differences.includes('Número diferente')));
 assert.ok(first.checks.some(x=>x.status==='Indisponível'));
 const n=calls;await service.run(episode);assert.equal(calls,n+1);
 assert.equal(searchTitle('Meu Marido Me Trata Como Se Eu Fosse Uma Geladeira'),'Meu Marido Me Trata Como Se Eu Fosse Uma Geladeira');
 assert.ok(compare({title:'O Robô',url:'',id:'',minutes:22},episode,['O Robô']).differences.length);
 service.store.close();db.close();
});
test('HTTPS sources reject private destinations and credentials',()=>{
 for(const url of ['http://a.com','https://a:b@a.com','https://127.0.0.1','https://localhost','https://x.local'])assert.throws(()=>publicEndpoint(url));
 for(const ip of ['10.0.0.1','127.0.0.1','169.254.169.254','::ffff:192.168.1.1'])assert.equal(permitted(ip),false);
});
test('authorized series wiki and official API report conflicts, manual choice and negative cache',async()=>{
 const db=new Database(':memory:');
 const service=new Enrichment(db,async url=>url.includes('api.php')?{query:{search:[{pageid:7,title:'O Robô',snippet:'Um <i>amigo</i>'}]}}:{results:[{id:'1',title:'O Robô',number:url.includes('first')?7:8}]},new TmdbService(db,null));
 for(const s of service.list())service.configure('',{key:s.key,enabled:false,priority:1});
 for(const endpoint of ['wiki/api.php','first','second']){
   service.configure('demo',{name:endpoint,endpoint:'https://example.org/'+endpoint,authorized:true,format:endpoint.includes('wiki')?'mediawiki':'json',license:'CC0',enabled:true,priority:5});
 }
 const r=await service.run({...episode,research:{external:true,fans:true,deep:true}});
 assert.equal(r.candidates.length,3);
 assert.ok(r.conflicts.includes('number'));
 assert.ok(r.facts.some(f=>f.value==='Um amigo'));
 assert.throws(()=>service.select('episode:1','https://private'));
 service.select('episode:1',r.candidates[0].url);
 const again=await service.run({...episode,research:{external:true,fans:true,deep:true}});
 assert.equal(again.identity,'Escolha manual');
 assert.equal(again.requests,0);
 service.store.close();db.close();
});
import {imdbReferences} from '../src/services/source-adapters';
test('IMDb links only from verified identifier syntax',()=>{
 const row={id:'1',title:'Demo',url:'https://www.wikidata.org/wiki/Q1'};
 assert.deepEqual(imdbReferences([{...row,imdb:'tt1234567'},{...row,imdb:'tt1234567/redirect'}]),[{id:'tt1234567',via:row.url,url:'https://www.imdb.com/title/tt1234567/'}]);
});
test('negative cache expires, manual refresh bypasses it and aliases remain ambiguous',async()=>{
 const db=new Database(':memory:');let n=0;
 const service=new Enrichment(db,async()=>{
  n++;
  return {query:{pages:n<3?[]:[{pageid:1,title:'O Robô',extract:'O Incrível Mundo de Gumball'},{pageid:2,title:'O Robô',extract:'Outro programa'}]}};
 },new TmdbService(db,null));
 for(const s of service.list())if(s.key!=='pt')service.configure('',{key:s.key,enabled:false,priority:1});
 const context={...episode,research:{external:true,deep:false}};
 await service.run(context);await service.run(context);
 assert.equal(n,1);
 service.store.prepare('UPDATE cache SET expires=0').run();
 await service.run(context);assert.equal(n,2);
 const result=await service.run(context,undefined,true);
 assert.equal(result.identity,'Identidade ambígua');assert.deepEqual(result.facts,[]);
 service.store.close();db.close();
});
test('Brazilian title with no synopsis retrieves catalog evidence without metadata writes',async()=>{
 const db=new Database(':memory:');
 const title='Meu Marido Me Trata Como Se Eu Fosse Uma Geladeira';
 const service=new Enrichment(db,async url=>url.includes('search/shows')?[{show:{id:2,name:'A Grande Família'}}]:[{id:5,name:title,season:1,number:2,summary:'Uma família enfrenta um problema.'}],new TmdbService(db,null));
 const input={...episode,series:{name:'A Grande Família'},item:{titulo:title,temporada:1,episodio:1}};
 const r=await service.run(input,undefined,false,'tvmaze');
 assert.ok(r.facts.find(x=>x.key==='summary'));
 assert.ok(r.conflicts.includes('number'));
 assert.equal(input.item.episodio,1);
 service.store.close();db.close();
});
