import {Entities,choice} from './editorial-entities';
import {scopeSchema,libraryQuery,catalogFields,saveFields,Field} from './episode-editorial';
import {recordBatch,recordReport} from './editorial-history';
import Database from 'better-sqlite3';
import {z} from 'zod';
import {createHash,randomUUID} from 'node:crypto';
import {CategorizationService,MetadataTarget} from './categorization';

const id=z.number().int().positive();
const selection=z.object({
  action:z.enum(['approve','reject','ignore']),scope:scopeSchema.optional(),
  options:z.object({
    groups:z.array(z.enum(['suggestions','intensities','characters','new_characters','new_categories','overview','title','image','mapping'])),
    high:z.boolean().default(false), grounded:z.boolean().default(false), absent:z.boolean().default(true),
    authorized:z.boolean().default(false), choices:z.record(z.string(),choice).default({}),
    drafts:z.record(z.string(),id).default({}), edits:z.record(z.string(),z.string().trim().min(1).max(4000)).default({})
  }).strict().optional(), filters:z.record(z.string(),z.unknown()).optional(),
  ids:z.array(id).min(1).optional(), exclude:z.array(id).default([]),
  omit:z.record(z.string(),z.array(z.string().max(100)).max(100)).default({}),
  page:z.number().int().nonnegative().default(0), confirm:z.string().length(64).optional()
}).strict().refine(x=>[x.filters,x.ids,x.scope].filter(Boolean).length===1);
const groups=['suggestions','intensities','characters','new_categories','new_characters'];
export const proposalKey=(g:string,x:any)=>g==='suggestions'?'c'+x.category_id:g==='characters'?'p'+x.character_id:'s'+x.dimension_key;
export function decisions(db:Database.Database,id:number,v:any){
  // Old category decisions used only the index. Character decisions carry kind.
  for(const row of db.prepare("SELECT decision,decision_json FROM ai_review_decisions WHERE result_id=? ORDER BY id").iterate(id) as Iterable<any>){
    const d=JSON.parse(row.decision_json);
    if(!Number.isInteger(d.index))continue;
    const item=d.kind==='character'?v.new_characters[d.index]:v.new_categories[d.index];
    if(item&&(d.action||row.decision==='rejected'))item.decision=d.action||'reject';
  }
  return v;
}
export function reconcile(db:Database.Database,id:number,now:number,conflict=false){
  const row=db.prepare('SELECT response_json FROM ai_visible WHERE id=?').get(id) as any;
  const v=decisions(db,id,JSON.parse(row.response_json));
  const done=new Set<string>();
  for(const a of db.prepare('SELECT * FROM ai_review_applications WHERE result_id=? AND undone_at IS NULL').iterate(id) as Iterable<any>){
    for(const c of JSON.parse(a.categories_json))done.add('c'+c);
    for(const s of JSON.parse(a.scales_json))done.add('s'+s.dimensionKey);
    for(const p of JSON.parse(a.characters_json))done.add('p'+p);
  }
  for(const g of groups.slice(0,3))for(const x of v[g]){
    if(done.has(proposalKey(g,x)))x.decision='approved';
    else if(x.decision==='approved')delete x.decision;
  }
  const all=groups.flatMap(g=>v[g]);
  const state=conflict?'conflict':all.some(x=>!x.decision)?'pending_review':
    all.some(x=>x.decision!=='reject')?'approved':'rejected';
  db.prepare('UPDATE ai_analysis_results SET response_json=?,state=?,reviewed_at=?,updated_at=? WHERE id=?')
    .run(JSON.stringify(v),state,['conflict','pending_review'].includes(state)?null:now,now,id);
  return state;
}

export function approveBatch(db:Database.Database,cat:CategorizationService,input:unknown,
  query:(filters:any)=>{from:string,params:any[]},validate:(v:any)=>boolean,
  apply:(id:number,data:any,batch:string)=>void,
  dismiss:(id:number,action:string)=>void){
  const q=selection.parse(input);
  const filters=q.filters||{view:'all'};
  if(filters.view==='trash')throw Error('Restaure as análises antes de revisar.');
  if(q.scope&&q.action!=='approve')throw Error('Escolha análises.');
  const opts=q.options||{groups:groups.slice(0,3),high:false,grounded:false,absent:true,choices:{},authorized:false,drafts:{},edits:{}};
  const {from,params}=q.scope?libraryQuery(q.scope):query(filters);
  const excluded=new Set(q.exclude);
  const batch=randomUUID();
  const tx=db.transaction(()=>{
    // A private disk-backed plan bounds memory and freezes exact per-item decisions.
    const plan=new Database('');
    try{
    plan.exec('CREATE TABLE planned (seq INTEGER PRIMARY KEY, data TEXT)');
    const stage=plan.prepare('INSERT INTO planned(data) VALUES(?)');
    const entities=new Entities(db,cat,opts.choices),reserved=new Set<number>();
    const totals:Record<string,number>={episodes:0,series:0,createdCharacters:0,createdCategories:0};
    plan.exec('BEGIN');
    const applied=createHash('sha256');
    const hash=createHash('sha256').update(JSON.stringify([filters,q.ids,q.exclude,q.omit,q.scope,q.action,opts]));
    let total=0,count=0,skipped=0,affected=0,conditional=0;
    const details:any[]=[],reasons:Record<string,number>={};
    // Group by target, with episodes before their parents. Only retain the current
    // target's reserved slots across pages, including multiple analyses of it.
    let last=['','',0],target='',slots=new Map<string,string>();
    const stmt=db.prepare(`SELECT r.*,m.titulo,m.temporada,m.episodio FROM ${from}
      AND (r.target_type,r.target_id,r.id)>(?,?,?)
      AND (? IS NULL OR r.id IN (SELECT value FROM json_each(?)))
      ORDER BY r.target_type,r.target_id,r.id LIMIT 32`);
    const ids=q.ids?JSON.stringify(q.ids):null;
    for(;;){
      const rows=stmt.all(...params,...last,ids,ids) as any[];
      if(!rows.length)break;
      for(const r of rows){
        last=[r.target_type,r.target_id,r.id];
        if(excluded.has(r.id))continue;
        const label=r.titulo||r.series_slug;
        const items:any[]=[];
        function report(name:string,status:string,note='',key='',group='',old:any=null,value:any=null,source?:any){
          if(group&&status==='Aplicar')totals[group]=(totals[group]||0)+1;
          if(status==='Aplicar')count++;
          else {skipped++;reasons[status]=(reasons[status]||0)+1;}
          items.push({name,status,note,key,group,old,value,source});
        }
        const t={type:r.target_type,id:r.target_type==='episode'?Number(r.target_id):r.target_id} as MetadataTarget;
        const key=t.type+'/'+t.id;
        const first=key!==target;
        if(first){totals[t.type==='episode'?'episodes':'series']++;target=key;slots=new Map();}
        let v:any;
        try{v=JSON.parse(r.response_json);}catch{v=null;}
        const extras:any[]=[],fields:Field[]=[];
        const data={categoryIds:[] as number[],characterIds:[] as number[],intensities:[] as any[]};
        hash.update(JSON.stringify([r.id,r.job_id,r.updated_at,r.state,r.response_json,key,label,r.temporada,r.episodio]));
        if(q.action!=='approve'){
          const ok=['pending_review','conflict'].includes(r.state)||q.action==='ignore'&&r.state==='insufficient';
          report(label,ok?'Aplicar':'Estado incompatível',q.action==='reject'?'Rejeitar pendentes':'Ignorar análise','',q.action);
        }
        else if(!['pending_review','conflict'].includes(r.state))report(label,'Estado incompatível');
        else if(!q.scope&&(!validate(v)||v.target_type!==r.target_type||String(v.target_id)!==r.target_id))report(label,'Resposta inválida');
        else if(t.type==='series'&&t.id!==r.series_slug)report(label,'Identificação alterada');
        else if(t.type==='episode'&&!db.prepare('SELECT 1 FROM media WHERE id=? AND slug_serie=?').get(t.id,r.series_slug))report(label,'Identificação alterada');
        else{
          const omitted=new Set(q.omit[String(r.id)]||[]);
          if(first&&t.type==='episode'&&opts.groups.some(g=>['title','image','overview','mapping'].includes(g))){
            const catalog=catalogFields(db,Number(t.id),opts,omitted,reserved);
            hash.update(catalog.version);
            for(const field of catalog.fields){
              const {name,key,old,value,source,reason}=field;
              const status=reason||(opts.high&&key==='mapping'?'Exige confirmação individual':'');
              if(!status)fields.push(field);
              const {text,evidence,...origin}=source||{};
              report(name,status||'Aplicar',origin.name||'',key,key,old,value,origin);
            }
          }
          if(!q.scope){
          decisions(db,r.id,v);
          const current=cat.effectiveCategories(t),scales=cat.scaleValues(t);
          hash.update(JSON.stringify([cat.version(t),current,scales]));
          const mapping=t.type==='episode'?db.prepare("SELECT id,catalog_episode_id,status,locked FROM episode_match_candidates WHERE media_id=? AND status IN ('manual','confirmed','blocked') ORDER BY id").all(t.id) as any[]:[];
          hash.update(JSON.stringify(mapping));
          for(const g of groups)for(const [index,x] of v[g].entries()){
            const k=g.startsWith('new_')?g+index:proposalKey(g,x);
            const skip=omitted.has(k)?'Desmarcada':opts.high&&x.confidence!=='high'?'Confiança abaixo de alta':
              opts.grounded&&x.validation?.label!=='Sugestão fundamentada'?'Sem fundamentação direta':'';
            const label=x.name||x.dimension_key||'Proposta';
            if(x.decision){report(label,x.decision==='reject'?'Rejeitada':x.decision==='approved'?'Aprovada':'Resolvida');continue;}
            if(g.startsWith('new_')){
              const person=g==='new_characters';
              const selected=opts.groups.includes(g);
              const e=entities.plan(r,x,index,person,current,slots,skip||(!selected?'Decisão individual pendente':''));
              if(e.entity){
                extras.push(e.entity);
                if(e.create)totals[person?'createdCharacters':'createdCategories']++;
              }
              report(e.name,e.reason||'Aplicar',x.reason,k,g,null,e.entity?.choice.action==='associate'?'Associar':e.entity?'Criar ou reutilizar':null);
              continue;
            }
            let slot=k, name=label,reason='',old:any=null;
            if(g==='suggestions'){
              const c=db.prepare('SELECT c.name,c.dimension_id,d.multiple FROM metadata_categories c JOIN metadata_dimensions d ON d.id=c.dimension_id WHERE c.id=? AND c.active=1 AND d.active=1').get(x.category_id) as any;
              name=c?.name||'Categoria indisponível';
              old=current.filter((a:any)=>a.dimension_id===c?.dimension_id).map((a:any)=>a.name).join(', ');
              if(!reason&&q.options?.absent&&old&&!current.some((a:any)=>a.id===x.category_id))reason='Dimensão preenchida';
              if(!c)reason='Categoria indisponível';
              else{
                if(!c.multiple)slot='d'+c.dimension_id;
                if(current.some((a:any)=>a.id===x.category_id))reason='Duplicada';
                else if((!c.multiple&&current.some((a:any)=>a.dimension_id===c.dimension_id))||
                  (t.type==='episode'&&db.prepare('SELECT 1 FROM metadata_exceptions WHERE media_id=? AND category_id=?').get(t.id,x.category_id))||
                  db.prepare('SELECT 1 FROM metadata_assignments WHERE target_type=? AND target_id=? AND category_id=?').get(t.type,String(t.id),x.category_id))reason='Conflito';
              }
            }else if(g==='intensities'){
              const d=db.prepare("SELECT name FROM metadata_dimensions WHERE key=? AND active=1 AND kind='scale' AND ? BETWEEN min_value AND max_value").get(x.dimension_key,x.value) as any;
              name=(d?.name||'Escala indisponível')+' '+x.value;
              const prev=scales.find((s:any)=>s.key===x.dimension_key);
              old=prev?.value??null;
              if(!d)reason='Escala indisponível';
              else if(prev)reason=prev.value===x.value?'Duplicada':'Conflito';
            }else{
              const p=db.prepare('SELECT name FROM metadata_characters WHERE id=? AND active=1').get(x.character_id) as any;
              const cast=db.prepare('SELECT 1 FROM metadata_series_characters WHERE slug=? AND character_id=?').get(r.series_slug,x.character_id);
              name=p?.name||'Personagem indisponível';
              if(!p||(!cast&&t.type==='episode'))reason='Conflito de personagem';
              else if(t.type==='series'?cast:db.prepare("SELECT 1 FROM metadata_content_characters WHERE target_type='episode' AND target_id=? AND character_id=?").get(r.target_id,x.character_id))reason='Duplicada';
            }
            const value=g==='intensities'?k+'='+x.value:k;
            if(skip||!opts.groups.includes(g))reason=skip||'Tipo desmarcado';
            if(!reason&&slots.has(slot))reason=slots.get(slot)===value?'Duplicada':'Conflito';
            const uncertain=x.validation?.requiresIdentity&&t.type==='episode'&&!(mapping.length===1&&!mapping[0].locked&&mapping[0].status!=='blocked');
            if(!reason&&uncertain)conditional++;
            report(name,reason||'Aplicar',[uncertain?'Identidade a conferir':'',x.confidence==='low'?'Baixa confiança':'',x.reason].filter(Boolean).join(' · '),k,g,old,x.value??name);
            if(reason)continue;
            slots.set(slot,value);
            if(g==='suggestions')data.categoryIds.push(x.category_id);
            else if(g==='characters')data.characterIds.push(x.character_id);
            else data.intensities.push({dimensionKey:x.dimension_key,value:x.value});
          }
        }
        }
        hash.update(JSON.stringify([items,data,extras,fields]));
        if(q.confirm)stage.run(JSON.stringify({id:r.id,label,target_id:r.target_id,target_type:r.target_type,items,data,extras,fields}));
        if(Math.floor(total++/25)===q.page)details.push({id:r.id,label,items});
        if(items.some(i=>i.status==='Aplicar')){
          applied.update(JSON.stringify([r.id,data]));
          affected++;

        }
      }
    }
    const unavailable=q.ids?new Set(q.ids.filter(i=>!excluded.has(i))).size-total:0;
    if(unavailable>0){
      skipped+=unavailable;
      reasons['Indisponível ou fora da revisão']=unavailable;
    }
    plan.exec('COMMIT');
    const grouped=[...entities.summary.values()];
    hash.update(JSON.stringify(grouped));
    const preview={conditional,totals,grouped,fingerprint:applied.digest('hex'),token:hash.digest('hex'),total,count,affected,skipped,reasons,details,batch:undefined as string|undefined};
    if(!q.confirm)return preview;
    if(q.confirm!==preview.token||!preview.count)throw Error('Seleção alterada ou vazia. Refaça a prévia.');
    return recordBatch(db,batch,q.action,()=>{
      for(const record of plan.prepare('SELECT data FROM planned ORDER BY seq').iterate() as Iterable<any>){
        const row=JSON.parse(record.data),{id,data,extras,fields,items,label}=row;
        recordReport(db,batch,id,{id,label,items});
        if(!items.some((i:any)=>i.status==='Aplicar'))continue;
        if(q.action!=='approve'){dismiss(id,q.action);continue;}
        if(data.categoryIds.length||data.intensities.length||data.characterIds.length)apply(id,data,batch);
        if(extras.length){entities.apply(row,extras,batch);reconcile(db,id,Date.now());}
        if(fields.length)saveFields(db,Number(row.target_id),fields,batch);
      }
    // Record final versions after both episode and parent approvals in this batch.
    db.prepare(`UPDATE ai_review_applications AS a SET metadata_version_after=
      coalesce((SELECT version FROM metadata_target_versions WHERE target_type=a.target_type AND target_id=a.target_id),0)
      + CASE WHEN a.target_type='episode' THEN 1000000*coalesce((SELECT version FROM metadata_target_versions
        WHERE target_type='series' AND target_id=(SELECT slug_serie FROM media WHERE id=CAST(a.target_id AS INTEGER))),0) ELSE 0 END
      WHERE batch_id=?`).run(batch);
    return {...preview,batch};
    },()=>({affected,total,count,skipped,reasons,totals}));
    }finally{plan.close();}
  });
  return q.confirm?tx.immediate():tx();
}
