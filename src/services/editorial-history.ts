import Database from 'better-sqlite3';
import {createHash,randomUUID} from 'node:crypto';
import {z} from 'zod';

export const digest=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
type DB=Database.Database;
const tables=['media','episode_match_candidates','metadata_assignments','metadata_scale_values',
  'metadata_characters','metadata_categories','metadata_series_characters','metadata_content_characters',
  'ai_analysis_results','episode_metadata_locks'];
function columns(db:DB,table:string){
  if(!tables.includes(table))throw Error('Registro indisponível.');
  const keep:Record<string,string[]>={media:['id','slug_serie','titulo','sinopse','temporada','episodio','thumb_path'],
    ai_analysis_results:['id','job_id','target_type','target_id','response_json','state','review_note','updated_at','reviewed_at']};
  return (db.pragma('table_info('+table+')') as any[]).map(x=>String(x.name)).filter(x=>!keep[table]||keep[table].includes(x));
}

// Audit only synchronous writes on this connection. Temporary triggers and the
// catalog writes share the caller's transaction. No permanent schema change.
export function recordBatch<T>(db:DB,batch:string,kind:string,write:()=>T,summary:(value:T)=>unknown){
  if(!db.inTransaction||!z.string().uuid().safeParse(batch).success)throw Error('Lote sem transação.');
  const at=Date.now(),triggers:string[]=[];
  for(const table of tables){
    const keys=columns(db,table);
    if(!keys.length)continue;
    const json=(side:string)=>"json_object("+keys.map(k=>"'"+k+"',"+side+"."+k).join(',')+")";
    for(const op of ['UPDATE','INSERT']){
      if(op==='INSERT'&&['media','ai_analysis_results'].includes(table))continue;
      const name='editorial_'+op+'_'+table;
      db.exec(`CREATE TEMP TRIGGER ${name} AFTER ${op} ON main.${table} BEGIN
        INSERT INTO metadata_history(batch_id,target_type,target_id,operation,before_json,after_json,created_at)
        VALUES('${batch}','${table}',NEW.rowid,'editorial_delta',${op==='UPDATE'?json('OLD'):"'null'"},${json('NEW')},${at});
      END`);
      triggers.push(name);
    }
  }
  try{
    const value=write();
    db.prepare("INSERT INTO metadata_history(batch_id,target_type,target_id,operation,before_json,after_json,created_at) VALUES(?,'editorial',?,'editorial_batch','{}',?,?)")
      .run(batch,kind,JSON.stringify(summary(value)),at);
    return value;
  }finally{for(const name of triggers)db.exec('DROP TRIGGER temp.'+name);}
}

export function editorialLog(db:DB,input:unknown){
  const q=z.object({page:z.number().int().nonnegative().default(0),batch:z.string().uuid().optional()}).parse(input);
  const rows=q.batch?db.prepare("SELECT id,after_json,created_at,undone_at FROM metadata_history WHERE batch_id=? AND operation='editorial_report' ORDER BY id LIMIT 26 OFFSET ?").all(q.batch,q.page*25):
    db.prepare("SELECT id,batch_id,target_id,after_json,created_at,undone_at FROM metadata_history WHERE operation='editorial_batch' ORDER BY id DESC LIMIT 26 OFFSET ?").all(q.page*25);
  return {more:rows.length>25,rows:rows.slice(0,25).map((r:any)=>({...r,after_json:undefined,report:JSON.parse(r.after_json)}))};
}
export function recordReport(db:DB,batch:string,id:number,data:unknown){
  db.prepare("INSERT INTO metadata_history(batch_id,target_type,target_id,operation,before_json,after_json,created_at) VALUES(?,'editorial',?,'editorial_report','{}',?,?)").run(batch,String(id),JSON.stringify(data),Date.now());
}
export function recordFailure(db:DB,kind:string){
  if(db.inTransaction)return;
  db.prepare("INSERT INTO metadata_history(batch_id,target_type,target_id,operation,before_json,after_json,created_at,undone_at) VALUES(?,'editorial',?,'editorial_batch','{}',?,?,?)")
    .run(randomUUID(),kind,JSON.stringify({failure:'Operação recusada ou revertida integralmente.'}),Date.now(),Date.now());
}

export function restoreEditorial(db:DB,input:unknown){
  const q=z.object({batch:z.string().uuid(),confirm:z.string().length(64).optional(),page:z.number().int().nonnegative().default(0)}).strict().parse(input);
  const tx=db.transaction(()=>{
    const head=db.prepare("SELECT * FROM metadata_history WHERE batch_id=? AND operation='editorial_batch' AND undone_at IS NULL").get(q.batch) as any;
    if(!head)throw Error('Lote indisponível ou já desfeito.');
    const hash=createHash('sha256').update(q.batch),details:any[]=[];
    const keys=new Map(tables.map(t=>[t,columns(db,t)]));
    let changes=0;
    const sql=`SELECT * FROM metadata_history WHERE batch_id=? AND operation='editorial_delta' AND undone_at IS NULL`;
    const latest=db.prepare(`SELECT target_type,target_id,min(id) first,max(id) last FROM (${sql}) GROUP BY target_type,target_id`);
    const entry=db.prepare('SELECT * FROM metadata_history WHERE id=?');
    for(const rec of latest.iterate(q.batch) as Iterable<any>){
      const r=entry.get(rec.last) as any,orig=entry.get(rec.first) as any;
      const table=r.target_type,cols=keys.get(table);
      if(!cols?.length)throw Error('Estrutura incompatível.');
      const current=db.prepare(`SELECT ${cols.join(',')} FROM ${table} WHERE rowid=?`).get(r.target_id) as any;
      const before=JSON.parse(orig.before_json),after=JSON.parse(r.after_json);
      if(!current||cols.some(c=>current[c]!==after[c]))throw Error('Há alterações posteriores. Lote preservado.');
      if(table==='ai_analysis_results'&&!db.prepare('SELECT 1 FROM ai_visible WHERE id=?').get(r.target_id))throw Error('Restaure as análises antes de desfazer.');
      if(table==='media'&&db.prepare("SELECT 1 FROM episode_metadata_locks WHERE media_id=? AND field_name IN ('title','overview','image','mapping') AND rowid NOT IN (SELECT CAST(target_id AS INTEGER) FROM metadata_history WHERE batch_id=? AND target_type='episode_metadata_locks')").get(r.target_id,q.batch))throw Error('Metadados protegidos posteriormente.');
      if(table==='episode_match_candidates'&&db.prepare("SELECT 1 FROM episode_metadata_locks WHERE media_id=? AND field_name='mapping'").get(current.media_id))throw Error('Associação bloqueada.');
      if(!before&&['metadata_categories','metadata_characters'].includes(table)){
        const category=table==='metadata_categories';
        const deps=category?[['metadata_assignments','category_id'],['metadata_exceptions','category_id'],['metadata_synonyms','category_id'],['metadata_categories','parent_id']]:
          [['metadata_content_characters','character_id'],['metadata_series_characters','character_id'],['metadata_character_synonyms','character_id']];
        for(const [dep,col] of deps)if(db.prepare(`SELECT 1 FROM ${dep} WHERE ${col}=? AND rowid NOT IN
          (SELECT CAST(target_id AS INTEGER) FROM metadata_history WHERE batch_id=? AND target_type=? AND before_json='null')`).get(current.id,q.batch,dep))throw Error('Entidade utilizada depois do lote. Alterações preservadas.');
      }
      hash.update(JSON.stringify([r.id,orig.id,current]));
      if(Math.floor(changes++/25)===q.page){
        const fields=cols.filter(c=>current[c]!==before?.[c]&&['titulo','sinopse','name','state','value','status','role','thumb_path'].includes(c));
        details.push({table,id:r.target_id,fields:fields.map(c=>({field:c,current:current[c],previous:before?.[c]??null}))});
      }
    }
    const token=hash.digest('hex'),count=JSON.parse(head.after_json).affected||changes;
    if(q.confirm){
      if(token!==q.confirm||!changes)throw Error('Prévia de restauração alterada.');
      let cursor=Number.MAX_SAFE_INTEGER;
      const stmt=db.prepare(sql+' AND id<? ORDER BY id DESC LIMIT 32');
      for(;;){
        const rows=stmt.all(q.batch,cursor) as any[];
        if(!rows.length)break;
        for(const r of rows){
          cursor=r.id;
          const table=r.target_type,cols=keys.get(table)!;
          const before=JSON.parse(r.before_json),after=JSON.parse(r.after_json);
          if(before===null)db.prepare(`DELETE FROM ${table} WHERE rowid=?`).run(r.target_id);
          else{
            const altered=cols.filter(k=>after[k]!==before[k]);
            if(altered.length)db.prepare(`UPDATE ${table} SET ${altered.map(k=>k+'=?').join(',')} WHERE rowid=?`).run(...altered.map(k=>before[k]),r.target_id);
          }
          if(table==='ai_analysis_results'&&before){
            db.prepare("INSERT INTO ai_review_decisions(result_id,decision,decision_json,created_at) VALUES(?,'undone',?,?)").run(before.id,JSON.stringify({batch:q.batch}),Date.now());
          }
        }
      }
      db.prepare("UPDATE ai_review_applications SET undone_at=? WHERE batch_id=? AND undone_at IS NULL").run(Date.now(),q.batch);
      db.prepare("UPDATE metadata_history SET undone_at=? WHERE batch_id=? AND operation LIKE 'editorial_%'").run(Date.now(),q.batch);
      db.prepare(`UPDATE metadata_target_versions SET version=version+1 WHERE (target_type,target_id) IN
        (SELECT target_type,target_id FROM ai_review_applications WHERE batch_id=?)`).run(q.batch);
      db.prepare("UPDATE episode_metadata_history SET undone_at=? WHERE json_extract(after_json,'$.editorialBatch')=? AND undone_at IS NULL").run(Date.now(),q.batch);
    }
    return {count,changes,token,details};
  });
  return q.confirm?tx.immediate():tx();
}
