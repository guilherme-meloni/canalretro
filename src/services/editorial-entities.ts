import Database from 'better-sqlite3';
import {z} from 'zod';
import {normalized} from './ai-quality';
import {digest} from './editorial-history';
import {CategorizationService,MetadataTarget} from './categorization';

export const choice=z.object({action:z.enum(['create','associate']),id:z.number().int().positive().optional(),
  name:z.string().trim().min(1).max(120).optional(),presence:z.boolean().default(false)}).strict();
type Pick=z.infer<typeof choice>;
type Entity={key:string,person:boolean,scope:string,name:string,choice:Pick,canonical:string,index:number};
export class Entities {
  readonly summary=new Map<string,any>();
  private created=new Map<string,number>();
  private names=new Map<string,string>();
  constructor(private db:Database.Database,private cat:CategorizationService,private choices:Record<string,Pick>){}
  plan(row:any,x:any,index:number,person:boolean,current:any[],slots:Map<string,string>,skip:string){
    const scope=person?row.series_slug:x.dimension_key;
    const base=normalized(x.name),key=digest([person,scope,base]);
    const group=this.summary.get(key)||{key,person,scope,name:x.name,count:0,applicable:0};
    const candidates=group.matches||this.matches(person,scope,base);
    group.matches=candidates;
    group.count++;
    this.summary.set(key,group);
    const decision=this.choices[key];
    const name=decision?.name||x.name;
    const canon=normalized(name);
    const matches=canon===base?candidates:this.matches(person,scope,canon);
    let reason=skip;
    if(!reason&&!decision)reason='Decisão individual pendente';
    if(!reason&&(!canon||!base||name.length>120))reason='Nome inválido';
    if(!reason&&decision.action==='create'&&matches.length)reason='Nome ou sinônimo existente';
    const association=decision?.action==='associate';
    if(!reason&&association&&!candidates.some((c:any)=>c.id===decision.id&&c.active))reason='Associação não autorizada';
    const canonical=digest([person,scope,association?decision.id:canon]);
    const slot=association?(person?'p':'c')+decision.id:canonical;
    const id=association?decision.id:undefined;
    if(!reason&&slots.has(slot))reason='Duplicada';
    if(!reason&&!person){
      const dim=this.db.prepare("SELECT id,multiple FROM metadata_dimensions WHERE key=? AND active=1 AND kind='categories'").get(scope) as any;
      if(!dim)reason='Dimensão indisponível';
      else if(id&&current.some(c=>c.id===id))reason='Duplicada';
      else if(id&&(this.db.prepare('SELECT 1 FROM metadata_assignments WHERE target_type=? AND target_id=? AND category_id=?').get(row.target_type,row.target_id,id)||
        row.target_type==='episode'&&this.db.prepare('SELECT 1 FROM metadata_exceptions WHERE media_id=? AND category_id=?').get(row.target_id,id)))reason='Campo protegido';
      else if(!dim.multiple){
        if(current.some(c=>c.dimension_id===dim.id)||slots.has('d'+dim.id))reason='Conflito';
        else slots.set('d'+dim.id,slot);
      }
    }
    if(!reason&&person&&id){
      if(row.target_type==='series'||this.db.prepare("SELECT 1 FROM metadata_content_characters WHERE target_type='episode' AND target_id=? AND character_id=?").get(row.target_id,id))reason='Duplicada';
      else if(!decision.presence&&this.db.prepare("SELECT 1 FROM metadata_history WHERE target_type='episode' AND target_id=? AND operation='editorial_mention' AND undone_at IS NULL AND json_extract(after_json,'$.id')=?").get(row.target_id,id))reason='Duplicada';
    }
    if(reason)return {reason,name,group:key};
    slots.set(slot,slot);
    const create=!association&&!this.names.has(canonical);
    if(!association)this.names.set(canonical,name);
    group.applicable++;
    const entity:Entity={key,person,scope,name,choice:decision,canonical,index};
    return {entity,name,create,group:key,reason:''};
  }
  private matches(person:boolean,scope:string,term:string){
    const rows=this.db.prepare(person?`SELECT c.id,c.name,c.active,c.original_name,s.synonym FROM metadata_characters c
      JOIN metadata_series_characters m ON m.character_id=c.id LEFT JOIN metadata_character_synonyms s ON c.id=s.character_id WHERE m.slug=?`:
      `SELECT c.id,c.name,c.active,s.synonym FROM metadata_categories c JOIN metadata_dimensions d ON c.dimension_id=d.id
       LEFT JOIN metadata_synonyms s ON s.category_id=c.id WHERE d.key=?`).all(scope) as any[];
    const found=new Map<number,any>();
    for(const r of rows)if([r.name,r.synonym,r.original_name].some(v=>v&&normalized(v)===term))
      found.set(r.id,{id:r.id,name:r.name,active:r.active});
    return [...found.values()];
  }
  apply(row:any,changes:Entity[],batch:string){
    const target={type:row.target_type,id:row.target_type==='episode'?Number(row.target_id):row.target_id} as MetadataTarget;
    const v=JSON.parse((this.db.prepare('SELECT response_json FROM ai_visible WHERE id=?').get(row.id) as any).response_json);
    const now=Date.now();
    for(const e of changes){
      let id=e.choice.action==='associate'?e.choice.id:this.created.get(e.canonical);
      if(!id){
        if(e.person){
          id=Number(this.db.prepare('INSERT INTO metadata_characters(key,name,created_at,updated_at) VALUES(?,?,?,?)').run('cast-'+e.canonical,e.name,now,now).lastInsertRowid);
          this.db.prepare('INSERT OR IGNORE INTO metadata_series(slug,name,updated_at) VALUES(?,?,?)').run(e.scope,e.scope,now);
          this.db.prepare("INSERT INTO metadata_series_characters(slug,character_id,role) VALUES(?,?,'cast')").run(e.scope,id);
        }else id=this.cat.saveCategory({dimension:e.scope,name:e.name});
        this.created.set(e.canonical,id);
      }
      if(e.person&&target.type==='episode'){
        if(e.choice.presence)this.db.prepare("INSERT INTO metadata_content_characters(target_type,target_id,character_id,source) VALUES('episode',?,?,'gemini')").run(row.target_id,id);
        else this.db.prepare("INSERT INTO metadata_history(batch_id,target_type,target_id,operation,before_json,after_json,created_at) VALUES(?,'episode',?,'editorial_mention','{}',?,?)").run(batch,row.target_id,JSON.stringify({id,name:e.name}),now);
      }else if(!e.person)this.cat.assign(target,[id],{source:'gemini'});
      const proposal=v[e.person?'new_characters':'new_categories'][e.index];
      proposal.decision=e.choice.action;
      proposal.entityId=id;
      proposal.presence=e.person&&e.choice.presence;
    }
    this.db.prepare('UPDATE ai_analysis_results SET response_json=?,updated_at=? WHERE id=?').run(JSON.stringify(v),now,row.id);
    this.db.prepare("INSERT INTO ai_review_decisions(result_id,decision,decision_json,created_at) VALUES(?,'approved',?,?)").run(row.id,JSON.stringify({batch,changes}),now);
  }
}
