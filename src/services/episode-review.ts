import {createHash} from 'node:crypto';
import Database from 'better-sqlite3';
import { MatchProposal, EpisodeMatcher } from './tmdb-service';

export type ApplyField = 'title'|'overview'|'season'|'episode'|'image';
export type MatchRow = { id:number; media_id:number; catalog_episode_id:number|null; status:string; source:string; locked:number; [key:string]:unknown };
export type StoredMatchProposal = MatchProposal & {id:number};

export class EpisodeReviewService {
    private matcher: EpisodeMatcher;
    constructor(private readonly db:Database.Database,private readonly now:()=>number=Date.now){this.matcher=new EpisodeMatcher(db,now);}

    preview(slug:string,limit=2000):StoredMatchProposal[]{const proposals=this.matcher.preview(slug,limit);this.matcher.store(proposals);return proposals.map(item=>{
        const row=item.catalogEpisodeId===null?this.db.prepare('SELECT id FROM episode_match_candidates WHERE media_id=? AND catalog_episode_id IS NULL AND association_order=? ORDER BY id DESC LIMIT 1').get(item.mediaId,item.associationOrder):
            this.db.prepare('SELECT id FROM episode_match_candidates WHERE media_id=? AND catalog_episode_id=? AND association_order=?').get(item.mediaId,item.catalogEpisodeId,item.associationOrder);
        return {...item,id:Number((row as any)?.id)};
    });}

    storedOverviews(slug:string,season?:number,confirm?:string){
        const tx=this.db.transaction(()=>{
            const rows=this.db.prepare(`SELECT m.id,m.titulo,m.temporada,m.episodio,m.sinopse,
                    c.id candidate,t.id catalog,trim(t.overview) overview
                FROM media m JOIN tmdb_series_links l ON l.slug_serie=m.slug_serie
                JOIN episode_match_candidates c ON c.media_id=m.id
                JOIN tmdb_episode_catalog t ON t.id=c.catalog_episode_id AND t.tmdb_series_id=l.tmdb_series_id
                WHERE m.slug_serie=? AND (? IS NULL OR m.temporada=?)
                AND c.status IN ('manual','confirmed') AND c.locked=0 AND c.association_order=0
                AND trim(coalesce(m.sinopse,''))='' AND trim(t.overview)<>''
                AND NOT EXISTS(SELECT 1 FROM episode_metadata_locks WHERE media_id=m.id AND field_name IN ('overview','mapping'))
                AND NOT EXISTS(SELECT 1 FROM episode_match_candidates b WHERE b.id<>c.id
                    AND ((b.media_id=m.id AND (b.locked=1 OR b.status IN ('manual','confirmed','blocked') OR b.association_order>0))
                    OR (b.catalog_episode_id=t.id AND b.status IN ('manual','confirmed'))))
                ORDER BY m.id LIMIT 100`).all(slug,season??null,season??null) as any[];
            const token=createHash('sha256').update(JSON.stringify([slug,season,rows])).digest('hex');
            if(confirm!==undefined){
                if(!rows.length||confirm!==token)throw Error('Sinopses ou correspondências alteradas. Confira a prévia novamente.');
                const save=this.db.prepare('UPDATE media SET sinopse=? WHERE id=?');
                const history=this.db.prepare(`INSERT INTO episode_metadata_history(media_id,candidate_id,operation,before_json,after_json,created_at)
                    VALUES(?,?,'stored_overview',?,?,?)`);
                for(const r of rows){
                    save.run(r.overview,r.id);
                    history.run(r.id,r.candidate,JSON.stringify({sinopse:r.sinopse}),JSON.stringify({sinopse:r.overview,catalog:r.catalog}),this.now());
                }
            }
            return {token,rows};
        });
        return confirm===undefined?tx():tx.immediate();
    }

    approve(candidateId:number,fields:ApplyField[]=[]):void{
        const tx=this.db.transaction(()=>{
            const match=this.db.prepare('SELECT * FROM episode_match_candidates WHERE id=?').get(candidateId) as MatchRow|undefined;
            if(!match)throw new Error('Candidate not found');if(match.locked||match.status==='blocked')throw new Error('Candidate is locked');
            if(!match.catalog_episode_id)throw new Error('Candidate has no catalog episode');
            const media=this.db.prepare('SELECT id,titulo,sinopse,temporada,episodio,thumb_path FROM media WHERE id=?').get(match.media_id) as any;
            const catalog=this.db.prepare('SELECT * FROM tmdb_episode_catalog WHERE id=?').get(match.catalog_episode_id) as any;
            if(!media||!catalog)throw new Error('Media or catalog episode is unavailable');
            const before={media:{titulo:media.titulo,sinopse:media.sinopse,temporada:media.temporada,episodio:media.episodio,thumb_path:media.thumb_path},match:{status:match.status,source:match.source,locked:match.locked}};
            const updates:Record<string,unknown>={};
            const locked=(field:string)=>Boolean(this.db.prepare('SELECT 1 FROM episode_metadata_locks WHERE media_id=? AND field_name=?').get(media.id,field));
            for(const field of new Set(fields)){
                if(locked(field))throw new Error(`Metadata field ${field} is manually locked`);
                if(field==='title'&&catalog.name)updates.titulo=catalog.name;
                if(field==='overview'&&catalog.overview)updates.sinopse=catalog.overview;
                if(field==='season')updates.temporada=catalog.season_number;
                if(field==='episode')updates.episodio=catalog.episode_number;
                if(field==='image'&&catalog.still_path)updates.thumb_path=catalog.still_path;
            }
            if(Object.keys(updates).length){const sets=Object.keys(updates).map(key=>`${key}=?`).join(',');this.db.prepare(`UPDATE media SET ${sets} WHERE id=?`).run(...Object.values(updates),media.id);}
            this.db.prepare("UPDATE episode_match_candidates SET status='confirmed',updated_at=? WHERE id=?").run(this.now(),candidateId);
            const after=this.db.prepare('SELECT titulo,sinopse,temporada,episodio,thumb_path FROM media WHERE id=?').get(media.id);
            this.db.prepare('INSERT INTO episode_metadata_history(media_id,candidate_id,operation,before_json,after_json,created_at) VALUES(?,?,?,?,?,?)')
                .run(media.id,candidateId,'approve',JSON.stringify(before),JSON.stringify({media:after,match:{status:'confirmed'}}),this.now());
        });tx();
    }

    reject(candidateId:number):void{const tx=this.db.transaction(()=>{const row=this.db.prepare('SELECT * FROM episode_match_candidates WHERE id=?').get(candidateId) as any;if(!row||row.locked||['confirmed','manual','blocked'].includes(row.status))throw new Error('Candidate is missing, confirmed, or locked');
        this.db.prepare('INSERT INTO episode_metadata_history(media_id,candidate_id,operation,before_json,after_json,created_at) VALUES(?,?,?,?,?,?)').run(row.media_id,candidateId,'reject',JSON.stringify({match:{status:row.status,source:row.source,locked:row.locked}}),JSON.stringify({match:{status:'rejected'}}),this.now());
        this.db.prepare("UPDATE episode_match_candidates SET status='rejected',updated_at=? WHERE id=?").run(this.now(),candidateId);});tx();}

    manualAssociate(mediaId:number,catalogEpisodeIds:number[],segmentLabels:string[]=[]):number[]{
        if(!catalogEpisodeIds.length||catalogEpisodeIds.length>20)throw new Error('Select between 1 and 20 catalog episodes');
        const tx=this.db.transaction(()=>{
            const media=this.db.prepare('SELECT id,slug_serie FROM media WHERE id=?').get(mediaId) as any;if(!media)throw new Error('Media not found');
            const link=this.db.prepare('SELECT tmdb_series_id FROM tmdb_series_links WHERE slug_serie=?').get(media.slug_serie) as any;if(!link)throw new Error('Media series has no TMDB link');
            if(this.db.prepare("SELECT 1 FROM episode_metadata_locks WHERE media_id=? AND field_name='mapping'").get(mediaId))throw new Error('Mapping is manually locked');
            const ids:number[]=[];
            for(let order=0;order<catalogEpisodeIds.length;order++){
                const catalogId=catalogEpisodeIds[order]!;const catalog=this.db.prepare('SELECT tmdb_series_id FROM tmdb_episode_catalog WHERE id=?').get(catalogId) as any;if(!catalog)throw new Error(`Catalog episode ${catalogId} not found`);if(Number(catalog.tmdb_series_id)!==Number(link.tmdb_series_id))throw new Error(`Catalog episode ${catalogId} belongs to a different series`);
                const prior=this.db.prepare('SELECT * FROM episode_match_candidates WHERE media_id=? AND association_order=? AND locked=0').get(mediaId,order) as any;
                const before={candidate:prior||null};
                if(prior)this.db.prepare("UPDATE episode_match_candidates SET catalog_episode_id=?,segment_label=?,status='manual',source='user',evidence_json=?,reason=?,updated_at=? WHERE id=?")
                    .run(catalogId,segmentLabels[order]||null,JSON.stringify(['administrator selected catalog episode']),'Manual association; file remains a single physical media record.',this.now(),prior.id);
                else this.db.prepare("INSERT INTO episode_match_candidates(media_id,catalog_episode_id,association_order,segment_label,status,source,evidence_json,reason,created_at,updated_at) VALUES(?,?,?,?,'manual','user',?,?,?,?)")
                    .run(mediaId,catalogId,order,segmentLabels[order]||null,JSON.stringify(['administrator selected catalog episode']),'Manual association; file remains a single physical media record.',this.now(),this.now());
                const inserted=this.db.prepare('SELECT last_insert_rowid() AS id').get() as any;
                const id=prior?.id||Number(inserted.id);ids.push(id);
                this.db.prepare('INSERT INTO episode_metadata_history(media_id,candidate_id,operation,before_json,after_json,created_at) VALUES(?,?,?,?,?,?)')
                    .run(mediaId,id,'manual_association',JSON.stringify(before),JSON.stringify({catalogEpisodeId:catalogId,order,segmentLabel:segmentLabels[order]||null}),this.now());
            }
            this.db.prepare("UPDATE episode_match_candidates SET status='rejected',updated_at=? WHERE media_id=? AND association_order>=? AND status NOT IN ('manual','confirmed','blocked') AND locked=0").run(this.now(),mediaId,catalogEpisodeIds.length);
            return ids;
        });return tx();
    }

    shift(slug:string,amount:number,season?:number):number{
        if(!Number.isInteger(amount)||Math.abs(amount)>100)throw new Error('Invalid shift amount');
        const rows=this.db.prepare(`SELECT id,temporada,episodio,titulo,sinopse,thumb_path FROM media WHERE slug_serie=? AND episodio IS NOT NULL${season===undefined?'':' AND temporada=?'}`).all(...(season===undefined?[slug]:[slug,season])) as any[];
        const tx=this.db.transaction(()=>{let changed=0;for(const row of rows){if(this.db.prepare("SELECT 1 FROM episode_metadata_locks WHERE media_id=? AND field_name IN ('episode','mapping') LIMIT 1").get(row.id))continue;
            const before={media:row};this.db.prepare('UPDATE media SET episodio=? WHERE id=?').run(row.episodio+amount,row.id);const after={...row,episodio:row.episodio+amount};
            this.db.prepare('INSERT INTO episode_metadata_history(media_id,operation,before_json,after_json,created_at) VALUES(?,?,?,?,?)').run(row.id,'shift',JSON.stringify(before),JSON.stringify({media:after}),this.now());changed++;}return changed;});return tx();
    }

    setSeason(slug:string,fromSeason:number|null,toSeason:number):number{
        if(!Number.isInteger(toSeason)||toSeason<0)throw new Error('Invalid target season');
        const rows=this.db.prepare(`SELECT id,temporada,episodio,titulo,sinopse,thumb_path FROM media WHERE slug_serie=? ${fromSeason===null?'':'AND temporada=?'}`).all(...(fromSeason===null?[slug]:[slug,fromSeason])) as any[];
        const tx=this.db.transaction(()=>{let changed=0;for(const row of rows){if(this.db.prepare("SELECT 1 FROM episode_metadata_locks WHERE media_id=? AND field_name IN ('season','mapping') LIMIT 1").get(row.id))continue;
            this.db.prepare('UPDATE media SET temporada=? WHERE id=?').run(toSeason,row.id);this.db.prepare('INSERT INTO episode_metadata_history(media_id,operation,before_json,after_json,created_at) VALUES(?,?,?,?,?)').run(row.id,'set_season',JSON.stringify({media:row}),JSON.stringify({media:{...row,temporada:toSeason}}),this.now());changed++;}return changed;});return tx();
    }

    setOrder(slug:string,orderName:string,catalogEpisodeIds:number[],startIndex=0):void{
        if(!/^[a-z0-9_-]{1,40}$/i.test(orderName)||catalogEpisodeIds.length===0||!Number.isInteger(startIndex)||startIndex<0||startIndex>1)throw new Error('Invalid order name, start index or empty order');
        const unique=new Set(catalogEpisodeIds);if(unique.size!==catalogEpisodeIds.length)throw new Error('Episode order contains duplicates');
        const tx=this.db.transaction(()=>{const link=this.db.prepare('SELECT tmdb_series_id FROM tmdb_series_links WHERE slug_serie=?').get(slug) as any;if(!link)throw new Error('Series has no TMDB link');for(const id of catalogEpisodeIds){const catalog=this.db.prepare('SELECT tmdb_series_id FROM tmdb_episode_catalog WHERE id=?').get(id) as any;if(!catalog)throw new Error(`Catalog episode ${id} not found`);if(Number(catalog.tmdb_series_id)!==Number(link.tmdb_series_id))throw new Error(`Catalog episode ${id} belongs to a different series`);}
            const beforeOrder=this.db.prepare('SELECT order_name,order_index,catalog_episode_id,source FROM tmdb_episode_order WHERE slug_serie=? ORDER BY order_name,order_index').all(slug) as any[];
            const defaultOrderName=(this.db.prepare('SELECT default_order_name FROM tmdb_series_links WHERE slug_serie=?').get(slug) as any).default_order_name;
            this.db.prepare('DELETE FROM tmdb_episode_order WHERE slug_serie=? AND order_name=?').run(slug,orderName);
            const add=this.db.prepare('INSERT INTO tmdb_episode_order(slug_serie,order_name,order_index,catalog_episode_id,source) VALUES(?,?,?,?,?)');
            catalogEpisodeIds.forEach((id,index)=>add.run(slug,orderName,index+startIndex,id,'user'));
            this.db.prepare('UPDATE tmdb_series_links SET default_order_name=?,updated_at=? WHERE slug_serie=?').run(orderName,this.now(),slug);
            const media=this.db.prepare('SELECT id FROM media WHERE slug_serie=? ORDER BY id LIMIT 1').get(slug) as any;
            if(media)this.db.prepare('INSERT INTO episode_metadata_history(media_id,operation,before_json,after_json,created_at) VALUES(?,?,?,?,?)').run(media.id,'reorder',JSON.stringify({order:beforeOrder,defaultOrderName}),JSON.stringify({orderName,catalogEpisodeIds,startIndex}),this.now());
        });tx();
    }

    lockField(mediaId:number,field:'title'|'overview'|'season'|'episode'|'image'|'mapping',reason='manual correction'):void{
        this.db.prepare('INSERT INTO episode_metadata_locks(media_id,field_name,reason,locked_at) VALUES(?,?,?,?) ON CONFLICT(media_id,field_name) DO UPDATE SET reason=excluded.reason,locked_at=excluded.locked_at').run(mediaId,field,reason,this.now());
        if(field==='mapping'){const rows=this.db.prepare('SELECT id,status,source FROM episode_match_candidates WHERE media_id=? AND locked=0').all(mediaId) as any[];for(const row of rows)this.db.prepare("UPDATE episode_match_candidates SET locked=1,previous_json=?,status='blocked',updated_at=? WHERE id=?").run(JSON.stringify({status:row.status,source:row.source}),this.now(),row.id);}
    }

    unlockField(mediaId:number,field:'title'|'overview'|'season'|'episode'|'image'|'mapping'):void{
        this.db.prepare('DELETE FROM episode_metadata_locks WHERE media_id=? AND field_name=?').run(mediaId,field);
        if(field==='mapping'){const rows=this.db.prepare("SELECT id,previous_json FROM episode_match_candidates WHERE media_id=? AND locked=1 AND status='blocked'").all(mediaId) as any[];for(const row of rows){let prior:any={status:'suggested',source:'scanner'};try{prior=JSON.parse(row.previous_json||'{}');}catch{}this.db.prepare('UPDATE episode_match_candidates SET locked=0,previous_json=NULL,status=?,source=?,updated_at=? WHERE id=?').run(prior.status||'suggested',prior.source||'scanner',this.now(),row.id);}}
    }

    correctMetadata(mediaId:number,patch:{title?:string;overview?:string;season?:number|null;episode?:number|null;image?:string|null}):number{
        const media=this.db.prepare('SELECT id,slug_serie,titulo,sinopse,temporada,episodio,thumb_path FROM media WHERE id=?').get(mediaId) as any;
        if(!media)throw new Error('Media not found');const updates:Record<string,unknown>={};
        if(patch.title!==undefined)updates.titulo=patch.title;
        if(patch.overview!==undefined)updates.sinopse=patch.overview;
        if(patch.season!==undefined)updates.temporada=patch.season;
        if(patch.episode!==undefined)updates.episodio=patch.episode;
        if(patch.image!==undefined)updates.thumb_path=patch.image;
        if(!Object.keys(updates).length)throw new Error('No metadata fields supplied');
        const tx=this.db.transaction(()=>{
            const fields:Record<string,string>={titulo:'title',sinopse:'overview',temporada:'season',episodio:'episode',thumb_path:'image'};
            for(const key of Object.keys(updates))if(this.db.prepare('SELECT 1 FROM episode_metadata_locks WHERE media_id=? AND field_name=?').get(mediaId,fields[key]))throw new Error(`Metadata field ${fields[key]} is manually locked`);
            const priorLocks:Record<string,unknown>={};
            for(const key of Object.keys(updates))priorLocks[fields[key]!]=this.db.prepare('SELECT reason,locked_at FROM episode_metadata_locks WHERE media_id=? AND field_name=?').get(mediaId,fields[key]!)||null;
            const before={media:{titulo:media.titulo,sinopse:media.sinopse,temporada:media.temporada,episodio:media.episodio,thumb_path:media.thumb_path},locks:priorLocks};
            const sets=Object.keys(updates).map(key=>`${key}=?`).join(',');this.db.prepare(`UPDATE media SET ${sets} WHERE id=?`).run(...Object.values(updates),mediaId);
            const lock=this.db.prepare('INSERT INTO episode_metadata_locks(media_id,field_name,reason,locked_at) VALUES(?,?,?,?) ON CONFLICT(media_id,field_name) DO UPDATE SET reason=excluded.reason,locked_at=excluded.locked_at');
            for(const key of Object.keys(updates))lock.run(mediaId,fields[key],'manual metadata correction',this.now());
            let candidate=this.db.prepare('SELECT * FROM episode_match_candidates WHERE media_id=? AND catalog_episode_id IS NULL AND association_order=0 AND locked=0 ORDER BY id DESC LIMIT 1').get(mediaId) as any;
            const previousCandidate=candidate||null;
            if(candidate)this.db.prepare("UPDATE episode_match_candidates SET status='manual',source='user',evidence_json=?,reason=?,updated_at=? WHERE id=?").run(JSON.stringify(['administrator corrected metadata']),'Manual metadata correction.',this.now(),candidate.id);
            else{this.db.prepare("INSERT INTO episode_match_candidates(media_id,catalog_episode_id,association_order,status,source,evidence_json,reason,created_at,updated_at) VALUES(?,NULL,0,'manual','user',?,?,?,?)").run(mediaId,JSON.stringify(['administrator corrected metadata']), 'Manual metadata correction.',this.now(),this.now());candidate=this.db.prepare('SELECT last_insert_rowid() AS id').get();}
            const after=this.db.prepare('SELECT titulo,sinopse,temporada,episodio,thumb_path FROM media WHERE id=?').get(mediaId);
            this.db.prepare('INSERT INTO episode_metadata_history(media_id,candidate_id,operation,before_json,after_json,created_at) VALUES(?,?,?,?,?,?)').run(mediaId,candidate.id,'manual_correction',JSON.stringify({...before,candidate:previousCandidate}),JSON.stringify({media:after}),this.now());
            return Number(candidate.id);
        });return tx();
    }

    undo(candidateId:number):void{
        const history=this.db.prepare('SELECT id FROM episode_metadata_history WHERE candidate_id=? AND undone_at IS NULL ORDER BY id DESC LIMIT 1').get(candidateId) as any;
        if(!history)throw new Error('No reversible history found');this.undoHistory(Number(history.id));
    }

    undoHistory(historyId:number):void{
        const tx=this.db.transaction(()=>{
            const history=this.db.prepare('SELECT * FROM episode_metadata_history WHERE id=? AND undone_at IS NULL').get(historyId) as any;
            if(!history)throw new Error('No reversible history found');const before=JSON.parse(history.before_json);
            if(history.operation==='stored_overview'){
                const restore=this.db.prepare(`UPDATE media SET sinopse=? WHERE id=? AND sinopse=?
                    AND NOT EXISTS(SELECT 1 FROM episode_metadata_locks WHERE media_id=media.id AND field_name='overview')`);
                if(!restore.run(before.sinopse,history.media_id,JSON.parse(history.after_json).sinopse).changes)throw Error('Sinopse protegida ou alterada.');
            }
            if(before.media){const m=before.media;this.db.prepare('UPDATE media SET titulo=?,sinopse=?,temporada=?,episodio=?,thumb_path=? WHERE id=?').run(m.titulo,m.sinopse,m.temporada,m.episodio,m.thumb_path,history.media_id);}
            if(before.locks&&before.media){
                for(const field of Object.keys(before.locks as object)){const prior=(before.locks as Record<string,any>)[field];
                    if(prior)this.db.prepare('INSERT INTO episode_metadata_locks(media_id,field_name,reason,locked_at) VALUES(?,?,?,?) ON CONFLICT(media_id,field_name) DO UPDATE SET reason=excluded.reason,locked_at=excluded.locked_at').run(history.media_id,field,prior.reason,prior.locked_at);
                    else this.db.prepare('DELETE FROM episode_metadata_locks WHERE media_id=? AND field_name=?').run(history.media_id,field);
                }}
            if(before.order){const orderRows=before.order as any[];
                const slug=(this.db.prepare('SELECT slug_serie FROM media WHERE id=?').get(history.media_id) as any).slug_serie;this.db.prepare('DELETE FROM tmdb_episode_order WHERE slug_serie=?').run(slug);
                const add=this.db.prepare('INSERT INTO tmdb_episode_order(slug_serie,order_name,order_index,catalog_episode_id,source) VALUES(?,?,?,?,?)');
                for(const row of orderRows)add.run(slug,row.order_name,row.order_index,row.catalog_episode_id,row.source||'user');
                const priorName=(before.defaultOrderName as string|undefined)||'season';
                this.db.prepare('UPDATE tmdb_series_links SET default_order_name=?,updated_at=? WHERE slug_serie=?').run(priorName,this.now(),slug);}
            if(before.match)this.db.prepare('UPDATE episode_match_candidates SET status=?,source=?,locked=?,updated_at=? WHERE id=?').run(before.match.status,before.match.source,before.match.locked,this.now(),history.candidate_id);
            if(Object.prototype.hasOwnProperty.call(before,'candidate')){
                if(before.candidate)this.db.prepare('UPDATE episode_match_candidates SET catalog_episode_id=?,segment_label=?,status=?,source=?,updated_at=? WHERE id=?').run(before.candidate.catalog_episode_id,before.candidate.segment_label,before.candidate.status,before.candidate.source,this.now(),history.candidate_id);
                else this.db.prepare('DELETE FROM episode_match_candidates WHERE id=?').run(history.candidate_id);
            }
            this.db.prepare('UPDATE episode_metadata_history SET undone_at=? WHERE id=?').run(this.now(),history.id);
        });tx();
    }
}
