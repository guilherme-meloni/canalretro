import Database from 'better-sqlite3';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {EpisodeReviewService} from './episode-review';

export const validationVersion='6B.2.1';
export function normalized(s:string){
  return (s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
const contains=(body:string,phrase:string)=>!!phrase&&(' '+normalized(body)+' ').includes(' '+normalized(phrase)+' ');
export function identity(c:any){
  const ep=c.item, candidates:any[]=c.enrichment?.candidates||[];
  if(!ep)return {label:'Identidade local da série',eligible:false};
  const matches=candidates.filter(x=>x.source==='TMDB'&&x.kind==='catálogo'&&
    x.url===`https://www.themoviedb.org/tv/${Number(c.series.tmdb_series_id)}/season/${x.season}/episode/${x.number}`&&
    /^\d+$/.test(x.id)&&[x.title,x.original].some(t=>t&&[ep.titulo,c.enrichment?.title].some(n=>n&&normalized(n)===normalized(t))));
  const m=matches[0];
  const manual=ep.confirmed_tmdb?.catalog_id;
  if(manual)return {label:'Associação confirmada pelo usuário',eligible:false,confirmed:true,match:matches.find(x=>Number(x.id)===Number(manual))};
  if(!m)return {label:candidates.length?'Registro externo encontrado':'Sem correspondência',eligible:false};
  const agree=candidates.find(x=>x.source==='TVmaze'&&x.kind==='catálogo'&&x.season===m.season&&x.number===m.number&&
    [m.title,m.original].some(t=>t&&normalized(t)===normalized(x.title))&&m.date&&x.date===m.date);
  const duration=ep.duracao_segundos/60;
  const close=duration>0&&m.minutes>0&&Math.abs(duration-m.minutes)<=Math.max(2,m.minutes*.15);
  const conflict=matches.length!==1||ep.temporada!==m.season||ep.episodio!==m.number||
    c.enrichment?.conflicts?.length||c.enrichment?.identity==='Identidade ambígua'||
    (m.minutes&&duration&&(duration/m.minutes>1.6||duration/m.minutes<.62))||
    candidates.some(x=>x.source==='TVmaze'&&normalized(x.title)===normalized(m.title)&&
      (x.number!==m.number||x.season!==m.season||m.date&&x.date&&x.date!==m.date));
  return {label:conflict?'Correspondência ambígua':agree&&close?'Correspondência de alta confiança':'Correspondência provável',
    match:m,eligible:!conflict,agreement:!!agree,close,otherMinutes:agree?.minutes,localSeconds:ep.duracao_segundos};
}
export function evidence(c:any,source:string,excerpt:string,name=''){
  const q=normalized(excerpt),id=identity(c);
  if(!q||!c.item)return;
  const pool:{body:string;source:string;key:string;origin:string}[]=[];
  const add=(body:string,source:string,key:string,origin:string)=>{if(body)pool.push({body,source,key,origin});};
  if(['confirmed_tmdb','external','inference','local_metadata'].includes(source)){
    const verified=c.item.confirmed_tmdb;
    if(verified){
      add(verified.overview,'confirmed_tmdb','summary','TMDB');
      add(verified.air_date,'confirmed_tmdb','date','TMDB');
    }
    if(!id.match&&!id.confirmed&&source==='external'&&!c.enrichment?.conflicts?.length&&c.enrichment?.identity!=='Identidade ambígua'){
      for(const f of c.enrichment?.facts||[]){
        const row=c.enrichment.candidates.find((x:any)=>x.url===f.url&&x.source===f.source);
        if(row&&row.source!=='TMDB'&&row.number===c.item.episodio&&row.season===c.item.temporada&&
          normalized(row.title)===normalized(c.enrichment.title||c.item.titulo)&&['summary','characters','date'].includes(f.key))add(f.value,'external',f.key,f.source);
      }
    }
    if(id.eligible||id.confirmed){
      for(const f of c.enrichment?.facts||[]){
        if(!['summary','date','characters'].includes(f.key))continue;
        const candidate=c.enrichment.candidates.find((x:any)=>x.url===f.url&&x.source===f.source);
        if(!candidate||!id.match)continue;
        if(f.source==='TMDB'?candidate.url!==id.match.url:
          source==='confirmed_tmdb'||candidate.number!==id.match.number||candidate.season!==id.match.season||
          normalized(candidate.title)!==normalized(id.match.title))continue;
        add(f.value,'external',f.key,f.source);
      }
    }
    if(source==='local_metadata'||source==='inference')add(c.item.sinopse,'local_metadata','summary','Catálogo local');
  }
  for(const x of pool){
    if(x.key==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(excerpt)||x.body!==excerpt))continue;
    if(name&&(!contains(x.body,name)||!contains(excerpt,name)))continue;
    if(x.key!=='date'&&q.split(' ').length<3&&!name)continue;
    const literal=contains(x.body,q);
    const parts=excerpt.split(/(?:\.{3}|…)/).map(normalized).filter(Boolean);
    let rest=normalized(x.body);
    const partial=parts.length>1&&parts.every(part=>{
      const index=rest.indexOf(part);
      if(part.length<6||index<0||!contains(rest,part))return false;
      rest=rest.slice(index+part.length);return true;
    });
    if(literal||partial)return {source:x.source,excerpt,origin:x.origin,field:x.key,literal,partial:!literal};
  }
}
export function disposition(d:any,c:any){
  const group=d.group;
  const existing=group==='intensities'?c.currentScales.find((x:any)=>x.key===d.dimension):
    group==='suggestions'?c.currentCategories.find((x:any)=>x.id===d.value):null;
  if(existing){
    if(group==='intensities'&&existing.value!==d.value)return existing.locked||existing.source==='manual'?'Conflito com classificação manual':existing.inherited?'Diverge da intensidade herdada':'Diverge da intensidade direta';
    return existing.inherited?'Já existente por herança':'Já existente diretamente';
  }
  if(group==='suggestions'&&!c.categories.some((x:any)=>x.id===d.value))return 'Categoria inexistente ou fora da seleção';
  return d.reason;
}

const inputSchema=z.object({
  mode:z.enum(['recover','confirm']),ids:z.array(z.number().int().positive()).max(100).optional(),
  slug:z.string().max(180).optional(),season:z.number().int().min(0).optional(),job:z.number().int().positive().optional(),
  index:z.number().int().min(0).max(99).optional(),token:z.string().length(64).optional()
}).strict();
type ContextReader=(row:any)=>any;
export class AIQuality {
  constructor(private db:Database.Database,private current:ContextReader,private check:(v:any)=>void,private now:()=>number){}
  aliases(slug:string,name:string){
    const rows=this.db.prepare(`SELECT c.id,c.name,s.synonym FROM metadata_series_characters m JOIN metadata_characters c ON c.id=m.character_id
      LEFT JOIN metadata_character_synonyms s ON s.character_id=c.id WHERE m.slug=? AND c.active=1`).all(slug) as any[];
    return [...new Set(rows.filter(x=>[x.name,x.synonym].some(t=>t&&normalized(t)===normalized(name))).map(x=>x.id))];
  }
  evaluate(row:any,index?:number){
    const c=JSON.parse(row.context_json),response=JSON.parse(row.response_json),live=this.current(row);
    const match=identity({...c,item:{...c.item,confirmed_tmdb:live.item?.confirmed_tmdb}});
    const changes:any[]=[],details:any[]=[];
    const old=c.audit?.discarded||[];
    const stale=!live.item||normalized(live.item.titulo)!==normalized(c.item.titulo)||live.item.temporada!==c.item.temporada||
      live.item.episodio!==c.item.episodio||live.series.tmdb_series_id!==c.series.tmdb_series_id||
      (live.item.confirmed_tmdb&&Number(live.item.confirmed_tmdb.catalog_id)!==Number(identity(c).match?.id));
    const locked=this.db.prepare("SELECT 1 FROM episode_metadata_locks WHERE media_id=? AND field_name='mapping'").get(row.target_id);
    const prior=this.db.prepare("SELECT 1 FROM episode_match_candidates WHERE media_id=? AND (locked=1 OR status IN ('manual','confirmed','blocked','rejected') OR association_order>0 OR (catalog_episode_id IS NOT NULL AND catalog_episode_id!=?))").get(row.target_id,Number(match.match?.id)||0);
    const m=match.match;
    const conflict=m&&this.db.prepare(`SELECT 1 FROM tmdb_episode_catalog WHERE (id=? OR (tmdb_series_id=? AND season_number=? AND episode_number=?))
        AND (id!=? OR tmdb_series_id!=? OR season_number!=? OR episode_number!=? OR name!=?)`).get(Number(m.id),live.series.tmdb_series_id,m.season,m.number,Number(m.id),live.series.tmdb_series_id,m.season,m.number,m.title);
    const assigned=m&&this.db.prepare("SELECT 1 FROM episode_match_candidates WHERE catalog_episode_id=? AND media_id!=? AND status IN ('confirmed','manual')").get(Number(m.id),row.target_id);
    const canConfirm=!!(match.eligible&&Number.isSafeInteger(Number(m?.id))&&Number(m?.id)>0&&!locked&&!prior&&!stale&&!conflict&&!assigned);
    const decisions=this.db.prepare("SELECT decision,decision_json FROM ai_review_decisions WHERE result_id=?").all(row.id) as any[];
    const decided=decisions.some(x=>['approved','ignored'].includes(x.decision)||x.decision==='rejected'&&JSON.parse(x.decision_json).index===undefined);
    for(const [i,d] of old.entries()){
      if(index!==undefined&&i!==index)continue;
      const info:any={index:i,label:disposition(d,live),name:d.name,dimension:d.dimension,group:d.group,value:d.value};
      details.push(info);
      if(d.forwarded||c.validation?.recovered?.includes(i)){info.label='Já encaminhada';continue;}
      if(decided||stale||locked||!['pending_review','insufficient'].includes(row.state)||!d.justification||!d.excerpt||d.reason!=='Evidência insuficiente ou não verificável'||info.label!==d.reason)continue;
      const person=d.group==='new_characters';
      if(person&&(!d.name||d.name.length<3))continue;
      const ev=evidence(c,d.source,d.excerpt,person?d.name:'');
      if(!ev){info.label=match.label==='Correspondência ambígua'&&['confirmed_tmdb','external'].includes(d.source)?'Conflito de identidade':d.source==='series_context'?'Contexto da série sem evidência do episódio':'Evidência inválida ou insuficiente';continue;}
      const common={reason:d.justification,evidence:[{source:ev.source,excerpt:ev.excerpt}],confidence:'low'};
      let proposal:any;
      if(d.group==='suggestions'){
        const cat=live.categories.find((x:any)=>x.id===d.value&&x.dimension_key===d.dimension&&normalized(x.name)===normalized(d.name));
        if(!cat||live.rejectedCategoryIds.includes(d.value)||response.suggestions.some((x:any)=>x.category_id===d.value)||response.suggestions.length>=20)continue;
        if(live.currentCategories.some((x:any)=>x.dimension_id===cat.dimension_id&&(!cat.multiple||x.locked))){info.label='Conflito com classificação manual';continue;}
        if(ev.field==='date'&&(d.dimension!=='visual_era'||!d.name.includes(String(Math.floor(Number(d.excerpt.slice(0,4))/10)*10))))continue;
        proposal={...common,category_id:d.value};
      }else if(d.group==='intensities'){
        const dim=live.dimensions.find((x:any)=>x.key===d.dimension&&x.kind==='scale');
        if(!dim||!Number.isInteger(d.value)||d.value<dim.min_value||d.value>dim.max_value||ev.field==='date'||response.intensities.some((x:any)=>x.dimension_key===d.dimension)||response.intensities.length>=20)continue;
        proposal={...common,value:d.value,dimension_key:d.dimension};
      }else if(person){
        const ids=this.aliases(row.series_slug,d.name);
        if(response.new_characters.length>=8||response.new_characters.some((x:any)=>normalized(x.name)===normalized(d.name))||
          live.currentCharacters.some((x:any)=>ids.includes(x.id))||response.characters.some((x:any)=>ids.includes(x.character_id)))continue;
        proposal={...common,name:d.name,description:'Nome mencionado na sinopse. Presença e papel não confirmados.',possible_equivalent_character_ids:ids.slice(0,8)};
      }else continue;
      info.label=person?'Personagem mencionado':ev.field==='date'||['intensities'].includes(d.group)||d.dimension==='mood'||ev.partial?'Sugestão inferida':'Sugestão fundamentada';
      Object.assign(info,{excerpt:ev.excerpt,origin:ev.origin,literal:ev.literal,partial:ev.partial,field:ev.field,confidence:'low',recoverable:true});
      proposal.validation={version:validationVersion,label:info.label,origin:ev.origin,requiresIdentity:!match.confirmed,index:i};
      response[d.group].push(proposal);changes.push(info);
    }
    return {response,c,match,canConfirm,details,changes,stale};
  }
  run(input:unknown){
    const q=inputSchema.parse(input);
    if(!q.ids?.length&&(!q.slug||q.season===undefined))throw Error('Selecione as análises ou uma temporada.');
    if(q.index!==undefined&&(q.ids?.length!==1||q.mode!=='recover'))throw Error('Selecione uma única análise.');
    return this.db.transaction(()=>{
      const rows=this.db.prepare(`SELECT r.*,i.context_json,i.id item_id FROM ai_visible r JOIN ai_analysis_items i ON i.result_id=r.id
        JOIN media m ON m.id=CAST(r.target_id AS INTEGER) AND m.slug_serie=r.series_slug JOIN ai_analysis_jobs j ON j.id=r.job_id
        WHERE r.target_type='episode' AND j.status NOT IN ('queued','running','paused')
        AND (${q.ids?.length?'r.id IN (SELECT value FROM json_each(?))':'r.series_slug=? AND m.temporada=?'})
        ${q.job?'AND r.job_id=?':''} ORDER BY r.id DESC`).all(...(q.ids?.length?[JSON.stringify(q.ids)]:[q.slug,q.season]),...(q.job?[q.job]:[])) as any[];
      const seen=new Set<string>(),catalog=new Set<string>(),plans:any[]=[],preview:any[]=[];
      for(const row of rows){
        if(seen.has(row.target_id)){
          if(q.ids?.length)throw Error('Selecione uma única análise por episódio.');
          continue;
        }
        seen.add(row.target_id);
        const plan=this.evaluate(row,q.index),m=plan.match.match;
        const eligible=q.mode==='confirm'?plan.canConfirm&&!catalog.has(m?.id):!!plan.changes.length;
        if(eligible){plans.push({row,...plan});if(m)catalog.add(m.id);}
        preview.push({id:row.id,title:plan.c.item.titulo,episode:plan.c.item.episodio,eligible,identity:plan.match.label,
          target:m?.title,date:m?.date,minutes:m?.minutes,otherMinutes:plan.match.otherMinutes,localSeconds:plan.match.localSeconds,
          changes:plan.changes,details:plan.details,reason:plan.stale?'Identificação alterada':!plan.c.audit?'Sem auditoria individual':!eligible?'Sem alteração elegível ou registro protegido':''});
      }
      const token=createHash('sha256').update(JSON.stringify([q.mode,preview,plans.map(p=>[p.row.updated_at,p.response,p.match])])).digest('hex');
      if(q.token){
        if(token!==q.token||!plans.length)throw Error('Prévia desatualizada. Confira os dados novamente.');
        for(const {row,match,c,response,changes} of plans){
          const at=this.now(),m=match.match;
          if(q.mode==='confirm'){
            this.db.prepare(`INSERT INTO tmdb_episode_catalog(id,tmdb_series_id,season_number,episode_number,name,original_name,overview,air_date,runtime,updated_at)
              VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`).run(Number(m.id),c.series.tmdb_series_id,m.season,m.number,m.title,m.original||'',m.summary||'',m.date||null,m.minutes||null,at);
            new EpisodeReviewService(this.db,this.now).manualAssociate(Number(row.target_id),[Number(m.id)]);
          }else{
            response.status='classified';response.confidence='low';
            this.check(response);
            const sources=[...new Set([...JSON.parse(row.sources_json),...changes.map((x:any)=>response[x.group].find((p:any)=>p.validation?.index===x.index).evidence[0].source)])];
            c.validation={version:validationVersion,recovered:[...c.validation?.recovered||[],...changes.map((x:any)=>x.index)]};
            this.db.prepare("UPDATE ai_analysis_results SET response_json=?,sources_json=?,state='pending_review',confidence='low',updated_at=? WHERE id=?").run(JSON.stringify(response),JSON.stringify(sources),at,row.id);
            this.db.prepare("UPDATE ai_analysis_items SET context_json=? WHERE id=?").run(JSON.stringify(c),row.item_id);
          }
          this.db.prepare("INSERT INTO ai_review_decisions(result_id,decision,decision_json,created_at) VALUES(?,'edited',?,?)").run(row.id,JSON.stringify({mode:q.mode,version:validationVersion,match:m?.id,recovered:q.mode==='recover'?changes:[]}),at);
        }
      }
      return {version:validationVersion,token,preview,count:plans.length};
    })();
  }
}
