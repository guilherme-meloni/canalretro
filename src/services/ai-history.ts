import Database from 'better-sqlite3';
import {createHash} from 'node:crypto';
import {z} from 'zod';

const active="('queued','running','paused')";
const failures=`visibility='normal' AND status NOT IN ${active} AND
  (status IN ('failed','interrupted') OR EXISTS(SELECT 1 FROM ai_analysis_items i WHERE i.job_id=j.id AND i.status IN ('unknown','failed')))`;
const pending="('pending_review','conflict')";
export const lengths=['suggestions','intensities','characters','new_categories','new_characters'].map(k=>`(SELECT count(*) FROM json_each(response_json,'$.${k}') p WHERE json_extract(p.value,'$.decision') IS NULL)`);
const count=lengths.join('+');
const received=['suggestions','intensities','characters','new_categories','new_characters'].map(k=>`coalesce(json_array_length(r.response_json,'$.${k}'),0)`).join('+');
const command=z.object({
  action:z.enum(['delete','archive','restore','purge','failures','insufficient','period']),
  kind:z.enum(['job','result']).default('job'),
  ids:z.array(z.number().int().positive()).max(100).default([]),
  from:z.number().int().optional(),to:z.number().int().optional(),
  confirm:z.string().length(64).optional()
}).strict();

export class AIHistory {
  constructor(private db:Database.Database){
    // Keep UI visibility independent from catalog migrations and usage accounting.
    if(!(db.pragma('database_list') as any[]).some(d=>d.name==='review_ui'))
      db.prepare('ATTACH DATABASE ? AS review_ui').run(db.memory?':memory:':db.name+'.reviews.sqlite');
    db.exec(`CREATE TABLE IF NOT EXISTS review_ui.flags(
      kind TEXT, id INTEGER, flag TEXT, PRIMARY KEY(kind,id));
      CREATE TEMP VIEW IF NOT EXISTS ai_visible AS
        SELECT r.* FROM ai_analysis_results r
        LEFT JOIN review_ui.flags f ON f.kind='result' AND f.id=r.id
        LEFT JOIN review_ui.flags j ON j.kind='job' AND j.id=r.job_id
        WHERE f.flag IS NULL AND j.flag IS NULL;
      CREATE TEMP VIEW IF NOT EXISTS ai_history AS
        SELECT j.*,coalesce(f.flag,'normal') visibility FROM ai_analysis_jobs j
        LEFT JOIN review_ui.flags f ON f.kind='job' AND f.id=j.id;`);
  }
  summary(){
    const states=this.db.prepare('SELECT state,count(*) count FROM ai_visible GROUP BY state').all() as any[];
    const metrics=this.db.prepare(`SELECT count(*) pending,coalesce(sum(${count}),0) suggestions,
      coalesce(sum(${lengths[0]}),0) categories,coalesce(sum(${lengths[1]}),0) intensities,
      coalesce(sum(${lengths[3]}),0) newCategories FROM ai_visible WHERE state IN ${pending}`).get() as any;
    const totals=this.db.prepare(`SELECT count(*) jobs, coalesce(sum(status IN ${active}),0) active,
      coalesce(sum(status NOT IN ${active} AND visibility='normal'),0) history,
      coalesce(sum(${failures}),0) failures
      FROM ai_history j WHERE visibility!='deleted'`).get() as any;
    const contents=(this.db.prepare('SELECT count(*) n FROM ai_visible').get() as any).n;
    return {states,...metrics,...totals,contents};
  }
  page(input:unknown){
    const q=z.object({view:z.enum(['history','active','archived','deleted','failed','all']).default('history'),
      limit:z.coerce.number().refine(n=>[10,25,50,100].includes(n)).default(25),
      offset:z.coerce.number().int().min(0).default(0),search:z.string().max(120).default('')}).parse(input);
    const condition={
      history:"visibility='normal' AND status NOT IN "+active,active:"status IN "+active,
      archived:"visibility='archived'",deleted:"visibility='deleted'",
      failed:failures,
      all:"visibility!='deleted'"
    }[q.view];
    const where=condition+" AND (j.series_slug LIKE ? OR CAST(j.id AS TEXT)=?)";
    const args=['%'+q.search+'%',q.search];
    const total=(this.db.prepare('SELECT count(*) n FROM ai_history j WHERE '+where).get(...args) as any).n;
    const jobs=this.db.prepare(`SELECT j.id,j.series_slug,j.status,j.created_at,j.requested,j.visibility,
      (SELECT coalesce(sum(${received}),0) FROM ai_analysis_results r WHERE r.job_id=j.id AND (j.visibility='deleted' OR NOT EXISTS(SELECT 1 FROM review_ui.flags v WHERE v.kind='result' AND v.id=r.id))) suggestions,
      (SELECT coalesce(sum(input_tokens+output_tokens),0) FROM ai_analysis_items i WHERE i.job_id=j.id) tokens
      FROM ai_history j WHERE ${where} ORDER BY j.id DESC LIMIT ? OFFSET ?`).all(...args,q.limit,q.offset) as any[];
    return {jobs,total};
  }
  details(id:number){
    return this.db.prepare(`SELECT target_type,target_id,status,error_code,request_count,input_tokens,output_tokens,
      json_extract(context_json,'$.item.titulo') title,json_extract(context_json,'$.enrichment.checks') checks
      FROM ai_analysis_items WHERE job_id=? ORDER BY id`).all(id);
  }
  change(raw:unknown){
    const x=command.parse(raw);
    return this.db.transaction(()=>{
      if(x.action==='purge'&&!this.db.pragma('foreign_keys',{simple:true}))throw Error('Integridade SQLite desabilitada.');
      const result=x.kind==='result'||x.action==='insufficient';
      const kind=result?'result':'job';
      const generic=['period','failures','insufficient'].includes(x.action);
      if(result&&['period','archive','failures'].includes(x.action))throw Error('Operação incompatível.');
      let where='v.id IN (SELECT value FROM json_each(?))',args:any[]=[JSON.stringify(x.ids)];
      if(generic){
        args=[];
        if(x.action==='period'){
          if(!x.from||!x.to||x.from>x.to)throw Error('Informe o intervalo completo.');
          where='v.created_at BETWEEN ? AND ?';args=[x.from,x.to];
        }else where=x.action==='failures'?"v.status='failed'":"v.state='insufficient'";
      }
      const rows=this.db.prepare(`SELECT v.id,j.id job,j.status,j.visibility,
        ${result?"v.state state,coalesce(f.flag,'normal') flag":"'' state,j.visibility flag"},
        (SELECT count(*) FROM ai_analysis_results r WHERE ${result?'r.id=v.id':'r.job_id=j.id'}) amount,
        (SELECT count(*) FROM ai_analysis_results r WHERE ${result?'r.id=v.id':'r.job_id=j.id'} AND r.state IN ${pending}) pending,
        EXISTS(SELECT 1 FROM ai_analysis_results r WHERE ${result?'r.id=v.id':'r.job_id=j.id'}
         AND (r.state IN ('approved','conflict') OR EXISTS(SELECT 1 FROM ai_review_applications a WHERE a.result_id=r.id)
         OR EXISTS(SELECT 1 FROM ai_review_decisions d WHERE d.result_id=r.id))) protected
        FROM ${result?"ai_analysis_results v JOIN ai_history j ON j.id=v.job_id LEFT JOIN review_ui.flags f ON f.kind='result' AND f.id=v.id":"ai_analysis_jobs v JOIN ai_history j ON j.id=v.id"}
        WHERE ${where} ORDER BY v.id`).all(...args) as any[];
      const eligible=rows.filter(r=>{
        if(['queued','running','paused'].includes(r.status)||this.db.prepare("SELECT 1 FROM ai_analysis_items WHERE job_id=? AND status='running'").get(r.job))return false;
        if(result&&r.visibility==='deleted')return false;
        if(x.action==='restore')return r.flag!=='normal';
        if(x.action==='purge')return r.flag==='deleted'&&!r.protected&&!r.pending;
        if(x.action==='archive')return r.flag==='normal'&&['completed','failed','interrupted'].includes(r.status)&&!r.pending;
        return r.flag!=='deleted'&&(!generic||!r.pending);
      });
      if(!eligible.length)throw Error('Nenhum registro elegível. Trabalhos ativos e registros protegidos foram preservados.');
      const token=createHash('sha256').update(JSON.stringify([kind,x.action,eligible])).digest('hex');
      const preview={token,kind,count:eligible.length,results:eligible.reduce((n,r)=>n+r.amount,0),
        pending:eligible.reduce((n,r)=>n+r.pending,0),skipped:rows.length-eligible.length};
      if(!x.confirm)return preview;
      if(token!==x.confirm)throw Error('Os dados mudaram. Confira a prévia novamente.');
      for(const r of eligible){
        if(x.action==='purge'){
          if(!result)this.db.prepare("DELETE FROM review_ui.flags WHERE kind='result' AND id IN (SELECT id FROM ai_analysis_results WHERE job_id=?)").run(r.id);
          this.db.prepare('DELETE FROM '+(result?'ai_analysis_results':'ai_analysis_jobs')+' WHERE id=?').run(r.id);
        }
        if(['restore','purge'].includes(x.action))this.db.prepare('DELETE FROM review_ui.flags WHERE kind=? AND id=?').run(kind,r.id);
        else this.db.prepare('INSERT OR REPLACE INTO review_ui.flags VALUES(?,?,?)').run(kind,r.id,x.action==='archive'?'archived':'deleted');
      }
      if(x.action==='purge'&&(this.db.pragma('foreign_key_check') as any[]).length)throw Error('Falha de integridade. Operação revertida.');
      return preview;
    })();
  }
}
