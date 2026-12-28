import {z} from 'zod';
import { FastifyPluginAsync } from 'fastify';
import Database from 'better-sqlite3';
import { AIAssistantService, AIServiceError } from '../services/ai-assistant';
import { AIAnalysisService } from '../services/ai-analysis';

export function adminAIRoutes(db:Database.Database,service:AIAssistantService,analysis?:AIAnalysisService):FastifyPluginAsync{return async app=>{
  const auth=(request:any,reply:any)=>{if(!request.session?.authenticated){reply.code(401).send({error:'Sessão administrativa necessária'});return false;}return true;};
  const fail=(reply:any,error:unknown,status=400)=>reply.code(status).send({error:error instanceof Error?error.message:'Não foi possível concluir a ação.'});
  app.get('/api/admin/ai/status',async(request,reply)=>{if(!auth(request,reply))return;return service.status();});
  app.patch('/api/admin/ai/settings',async(request,reply)=>{if(!auth(request,reply))return;try{return service.updateSettings(request.body);}catch(error){return reply.code(400).send({error:error instanceof Error?error.message:'Configuração inválida'});}});
  app.post('/api/admin/ai/test',async(request,reply)=>{if(!auth(request,reply))return;try{return{success:true,status:await service.testConnection()};}catch(error){const err=error instanceof AIServiceError?error:new AIServiceError('provider_error','Não foi possível testar a conexão.');db.prepare('UPDATE ai_assistant_settings SET last_test_at=?,last_test_status=?,updated_at=? WHERE id=1').run(Date.now(),err.code,Date.now());return reply.code(err.code==='missing_credential'?409:err.code==='local_limit'||err.code==='rate_limited'?429:err.code==='invalid_credential'?401:502).send({error:err.message,code:err.code});}});
  if(!analysis)return;
  const scope=z.string().max(180).refine(x=>!x.startsWith('@'));
  app.get('/api/admin/ai/sources',async(request,reply)=>{
    if(!auth(request,reply))return;
    const slug=scope.safeParse((request.query as any)?.slug||'');
    if(!slug.success)return reply.code(400).send({error:'Série inválida.'});
    return {sources:analysis.sources.status(slug.data)};
  });
  app.post('/api/admin/ai/sources',async(request,reply)=>{
    if(!auth(request,reply))return;
    try{
      const {slug,source}=z.object({slug:scope,source:z.unknown()}).parse(request.body);
      return analysis.sources.configure(slug,source);
    }catch{return reply.code(400).send({error:'Confira endereço HTTPS, licença, prioridade e autorização da fonte.'});}
  });
  const target=z.object({slug:scope,type:z.enum(['episode','series']),id:z.string().min(1).max(180)});
  app.post('/api/admin/ai/research',async(request,reply)=>{
    if(!auth(request,reply))return;
    try{
      const x=target.extend({refresh:z.boolean().optional(),only:z.string().max(80).optional()}).parse(request.body);
      return await analysis.research(x.slug,x.type,x.id,x.refresh,x.only);
    }catch{return reply.code(400).send({error:'Não foi possível pesquisar este conteúdo.'});}
  });
  app.post('/api/admin/ai/identification',async(request,reply)=>{
    if(!auth(request,reply))return;
    try{
      const x=target.extend({url:z.string().max(600)}).parse(request.body);
      analysis.sources.select(x.type+':'+x.id,x.url);
      return {success:true};
    }catch{return reply.code(400).send({error:'Pesquise novamente antes de escolher a correspondência.'});}
  });
  app.get('/api/admin/ai/dimensions',async(request,reply)=>{if(!auth(request,reply))return;return{dimensions:analysis.dimensions()};});
  app.post('/api/admin/ai/preview',async(request,reply)=>{if(!auth(request,reply))return;try{return analysis.preview(request.body);}catch(error){return fail(reply,error);}});
  app.get('/api/admin/ai/summary',async(request,reply)=>{if(!auth(request,reply))return;return analysis.summary();});
  app.get('/api/admin/ai/activity',async(request,reply)=>{if(!auth(request,reply))return;return{...analysis.activitySummary(),assistant:service.status()};});
  app.get('/api/admin/ai/templates',async(request,reply)=>{if(!auth(request,reply))return;return{templates:analysis.templates()};});
  app.post('/api/admin/ai/templates',async(request,reply)=>{if(!auth(request,reply))return;try{return reply.code(201).send({id:analysis.saveTemplate(request.body)});}catch(error){return fail(reply,error);}});
  app.patch('/api/admin/ai/templates/:id',async(request,reply)=>{if(!auth(request,reply))return;try{return{id:analysis.saveTemplate({...((request.body||{}) as any),id:Number((request.params as any).id)})};}catch(error){return fail(reply,error);}});
  app.post('/api/admin/ai/templates/:id/duplicate',async(request,reply)=>{if(!auth(request,reply))return;try{return reply.code(201).send({id:analysis.duplicateTemplate(Number((request.params as any).id))});}catch(error){return fail(reply,error);}});
  app.delete('/api/admin/ai/templates/:id',async(request,reply)=>{if(!auth(request,reply))return;try{analysis.deleteTemplate(Number((request.params as any).id));return{success:true};}catch(error){return fail(reply,error);}});
  app.get('/api/admin/ai/preferences',async(request,reply)=>{if(!auth(request,reply))return;return{preferences:analysis.preferences()};});
  app.post('/api/admin/ai/preferences',async(request,reply)=>{if(!auth(request,reply))return;try{return reply.code(201).send({id:analysis.savePreference(request.body)});}catch(error){return fail(reply,error);}});
  app.patch('/api/admin/ai/preferences/:id',async(request,reply)=>{if(!auth(request,reply))return;try{return{id:analysis.savePreference({...((request.body||{}) as any),id:Number((request.params as any).id)})};}catch(error){return fail(reply,error);}});
  app.delete('/api/admin/ai/preferences/:id',async(request,reply)=>{if(!auth(request,reply))return;analysis.deletePreference(Number((request.params as any).id));return{success:true};});
  app.post('/api/admin/ai/jobs',async(request,reply)=>{if(!auth(request,reply))return;try{return reply.code(202).send({job:analysis.createJob(request.body)});}catch(error){const code=error instanceof AIServiceError&&error.code==='local_limit'?409:400;return fail(reply,error,code);}});
  app.post('/api/admin/ai/quality',async(request,reply)=>{
    if(!auth(request,reply))return;
    try{return analysis.quality.run(request.body);}
    catch{return reply.code(409).send({error:'Não foi possível validar a seleção. Confira a identidade, as proteções e gere outra prévia.'});}
  });
  app.get('/api/admin/ai/history',async(request,reply)=>{
    if(!auth(request,reply))return;
    try{
      const page=analysis.history.page(request.query);
      if(['active','failed'].includes((request.query as any).view))page.jobs=analysis.jobs(page.jobs.map(j=>j.id));
      for(const j of page.jobs){
        j.seriesName=analysis.seriesName(j.series_slug);
        if((request.query as any).view==='failed')j.issues=(analysis.history.details(j.id) as any[]).filter(i=>['failed','unknown'].includes(i.status));
      }
      return page;
    }catch{return reply.code(400).send({error:'Filtros inválidos.'});}
  });
  // A distinct route prevents older servers interpreting preview requests as writes.
  app.post('/api/admin/ai/approval',async(request,reply)=>{
    if(!auth(request,reply))return;
    if((request.body as any)?.action!=='approve')return reply.code(400).send({error:'Operação inválida.'});
    try{return analysis.decide(request.body);}
    catch(e){return reply.code(409).send({error:e instanceof Error&&e.name==='Error'&&e.message.length<160?e.message:'Confira a seleção e refaça a prévia.'});}
  });
  for(const action of ['manage','decide','undo-batch'])app.post('/api/admin/ai/'+action,async(request,reply)=>{
    if(!auth(request,reply))return;
    try{return action==='undo-batch'?analysis.undoApprovals(request.body):action==='manage'?analysis.history.change(request.body):analysis.decide(request.body);}
    catch(e){return reply.code(409).send({error:e instanceof Error&&e.name==='Error'&&e.message.length<160?e.message:'A seleção mudou ou contém registros incompatíveis.'});}
  });
  app.get('/api/admin/ai/jobs',async(request,reply)=>{if(!auth(request,reply))return;return{jobs:analysis.jobs()};});
  app.get('/api/admin/ai/jobs/:id',async(request,reply)=>{if(!auth(request,reply))return;const job=analysis.job(Number((request.params as any).id));if(!job)return reply.code(404).send({error:'Análise não encontrada.'});return{job};});
  app.get('/api/admin/ai/jobs/:id/events',async(request,reply)=>{if(!auth(request,reply))return;const id=Number((request.params as any).id);if(!analysis.job(id))return reply.code(404).send({error:'Análise não encontrada.'});return{events:analysis.events(id),items:analysis.history.details(id),usage:analysis.jobs([id])[0].usage};});
  for(const action of ['pause','resume','retry','cancel'] as const)app.post('/api/admin/ai/jobs/:id/'+action,async(request,reply)=>{if(!auth(request,reply))return;try{return{job:analysis[action](Number((request.params as any).id))};}catch(error){return fail(reply,error);}});
  app.get('/api/admin/ai/reviews',async(request,reply)=>{if(!auth(request,reply))return;try{return analysis.reviews(request.query);}catch(error){return fail(reply,error);}});
  app.post('/api/admin/ai/reviews/:id/forward',async(request,reply)=>{
    if(!auth(request,reply))return;
    try{return analysis.reviewDiscard(Number((request.params as any).id),z.number().int().min(0).max(99).parse((request.body as any).index));}
    catch{return reply.code(409).send({error:'A proposta não passou na conferência de dimensão, evidência, duplicidade ou bloqueio.'});}
  });
  app.post('/api/admin/ai/reviews/:id/edit',async(request,reply)=>{
    if(!auth(request,reply))return;
    try{return analysis.editProposal(Number((request.params as any).id),request.body);}catch(error){return fail(reply,error,409);}
  });
  app.post('/api/admin/ai/reviews/:id/approve',async(request,reply)=>{if(!auth(request,reply))return;try{return analysis.approve(Number((request.params as any).id),request.body);}catch(error){return fail(reply,error,409);}});
  app.post('/api/admin/ai/reviews/:id/reject',async(request,reply)=>{if(!auth(request,reply))return;try{return analysis.reject(Number((request.params as any).id),request.body);}catch(error){return fail(reply,error);}});
  app.post('/api/admin/ai/reviews/:id/ignore',async(request,reply)=>{if(!auth(request,reply))return;try{return analysis.ignore(Number((request.params as any).id));}catch(error){return fail(reply,error);}});
  app.post('/api/admin/ai/reviews/:id/undo',async(request,reply)=>{if(!auth(request,reply))return;try{return analysis.undo(Number((request.params as any).id));}catch(error){return fail(reply,error,409);}});
  app.post('/api/admin/ai/reviews/:id/new-category',async(request,reply)=>{if(!auth(request,reply))return;try{return analysis.resolveNewCategory(Number((request.params as any).id),request.body);}catch(error){return fail(reply,error,409);}});
  app.post('/api/admin/ai/reviews/:id/new-character',async(request,reply)=>{if(!auth(request,reply))return;try{return analysis.resolveNewCharacter(Number((request.params as any).id),request.body);}catch(error){return fail(reply,error,409);}});
};}
