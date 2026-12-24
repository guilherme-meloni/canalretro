import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { applyMigrations } from '../src/db/migrations';
import { AIProvider, AIAssistantService } from '../src/services/ai-assistant';
import { AIAnalysisService } from '../src/services/ai-analysis';
import { adminAIRoutes } from '../src/routes/admin-ai';

class Fake implements AIProvider {
  calls=0; input=''; next:any;
  async generate(input:string){this.calls++;this.input=input;return{text:JSON.stringify(this.next),inputTokens:20,outputTokens:40};}
}
class DelayedFake implements AIProvider {
  calls=0; constructor(private category:number,private delay=40){}
  async generate(input:string){this.calls++;await new Promise(resolve=>setTimeout(resolve,this.delay));const context=JSON.parse(input.slice(input.lastIndexOf('DADOS=')+6));const targetId=String(context.target_id),title=context.item?.sinopse||'Uma aventura no parque.';return{text:JSON.stringify({analyses:[{target_type:'episode',target_id:targetId,status:'classified',confidence:'moderate',suggestions:[{category_id:this.category,confidence:'moderate',reason:'A sinopse descreve aventura.',evidence:[{source:'local_metadata',excerpt:title}]}],intensities:[],characters:[],new_categories:[],new_characters:[],inconsistencies:[],missing_information:[]}]}),inputTokens:22,outputTokens:35};}
}
async function fixture(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'canalretro-ai-analysis-')),file=path.join(dir,'test.sqlite'),db=new Database(file);db.exec(`CREATE TABLE media(id INTEGER PRIMARY KEY,slug_serie TEXT NOT NULL,titulo TEXT NOT NULL,temporada INTEGER,episodio INTEGER,sinopse TEXT,duracao_segundos INTEGER,caminho_arquivo TEXT);CREATE TABLE filmes(id INTEGER PRIMARY KEY,slug_serie TEXT,titulo TEXT);CREATE TABLE bumpers(id INTEGER PRIMARY KEY,slug TEXT NOT NULL,caminho_arquivo TEXT NOT NULL);CREATE TABLE chamadas(id INTEGER PRIMARY KEY,slug_atual TEXT,slug_proximo TEXT,caminho_arquivo TEXT NOT NULL);CREATE TABLE schedule(id INTEGER PRIMARY KEY,canal TEXT NOT NULL,start_time INTEGER NOT NULL,end_time INTEGER NOT NULL,status TEXT NOT NULL);INSERT INTO media VALUES(1,'demo','O Balão',1,1,'Uma aventura no parque.',600,'/private/server/path/O_Balao.mkv');`);await applyMigrations(db,file);const dim=(db.prepare("SELECT id FROM metadata_dimensions WHERE key='genre'").get() as any).id;const category=Number(db.prepare("INSERT INTO metadata_categories(dimension_id,key,name,created_at,updated_at) VALUES(?,'test-adventure','Aventura de teste',1,1)").run(dim).lastInsertRowid);const manual=Number(db.prepare("INSERT INTO metadata_categories(dimension_id,key,name,created_at,updated_at) VALUES(?,'test-comedy','Comédia de teste',1,1)").run(dim).lastInsertRowid);db.prepare("INSERT INTO metadata_assignments(target_type,target_id,category_id,source,approved,created_at,updated_at) VALUES('episode','1',?,'manual',1,1,1)").run(manual);return{db,file,dir,category,manual,close(){db.close();fs.rmSync(dir,{recursive:true,force:true});}};}
function result(category:number,targetId='1'){return{target_type:'episode',target_id:targetId,status:'classified',confidence:'high',suggestions:[{category_id:category,confidence:'high',reason:'A sinopse descreve aventura no parque.',evidence:[{source:'local_metadata',excerpt:'Uma aventura no parque.'}]}],intensities:[],characters:[],new_categories:[],new_characters:[],inconsistencies:[],missing_information:[]};}
async function waitJob(service:AIAnalysisService,id:number){for(let i=0;i<80;i++){const job=service.job(id);if(['completed','paused','interrupted','failed'].includes(job.status))return job;await new Promise(resolve=>setTimeout(resolve,5));}throw new Error('tempo de teste da fila excedido');}
test('sugestão simulada mantém classificações manuais e permite aprovar parcialmente e desfazer',async()=>{const f=await fixture(),provider=new Fake();try{provider.next={analyses:[result(f.category)]};const assistant=new AIAssistantService(f.db,provider,Date.now,()=> 'AQ'+'synthetic-key');assistant.updateSettings({assistanceEnabled:true});const service=new AIAnalysisService(f.db,assistant,{demo:{nome:'Série demonstração'}});const job=service.createJob({kind:'episodes',seriesSlug:'demo',targets:[{type:'episode',id:1}],dimensionKeys:['genre']});const finished=await waitJob(service,job.id);assert.equal(finished.status,'completed');assert.equal(provider.calls,1);assert.equal(provider.input.includes('/private/server/path'),false);const review=service.reviews({state:'pending_review'}).results[0];assert.equal(review.response.suggestions[0].category_name,'Aventura de teste');assert.equal(review.currentCategories[0].name,'Comédia de teste');const applied=await service.approve(review.id,{categoryIds:[f.category],intensities:[],characterIds:[]});assert.equal(applied.state,'approved');assert.equal((f.db.prepare("SELECT source FROM metadata_assignments WHERE target_type='episode' AND target_id='1' AND category_id=?").get(f.manual) as any).source,'manual');assert.equal(service.undo(review.id).success,true);assert.equal((f.db.prepare("SELECT COUNT(*) n FROM metadata_assignments WHERE target_type='episode' AND target_id='1' AND category_id=?").get(f.manual) as any).n,1);}finally{f.close();}});
test('a response with an unknown category is rejected and never becomes an approval',async()=>{const f=await fixture(),provider=new Fake();try{provider.next={analyses:[result(999)]};const assistant=new AIAssistantService(f.db,provider,Date.now,()=> 'AQ'+'synthetic-key');assistant.updateSettings({assistanceEnabled:true});const service=new AIAnalysisService(f.db,assistant,{demo:{nome:'Série demonstração'}});const job=service.createJob({kind:'episodes',seriesSlug:'demo',targets:[{type:'episode',id:1}],dimensionKeys:['genre']});const finished=await waitJob(service,job.id);assert.equal(finished.status,'failed');assert.equal(finished.failed,1);assert.equal(service.jobs()[0].usage.requests,1);assert.equal(service.jobs()[0].usage.inputTokens,20);assert.equal(assistant.status().today.failures,1);assert.equal(service.reviews({}).total,0);assert.equal((f.db.prepare('SELECT COUNT(*) n FROM metadata_assignments').get() as any).n,1);}finally{f.close();}});
test('assistance disabled prevents queue creation and new admin routes require authentication',async()=>{const f=await fixture(),provider=new Fake();try{const assistant=new AIAssistantService(f.db,provider,Date.now,()=> 'AQ'+'synthetic-key');const service=new AIAnalysisService(f.db,assistant,{demo:{nome:'Série demonstração'}});assert.throws(()=>service.createJob({kind:'episodes',seriesSlug:'demo',targets:[{type:'episode',id:1}]}),/desativada/);assert.equal(service.preview({kind:'episodes',seriesSlug:'demo',targets:[{type:'episode',id:1}],dimensionKeys:['genre']}).limits.enabled,false);const app=Fastify();app.decorateRequest('session',null);app.addHook('onRequest',async request=>{(request as any).session={authenticated:false};});app.register(adminAIRoutes(f.db,assistant,service));await app.ready();try{for(const url of ['/api/admin/ai/dimensions','/api/admin/ai/activity','/api/admin/ai/jobs/1/events','/api/admin/ai/summary','/api/admin/ai/templates','/api/admin/ai/preferences','/api/admin/ai/reviews','/api/admin/ai/jobs'])assert.equal((await app.inject(url)).statusCode,401,url);assert.equal((await app.inject({method:'POST',url:'/api/admin/ai/preview',payload:{kind:'episodes',seriesSlug:'demo',targets:[{type:'episode',id:1}]}})).statusCode,401);}finally{await app.close();}assert.equal(provider.calls,0);}finally{f.close();}});
test('three simulated episodes persist in the queue, show real processing and register durable events and usage',async()=>{const f=await fixture();try{for(const id of [2,3])f.db.prepare('INSERT INTO media(id,slug_serie,titulo,temporada,episodio,sinopse,duracao_segundos,caminho_arquivo) VALUES(?,?,?,?,?,?,?,?)').run(id,'demo',`Episódio ${id}`,1,id,'Uma aventura no parque.',600,`/private/server/${id}.mkv`);const provider=new DelayedFake(f.category),assistant=new AIAssistantService(f.db,provider,Date.now,()=> 'AQ'+'synthetic-key');assistant.updateSettings({assistanceEnabled:true,limits:{rpm:60,rpd:100,inputTokens:10000,outputTokens:1024,dailyTokens:10000}});const service=new AIAnalysisService(f.db,assistant,{demo:{nome:'Série demonstração'}});const started=service.createJob({kind:'episodes',seriesSlug:'demo',targets:[1,2,3].map(id=>({type:'episode',id})),dimensionKeys:['genre']});assert.equal(started.requested,3);const during=service.job(started.id);assert.equal(during.status,'running');assert.equal(during.stage,'sending');assert.ok(during.current_label.includes('T1'));assert.equal((f.db.prepare('SELECT COUNT(*) n FROM ai_analysis_items WHERE job_id=?').get(started.id) as any).n,3);const finished=await waitJob(service,started.id);assert.equal(finished.status,'completed');const job=service.jobs()[0];assert.equal(job.processed,3);assert.equal(job.remaining,0);assert.equal(job.usage.requests,3);assert.equal(job.usage.inputTokens,66);assert.equal(job.usage.outputTokens,105);assert.equal(job.suggestions,3);assert.equal(provider.calls,3);assert.equal(service.reviews({state:'pending_review'}).total,3);assert.ok(service.events(started.id).some((e:any)=>e.event_type==='sending'));assert.ok(service.events(started.id).some((e:any)=>e.event_type==='saved'));assert.equal(JSON.stringify(service.events(started.id)).includes('/private/server'),false);const afterRestart=new AIAnalysisService(f.db,assistant,{demo:{nome:'Série demonstração'}});assert.equal(afterRestart.job(started.id).status,'completed');assert.equal(afterRestart.reviews({state:'pending_review'}).total,3);}finally{f.close();}});

test('local block, sanitized schema rejection and explicit retry preserve history',async()=>{
  const f=await fixture();
  try{
    let calls=0;
    const provider:AIProvider={async generate(input,options){
      calls++;
      assert.ok(options.jsonSchema);
      assert.doesNotMatch(JSON.stringify(options.jsonSchema),/"maxItems":(30|20|8|5)|\$schema/);
      if(calls===1)throw Object.assign(new Error('schema too complex SECRET'),{status:400});
      return {text:JSON.stringify({analyses:[result(f.category)]}),inputTokens:10,outputTokens:5};
    }};
    const assistant=new AIAssistantService(f.db,provider,Date.now,()=> 'AQsynthetic-key');
    const limits=assistant.settings().limits;
    assistant.updateSettings({assistanceEnabled:true,limits:{...limits,inputTokens:1}});
    const service=new AIAnalysisService(f.db,assistant,{demo:{nome:'Série demonstração'}});
    const {id}=service.createJob({kind:'episodes',seriesSlug:'demo',targets:[{type:'episode',id:1}],dimensionKeys:['genre']});
    assert.equal((await waitJob(service,id)).status,'paused');
    assert.equal(calls,0);
    assert.equal(service.jobs()[0].usage.requests,0);
    assistant.updateSettings({limits:{...limits,rpm:10,rpd:40,inputTokens:16384}});
    service.resume(id);
    assert.equal((await waitJob(service,id)).failed,1);
    assert.match(service.jobs()[0].reason,/HTTP 400.*Schema/);
    assert.doesNotMatch(JSON.stringify(service.events(id)),/SECRET/);
    service.retry(id);
    assert.equal((await waitJob(service,id)).completed,1);
    const job=service.jobs()[0];
    assert.equal(job.failed,0);
    assert.equal(job.usage.attempts,3);
    assert.equal(job.usage.requests,2);
    assert.equal(assistant.status().today.totalTokens,15);
    assert.throws(()=>service.retry(id));
    assert.match(JSON.stringify(service.events(id)),/HTTP 400/);
  }finally{f.close();}
});

test('partial classification survives missing lists, invalid sibling and absent TMDB',async()=>{
 const f=await fixture(), provider=new Fake();
 try{
  const valid=result(f.category);
  provider.next={analyses:[{target_id:'1',target_type:'episode',status:'insufficient',suggestions:[...valid.suggestions,{category_id:-1},...result(99999).suggestions]}]};
  const assistant=new AIAssistantService(f.db,provider,Date.now,()=> 'AQsynthetic-key');
  assistant.updateSettings({assistanceEnabled:true});
  const service=new AIAnalysisService(f.db,assistant,{demo:{nome:'Série demonstração'}});
  const job=service.createJob({kind:'episodes',seriesSlug:'demo',targets:[{type:'episode',id:1}],dimensionKeys:['genre']});
  await waitJob(service,job.id);
  assert.equal(service.reviews({state:'pending_review'}).results[0].response.suggestions.length,1);
 }finally{f.close();}
});

test('known series without character list: prior knowledge is opt-in and partial per dimension',async()=>{
 for(const name of ['O Incrível Mundo de Gumball','A Grande Família']){
  const f=await fixture(),provider=new Fake();
  try{
   const assistant=new AIAssistantService(f.db,provider,Date.now,()=> 'AQsynthetic-key');
   assistant.updateSettings({assistanceEnabled:true,limits:{...assistant.settings().limits,inputTokens:16384,rpm:10,rpd:40}});
   const service=new AIAnalysisService(f.db,assistant,{demo:{nome:name}});
   const proposal=result(f.category).suggestions[0];
   provider.next={analyses:[{target_type:'series',target_id:'demo',suggestions:[{...proposal,evidence:[{source:'model_knowledge',excerpt:'Conhecimento geral da série'}]}],missing_information:['Personagens ausentes']}]};
   for(const knowledge of [false,true]){
     const job=service.createJob({kind:'series',seriesSlug:'demo',targets:[{type:'series',id:'demo'}],dimensionKeys:['genre','mood'],research:{knowledge,external:false,fans:false,deep:false}});
     await waitJob(service,job.id);
     assert.equal(service.reviews({state:'pending_review'}).total,knowledge?1:0);
   }
   const review=service.reviews({state:'pending_review'}).results[0];
   assert.equal(review.outcome,'Análise parcial');
   service.editProposal(review.id,{group:'suggestions',index:0,reason:'Revisão manual'});
   assert.equal(service.reviews({state:'pending_review'}).results[0].response.suggestions[0].reason,'Revisão manual');
   assert.equal((f.db.prepare("SELECT COUNT(*) n FROM ai_review_decisions WHERE decision='edited'").get() as any).n,1);
   assert.equal(review.response.confidence,'low');
   assert.equal(review.enrichment.requests,0);
  }finally{f.close();}
 }
});

test('500 trabalhos: paginação, limpeza reversível, consumo, aprovação e integridade',async()=>{
 const f=await fixture(),db=f.db,provider=new Fake();
 try{
  db.pragma('foreign_keys = ON');
  const assistant=new AIAssistantService(db,provider,Date.now,()=> 'AQsynthetic-key');
  assistant.updateSettings({assistanceEnabled:true});
  const service=new AIAnalysisService(db,assistant,{demo:{nome:'Série demonstração'}});
  const h=service.history;
  const apply=(request:any)=>{const preview=h.change(request);return h.change({...request,confirm:preview.token});};
  const proposal=result(f.category);
  provider.next={analyses:[{...proposal,suggestions:[...proposal.suggestions,...proposal.suggestions,...result(f.manual).suggestions,...result(88888).suggestions]}]};
  const first=service.createJob({kind:'episodes',seriesSlug:'demo',targets:[{type:'episode',id:1}],dimensionKeys:['genre']});
  await waitJob(service,first.id);
  const review=service.reviews({view:'pending',search:'Balão'}).results[0];
  assert.equal(review.audit.received,4);
  assert.equal(review.audit.valid,1);
  assert.equal(new Set(review.audit.discarded.map((x:any)=>x.reason)).size,3);
  assert.equal(service.activitySummary().pending,1);
  assert.equal(service.summary().categories,1);
  assert.equal(service.summary().suggestions,1);
  const usage=assistant.status().today;
  assert.throws(()=>apply({action:'archive',ids:[1]}));
  apply({kind:'result',action:'delete',ids:[review.id]});
  assert.equal(service.activitySummary().pending,0);
  assert.equal(service.reviews({view:'trash'}).total,1);
  apply({kind:'result',action:'restore',ids:[review.id]});
  assert.equal(service.summary().pending,1);
  const approval=service.decide({action:'approve',ids:[review.id]}) as any;
  assert.equal(service.summary().pending,1);
  service.decide({action:'approve',ids:[review.id],confirm:approval.token});
  assert.equal(service.summary().pending,0);
  apply({action:'delete',ids:[first.id]});
  assert.throws(()=>apply({action:'purge',ids:[first.id]}));
  assert.equal((db.prepare('SELECT count(*) n FROM ai_review_applications').get() as any).n,1);
  assert.equal((db.prepare('SELECT count(*) n FROM metadata_assignments').get() as any).n,2);
  apply({action:'restore',ids:[first.id]});
  const insert=db.prepare("INSERT INTO ai_analysis_jobs(kind,status,series_slug,created_at,updated_at) VALUES('series',?,'demo',?,?)");
  db.transaction(()=>{for(let id=2;id<=500;id++)insert.run(id===500?'failed':'completed',id,id);})();
  assert.equal(h.page({}).total,500);
  for(const limit of [10,25,50,100]){
    assert.equal(h.page({limit}).jobs.length,limit);
    assert.equal(h.page({limit,offset:500-limit}).jobs.at(-1).id,1);
  }
  apply({action:'failures'});
  assert.equal(h.page({view:'deleted'}).total,1);
  apply({action:'archive',ids:[2,3]});
  assert.equal(h.page({view:'archived'}).total,2);
  apply({action:'restore',ids:[2,3]});
  const clean={action:'period',from:2,to:4};
  const before=h.change(clean);
  assert.equal(before.count,3);
  db.prepare("UPDATE ai_analysis_jobs SET status='running' WHERE id=3").run();
  assert.throws(()=>h.change({...clean,confirm:before.token}));
  assert.throws(()=>apply({action:'delete',ids:[3]}));
  assert.equal(apply(clean).count,2);
  apply({action:'purge',ids:[2,4]});
  db.prepare("INSERT INTO ai_analysis_results(job_id,target_type,target_id,series_slug,state,confidence,response_json,model,prompt_version,cache_key,created_at,updated_at) SELECT 5,target_type,target_id,series_slug,'insufficient',confidence,response_json,model,prompt_version,cache_key,created_at,updated_at FROM ai_analysis_results WHERE id=?").run(review.id);
  apply({action:'insufficient'});
  assert.equal(service.reviews({state:'insufficient'}).total,0);
  assert.equal(service.reviews({view:'trash'}).total,1);
  assert.deepEqual(assistant.status().today,usage);
  assert.deepEqual(db.pragma('foreign_key_check'),[]);
  assert.equal(provider.calls,1);
 }finally{f.close();}
});

test('auditoria preserva apenas campos necessários e o reencaminhamento exige validação e aprovação',async()=>{
 const f=await fixture(),provider=new Fake();
 try{
  const assistant=new AIAssistantService(f.db,provider,Date.now,()=> 'AQsynthetic-key');
  assistant.updateSettings({assistanceEnabled:true});
  const service=new AIAnalysisService(f.db,assistant,{demo:{nome:'Série demonstração'}});
  const example=result(f.category);
  const entry={dimension_key:'genre',name:'Aventura de teste',description:'',possible_equivalent_category_ids:[],reason:'Resumo local',evidence:example.suggestions[0].evidence};
  provider.next={analyses:[{...example,suggestions:[],new_categories:[entry,{...entry,name:'Inexistente',reason:'secret token abc',evidence:[]}]}]};
  const job=service.createJob({kind:'episodes',seriesSlug:'demo',targets:[{type:'episode',id:1}],dimensionKeys:['genre']});
  await waitJob(service,job.id);
  const row=service.reviews({view:'issues'}).results[0];
  assert.equal(row.audit.received,2);
  assert.doesNotMatch(JSON.stringify(row.audit),/secret token/);
  assert.throws(()=>service.reviewDiscard(row.id,1));
  service.reviewDiscard(row.id,0);
  assert.equal(service.summary().pending,1);
  assert.throws(()=>service.reviewDiscard(row.id,0));
  assert.equal((f.db.prepare('SELECT count(*) n FROM metadata_assignments').get() as any).n,1);
  assert.equal(provider.calls,1);
 }finally{f.close();}
});

import {identity,evidence,disposition} from '../src/services/ai-quality';

function syntheticEvidence(){
 const summary='A família apoia Lúcia. André leva a chefe ao estádio.';
 const tmdb={source:'TMDB',kind:'catálogo',id:'123',title:'O Balão',original:'Balloon',season:1,number:1,minutes:10,date:'2001-04-05',summary,url:'https://www.themoviedb.org/tv/2/season/1/episode/1'};
 const maze={...tmdb,source:'TVmaze',minutes:14,url:'https://www.tvmaze.com/episodes/11'};
 return {series:{tmdb_series_id:2},item:{titulo:'O Balao',temporada:1,episodio:1,duracao_segundos:600},
   enrichment:{title:'O Balão',conflicts:[],candidates:[tmdb,maze],facts:[{key:'summary',value:summary,url:tmdb.url,source:'TMDB'}]}};
}
test('6B.2 — vínculo de evidências, trechos parciais e classificação herdada',()=>{
 const c=syntheticEvidence();
 assert.equal(identity(c).label,'Correspondência de alta confiança');
 assert.equal(evidence(c,'confirmed_tmdb','A FAMILIA apoia Lucia!')?.source,'external');
 assert.ok(evidence(c,'inference','A família apoia ... a chefe ao estádio')?.partial);
 assert.ok(evidence(c,'confirmed_tmdb','Lúcia','Lucia'));
 assert.equal(evidence(c,'confirmed_tmdb','Lúcia','José'),undefined);
 assert.equal(evidence(c,'confirmed_tmdb','José era o dono do estádio'),undefined);
 assert.equal(evidence(c,'confirmed_tmdb','A família apoia ... um pirata'),undefined);
 assert.equal(evidence(c,'series_context','A família apoia Lúcia'),undefined);
 const other={...c,series:{tmdb_series_id:3}};
 assert.equal(evidence(other,'confirmed_tmdb','A família apoia Lúcia'),undefined);
 c.enrichment.candidates.pop();assert.equal(identity(c).label,'Correspondência provável');
 assert.equal(identity({...c,item:{...c.item,confirmed_tmdb:{catalog_id:123}}}).confirmed,true);
 const existing={currentCategories:[{id:1,inherited:true}],currentScales:[{key:'action',value:1,inherited:true},{key:'humor',value:5,locked:true}]};
 assert.equal(disposition({group:'suggestions',value:1},existing),'Já existente por herança');
 assert.equal(disposition({group:'intensities',dimension:'action',value:1},existing),'Já existente por herança');
 assert.match(disposition({group:'intensities',dimension:'humor',value:4},existing),/manual/);
});

test('6B.2 — revalidação sem provedor, confirmação explícita e idempotência',async()=>{
 const f=await fixture(),db=f.db,provider=new Fake();
 try{
  db.prepare("INSERT INTO tmdb_series_links(slug_serie,tmdb_series_id,series_name,linked_at,updated_at) VALUES('demo',2,'Demo',1,1)").run();
  const assistant=new AIAssistantService(db,provider,Date.now,()=>null);
  const service=new AIAnalysisService(db,assistant,{demo:{nome:'Demo'}});
  const c=syntheticEvidence(),excerpt='A família apoia Lúcia';
  const proposal={group:'new_characters',name:'Lúcia',reason:'Evidência insuficiente ou não verificável',dimension:'',justification:'Mencionada na sinopse.',source:'confirmed_tmdb',excerpt};
  const context={...c,audit:{received:3,valid:0,discarded:[proposal,{...proposal,name:'José'},{...proposal,name:'Comédia de teste',group:'suggestions',value:f.manual,dimension:'genre'}]}};
  const v={...result(f.category),suggestions:[],status:'insufficient',confidence:'insufficient'};
  db.exec("INSERT INTO ai_analysis_jobs(kind,status,series_slug,created_at,updated_at) VALUES('episodes','completed','demo',1,1)");
  db.prepare("INSERT INTO ai_analysis_results(job_id,target_type,target_id,series_slug,state,confidence,response_json,model,prompt_version,cache_key,created_at,updated_at) VALUES(1,'episode','1','demo','insufficient','insufficient',?,'fake','old','key',1,1)").run(JSON.stringify(v));
  db.prepare("INSERT INTO ai_analysis_items(job_id,target_type,target_id,series_slug,status,context_json,result_id,created_at,updated_at) VALUES(1,'episode','1','demo','insufficient',?,1,1,1)").run(JSON.stringify(context));
  const q={mode:'recover',slug:'demo',season:1},before=service.quality.run(q);
  assert.equal(before.preview[0].changes.length,1);
  assert.equal(service.summary().pending,0);
  assert.throws(()=>service.quality.run({...q,token:'0'.repeat(64)}));
  service.quality.run({...q,token:before.token});
  assert.equal(service.quality.run(q).count,0);
  assert.equal(service.summary().pending,1);
  assert.equal((db.prepare("SELECT count(*) n FROM metadata_characters").get() as any).n,0);
  const confirm={mode:'confirm',ids:[1]},plan=service.quality.run(confirm);
  assert.equal(plan.count,1);
  assert.equal((db.prepare("SELECT count(*) n FROM episode_match_candidates").get() as any).n,0);
  service.quality.run({...confirm,token:plan.token});
  assert.equal(service.quality.run(confirm).count,0);
  assert.equal((db.prepare("SELECT count(*) n FROM metadata_assignments WHERE source='manual'").get() as any).n,1);
  assert.equal(provider.calls,0);
  assert.deepEqual(db.pragma('foreign_key_check'),[]);
 }finally{f.close();}
});

test('6C — seleção filtrada de 500 episódios, exclusões, conflitos e decisões individuais',async()=>{
 const f=await fixture(),{db}=f,provider=new Fake();
 try{
  const service=new AIAnalysisService(db,new AIAssistantService(db,provider),{demo:{nome:'Demo'}});
  db.exec("INSERT INTO ai_analysis_jobs(kind,status,series_slug,created_at,updated_at) VALUES('episodes','completed','demo',1,1)");
  const insert=db.prepare("INSERT INTO ai_analysis_results(job_id,target_type,target_id,series_slug,state,confidence,response_json,model,prompt_version,cache_key,created_at,updated_at) VALUES(1,'episode',?,'demo','pending_review','high',?,'fake','1',?,1,1)");
  const media=db.prepare("INSERT INTO media(id,slug_serie,titulo,temporada,episodio) VALUES(?,'demo','Balão',1,?)");
  db.transaction(()=>{
   for(let i=1;i<=500;i++){
    if(i>1)media.run(i,i);
    const v:any=result(f.category,String(i)),a=v.suggestions[0];
    v.intensities=[{dimension_key:'humor',value:4,confidence:'high',reason:a.reason,evidence:a.evidence}];
    if(i===1||i===2)v.new_characters=[{name:'Visitante',reason:a.reason,description:'',possible_equivalent_character_ids:[],evidence:a.evidence}];
    if(i===2)v.new_categories=[{name:'Nova',dimension_key:'genre',reason:a.reason,description:'',possible_equivalent_category_ids:[],evidence:a.evidence}];
    insert.run(String(i),JSON.stringify(v),String(i));
   }
  })();
  const plan=(q:any)=>service.decide({action:'approve',...q}) as any;
  const filters={view:'pending',season:1,seriesSlug:'demo',targetType:'episode',search:'Balão'};
  const q={filters,exclude:[500],omit:{1:['c'+f.category],2:['shumor']}};
  assert.equal(plan({filters}).total,500);
  assert.equal(plan({filters:{...filters,season:2}}).total,0);
  const before=plan(q);
  assert.equal(before.details.length,25);
  assert.equal(before.token,plan({...q,page:19}).token);
  service.resolveNewCharacter(1,{index:0,action:'reject'});
  assert.throws(()=>plan({...q,confirm:before.token}));
  db.exec("INSERT INTO review_ui.flags VALUES('job',1,'archived')");
  assert.equal(plan(q).count,0);
  db.exec("DELETE FROM review_ui.flags; INSERT INTO review_ui.flags VALUES('result',499,'deleted')");
  db.exec("UPDATE ai_analysis_results SET state='rejected' WHERE id=498");
  db.exec("INSERT INTO metadata_scale_values(target_type,target_id,dimension_id,value,source,updated_at) SELECT 'episode','3',id,2,'manual',1 FROM metadata_dimensions WHERE key='humor'");
  const p=plan(q);
  assert.equal(p.reasons['Conflito'],1);
  assert.equal(p.reasons['Desmarcada'],2);
  assert.equal(p.reasons['Rejeitada'],1);
  assert.equal(p.reasons['Decisão individual pendente'],2);
  assert.equal(p.count,991);
  assert.throws(()=>plan({...q,omit:{},confirm:p.token}));
  assert.equal(plan({...q,confirm:p.token}).count,p.count);
  assert.throws(()=>plan({...q,confirm:p.token}));
  assert.equal(plan(q).count,0);
  assert.equal(service.summary().pending,4);
  const n=(sql:string)=>(db.prepare('SELECT COUNT(*) n FROM '+sql).get() as any).n;
  assert.equal(n("metadata_assignments WHERE source='gemini'"),496);
  assert.equal(n("metadata_scale_values WHERE source='gemini'"),495);
  assert.equal(n("metadata_scale_values WHERE target_id='2'"),0);
  assert.equal(n("metadata_assignments WHERE target_id='1' AND source='gemini'"),0);
  assert.equal(n("metadata_assignments WHERE target_id IN ('498','499','500')"),0);
  assert.equal(n("metadata_scale_values WHERE target_id='3' AND value=2 AND source='manual'"),1);
  assert.equal(plan({ids:[498,499]}).reasons['Estado incompatível'],1);
  service.resolveNewCategory(2,{index:0,action:'reject'});
  assert.throws(()=>service.resolveNewCategory(2,{index:0,action:'reject'}));
  service.resolveNewCharacter(2,{index:0,action:'reject'});
  const rest=plan({ids:[1,2]});
  assert.equal(rest.count,2);
  const final=plan({ids:[1,2],confirm:rest.token});
  assert.equal(n("ai_analysis_results WHERE id IN (1,2) AND state='approved'"),2);
  const reversal=service.undoApprovals({batch:final.batch});
  assert.equal(reversal.count,2);
  service.undoApprovals({batch:final.batch,confirm:reversal.token});
  assert.equal(plan({ids:[1,2]}).count,2);
  assert.throws(()=>service.undoApprovals({batch:final.batch,confirm:reversal.token}));
  assert.equal(n("metadata_assignments WHERE source='manual'"),1);
  assert.equal(n('ai_usage_events'),0);
  assert.equal(provider.calls,0);
  assert.deepEqual(db.pragma('foreign_key_check'),[]);
 }finally{f.close();}
});

test('6C — RPM aguarda intervenção antes do envio e a pausa manual prevalece',async()=>{
 const f=await fixture(),provider=new Fake();
 try{
  provider.next={analyses:[result(f.category)]};
  const assistant=new AIAssistantService(f.db,provider,Date.now,()=> 'AQsynthetic-key');
  assistant.updateSettings({assistanceEnabled:true,limits:{rpm:1,rpd:10,inputTokens:16384,outputTokens:1024,dailyTokens:10000}});
  const service=new AIAnalysisService(f.db,assistant,{demo:{nome:'Demo'}});
  await assistant.generateText('simulação');
  const create=()=>{
    f.db.prepare('UPDATE ai_usage_events SET created_at=?').run(Date.now()-59600);
    return service.createJob({kind:'episodes',seriesSlug:'demo',targets:[{type:'episode',id:1}],dimensionKeys:['genre'],forceRefresh:true}).id;
  };
  const id=create();
  await new Promise(r=>setTimeout(r,60));
  assert.equal(service.job(id).pause_reason,'local_limit');
  assert.equal(provider.calls,1);
  await new Promise(r=>setTimeout(r,500));
  assert.equal(provider.calls,1);
  service.resume(id);
  assert.equal((await waitJob(service,id)).status,'completed');
  assert.equal(provider.calls,2);
  const manual=create();
  await new Promise(r=>setTimeout(r,60));
  assert.equal(service.job(manual).status,'paused');
  await new Promise(r=>setTimeout(r,500));
  assert.equal(service.job(manual).status,'paused');
  assert.equal(provider.calls,2);
 }finally{f.close();}
});
