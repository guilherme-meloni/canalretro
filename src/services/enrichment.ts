import {z} from 'zod';
import Database from 'better-sqlite3';
import {createHash} from 'node:crypto';
import {imdbReferences,defaults,Entry,Source,Reader,clean,norm,official,mediaWiki,tvmaze,wikidata} from './source-adapters';
import {readSource,publicEndpoint} from './source-http';
import {TmdbService} from './tmdb-service';

export function searchTitle(title:string){
  return clean(title).replace(/\.\w{2,4}$/i,'').replace(/\[[^\]]+\]|\b(?:ripado por|distribu[ií]do por|release by|web-?dl|blu-?ray|\d{3,4}p|[xh]\.?26[45]|aac)\b.*/gi,' ')
    .replace(/[._]/g,' ').replace(/^.*?\b(?:S\d+E\d+|\d{1,3})\s+[-– ]*(?=\p{L})/iu,'').replace(/[ -]+$/,'').trim();
}
function similarity(a:string,b:string){
  const x=new Set(norm(a).split(' ').filter(Boolean)),y=new Set(norm(b).split(' ').filter(Boolean));
  return 2*[...x].filter(w=>y.has(w)).length/(x.size+y.size||1);
}
export function compare(x:Entry,c:any,names:string[]){
  const ep=c.item;
  const titles=[x.title,x.original||'',...(x.aliases||'').split(', ')];
  const title=Math.max(...names.flatMap(n=>titles.map(t=>similarity(n,t))));
  let score=title*70;
  const differences:string[]=[];
  if(ep){
    if(x.season!=null&&x.season!==ep.temporada)differences.push('Temporada diferente');
    if(x.number!=null&&x.number!==ep.episodio)differences.push('Número diferente');
    if(x.number===ep.episodio||x.absolute===ep.episodio||Number(x.production)===ep.episodio)score+=8;
    if(x.season===ep.temporada)score+=5;
    if(x.minutes&&ep.duracao_segundos){
      const ratio=ep.duracao_segundos/60/x.minutes;
      if(Math.abs(ratio-1)<.16)score+=8;
      if(ratio>1.65||ratio<.62)differences.push('Possível episódio duplo ou segmento');
    }
    score+=similarity(x.summary||'',ep.sinopse||'')*15;
  }else{
    if(x.date&&c.series.year&&x.date.slice(0,4)!==c.series.year){differences.push('Ano diferente');score-=30;}
    if(x.tmdb&&x.tmdb===String(c.series.tmdb_series_id))score=100;
  }
  return {...x,score:Math.round(score),differences};
}
const digest=(x:any)=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
type Match=ReturnType<typeof compare>&{source:string,license:string,language:string,kind:string,at:number};
export class Enrichment {
  store:Database.Database;
  constructor(private db:Database.Database,private read:Reader=readSource,private tmdb?:TmdbService){
    this.store=new Database(db.memory?':memory:':db.name+'.sources.sqlite');
    this.store.exec(`CREATE TABLE IF NOT EXISTS sources(scope TEXT,key TEXT,json TEXT,PRIMARY KEY(scope,key));
      CREATE TABLE IF NOT EXISTS cache(hash TEXT PRIMARY KEY,source TEXT,language TEXT,status TEXT,entries TEXT,at INTEGER,expires INTEGER);
      CREATE TABLE IF NOT EXISTS checks(source TEXT PRIMARY KEY,at INTEGER,status TEXT);
      CREATE TABLE IF NOT EXISTS selections(target TEXT PRIMARY KEY,candidate TEXT);`);
  }
  list(slug=''):Source[]{
    const map=new Map(defaults.map(s=>[s.key,s]));
    for(const row of this.store.prepare("SELECT json FROM sources WHERE scope='' OR scope=? ORDER BY length(scope)").all(slug) as any[]){
      const s=JSON.parse(row.json);map.set(s.key,s);
    }
    return [...map.values()].sort((a,b)=>a.priority-b.priority);
  }
  configure(scope:string,input:unknown){
    const x=z.object({key:z.string().max(80).optional(),enabled:z.boolean(),priority:z.number().int().min(0).max(99),
      endpoint:z.string().max(250).optional(),name:z.string().trim().min(2).max(70).optional(),language:z.string().max(15).optional(),
      license:z.string().trim().min(3).max(140).optional(),format:z.enum(['mediawiki','json']).optional(),authorized:z.boolean().optional()}).strict().parse(input);
    const old=this.list(scope).find(s=>s.key===x.key);
    let source:Source;
    if(old)source={...old,enabled:x.enabled,priority:x.priority};
    else{
      if(!scope||!x.authorized||!x.endpoint||!x.name||!x.license||!x.format)throw Error('Autorização e fonte por série obrigatórias.');
      const url=publicEndpoint(x.endpoint);
      if(url.search||!/^\/[a-zA-Z0-9_./-]+$/.test(url.pathname)||x.format==='mediawiki'&&!url.pathname.endsWith('/api.php'))throw Error('Endpoint inválido.');
      if(/(^|\.)(imdb\.com|amazonaws\.com)$/.test(url.hostname))throw Error('Serviço não disponível.');
      if(this.list(scope).length>=15)throw Error('Limite atingido.');
      source={key:digest([scope,url.href]),endpoint:url.href,name:clean(x.name),license:clean(x.license),
        language:clean(x.language||'en'),kind:x.format==='json'?'oficial':'comunidade',format:x.format,enabled:x.enabled,priority:x.priority};
    }
    this.store.prepare('INSERT OR REPLACE INTO sources VALUES(?,?,?)').run(scope,source.key,JSON.stringify(source));
    return source;
  }
  select(target:string,url:string){
    const last=(this.store.prepare("SELECT json FROM sources WHERE scope=? AND key='matches'").get('@'+target) as any)?.json;
    if(!last||!JSON.parse(last).includes(url))throw Error('Candidato inválido.');
    this.store.prepare('INSERT OR REPLACE INTO selections VALUES(?,?)').run(target,url);
  }
  status(slug=''){
    return this.list(slug).map(s=>({...s,check:this.store.prepare('SELECT * FROM checks WHERE source=?').get(s.key),
      count:(this.store.prepare('SELECT COUNT(*) n FROM cache WHERE source=? AND expires>?').get(s.key,Date.now()) as any).n}));
  }
  private catalog(c:any):Entry[]{
    if(!c.item||!c.series.tmdb_series_id)return [];
    return (this.db.prepare(`SELECT e.*,o.order_index,o.order_name FROM tmdb_episode_catalog e LEFT JOIN tmdb_episode_order o
      ON o.catalog_episode_id=e.id AND o.slug_serie=? WHERE e.tmdb_series_id=?`).all(c.seriesSlug,c.series.tmdb_series_id) as any[]).map(x=>({
      id:String(x.id),title:x.name,original:x.original_name,summary:clean(x.overview),minutes:x.runtime,date:x.air_date,
      number:x.episode_number,season:x.season_number,absolute:x.order_index,production:/prod/i.test(x.order_name)?String(x.order_index):undefined,
      url:'https://www.themoviedb.org/tv/'+Number(x.tmdb_series_id)+'/season/'+Number(x.season_number)+'/episode/'+Number(x.episode_number)}));
  }
  async run(c:any,emit:(message:string)=>void=()=>{},refresh=false,only=''){
    const opts=c.research||{},ep=c.item,series=c.series;
    const title=ep?searchTitle(ep.titulo||ep.filename_label):clean(series.name);
    const segments=title.split(/\s+(?:\/|&|\+)\s+/);
    const names=ep?[title,...segments,ep.confirmed_tmdb?.original_title||title]:[series.name,series.original_name||''];
    const candidates:Match[]=[],checks:any[]=[],facts:any[]=[];
    const target=c.target.type+':'+c.target.id;
    const selected=(this.store.prepare('SELECT candidate FROM selections WHERE target=?').get(target) as any)?.candidate;
    let requests=0;
    const tmdb=this.tmdb||new TmdbService(this.db,undefined,async input=>{
      const u=new URL(input);
      if(u.origin!=='https://api.themoviedb.org')throw Error('Destino inválido');
      requests++;
      try{return Response.json(await readSource(u.href));}
      catch(e){
        const m=e instanceof Error&&e.message.match(/^HTTP (\d{3})$/);
        return new Response(null,{status:m?Number(m[1]):502});
      }
    });
    emit('Consultando catálogo local.');
    const add=(s:Source,rows:Entry[],at:number)=>{
      const ranked=rows.map(x=>({...compare(x,c,names),source:s.name,kind:s.kind,at,license:s.license,language:s.language}))
        .filter(x=>x.score>=30||x.url===selected||ep&&x.summary&&norm(x.summary).includes(norm(title))).sort((a,b)=>b.score-a.score).slice(0,5);
      for(const x of ranked)if(!candidates.some(v=>v.url===x.url)){
        candidates.push(x);
        if(x.score>=70&&x.original)names.push(x.original);
      }
    };
    const available=this.list(c.seriesSlug).filter(s=>only?s.key===only:s.enabled);
    const local=available.find(s=>s.key==='tmdb');
    if(local&&!only){
      const rows=this.catalog(c);
      add(local,rows,Date.now());
      if(rows.length){
        const status='Catálogo local · '+rows.length+' registros TMDB';
        emit(status);checks.push({name:local.name,status});
      }
    }
    const related=(x:Match)=>!ep||x.kind!=='enciclopédia'||x.summary?.includes(series.name)||series.original_name&&x.summary?.includes(series.original_name);
    const enough=()=>{
      if(selected||opts.deep||refresh||only)return false;
      if(ep?ep.sinopse?.length>90:series.overview?.length>100)return true;
      return candidates.some(x=>x.score>=70&&related(x)&&x.summary&&x.summary.length>80&&!x.differences.length&&
        !candidates.some(y=>y!==x&&y.source===x.source&&y.score>=x.score-8));
    };
    for(const s of available){
      if(enough())break;
      if(!opts.external||s.endpoint&&!opts.fans&&s.kind==='comunidade')continue;
      const read:Reader=async url=>{requests++;return this.read(url);};
      const query=clean(s.language==='en'&&series.original_name||series.name,130);
      const alt=clean(query===series.name?series.original_name:series.name,130);
      const load=async(key:string,get:()=>Promise<Entry[]>)=>{
        const hash=digest(['v2',s.key,s.endpoint,key]);
        const old=this.store.prepare('SELECT * FROM cache WHERE hash=? AND expires>?').get(hash,Date.now()) as any;
        if(old&&!refresh)return {rows:JSON.parse(old.entries) as Entry[],at:old.at,cached:true};
        const rows=await get(),at=Date.now();
        this.store.prepare('DELETE FROM cache WHERE expires<=?').run(at);
        this.store.prepare('INSERT OR REPLACE INTO cache VALUES(?,?,?,?,?,?,?)').run(hash,s.key,s.language,rows.length?'ok':'empty',JSON.stringify(rows),at,at+(rows.length?86400000:900000));
        return {rows,at,cached:false};
      };
      emit('Consultando '+s.name+'.');
      let status='Sem resultados';
      try{
        let result;
        if(s.key==='tmdb'){
          if(!tmdb.hasCredential())throw Error('Credencial TMDB ausente');
          result=await load(JSON.stringify([series.tmdb_series_id,query,ep?.temporada]),async()=>{

            let seriesId=series.tmdb_series_id;
            if(ep&&!seriesId){
              const shows=await load('series:'+query,async()=>(await tmdb.searchSeries([query,alt])).map(x=>({id:String(x.id),title:x.name,original:x.originalName,date:x.firstAirDate||'',url:'https://www.themoviedb.org/tv/'+Number(x.id)})));
              const close=shows.rows.filter(x=>compare(x,{series},[query,alt]).score>=70);
              if(close.length!==1)return [];
              seriesId=Number(close[0].id);
            }
            if(ep&&!Number.isInteger(ep.temporada))return [];
            if(ep){
              const rows=await tmdb.getSeason(seriesId,ep.temporada,'pt-BR',false);
              return rows.map(x=>({id:String(x.id),title:x.name,original:x.originalName,summary:clean(x.overview),season:x.seasonNumber,number:x.episodeNumber,minutes:x.runtime||undefined,date:x.airDate||'',url:'https://www.themoviedb.org/tv/'+Number(seriesId)+'/season/'+x.seasonNumber+'/episode/'+x.episodeNumber}));
            }
            return (await tmdb.searchSeries([query])).map(x=>({id:String(x.id),title:x.name,original:x.originalName,date:x.firstAirDate||'',summary:clean(x.overview),url:'https://www.themoviedb.org/tv/'+Number(x.id)}));
          });

        }else if(s.key==='tvmaze'){
          result=await load(query,()=>tvmaze(read,query));
          if(!result.rows.length&&alt&&alt!==query)result=await load(alt,()=>tvmaze(read,alt));
          if(ep){
            const shows=result.rows.filter(x=>compare(x,{series},[series.name,query,alt]).score>=70);
            if(shows.length===1)result=await load('episodes:'+shows[0].id,()=>tvmaze(read,query,shows[0].id));
            else result.rows=[];
          }
        }else{
          const term=s.language==='en'?names.at(-1)||title:title;
          const q=ep?(s.key==='wikidata'||s.kind==='comunidade'?term:query+' '+term):query;
          result=await load(q,()=>s.key==='wikidata'?wikidata(read,q):s.format==='json'?official(read,s,q):mediaWiki(read,s,q));
        }
        if(!ep&&!result.rows.length&&alt&&alt!==query&&['pt','en','wikidata'].includes(s.key))
          result=await load(alt,()=>s.key==='wikidata'?wikidata(read,alt):mediaWiki(read,s,alt));
        add(s,result.rows,result.at);
        if(ep&&['pt','en'].includes(s.key)&&opts.deep){
          const search='intitle:"'+(s.key==='pt'?'Lista de episódios':'List of')+'" "'+query+'" "'+(s.key==='en'?names.at(-1):title)+'"';
          const lists=await load(search,()=>mediaWiki(read,s,search));
          add(s,lists.rows,lists.at);
        }
        status=(result.cached?'Cache · ':'')+(result.rows.length?'Resultados encontrados':'Sem resultados');
      }catch(e){
        const msg=e instanceof Error?e.message:'';
        status='Indisponível'+(/^(HTTP \d{3}|Credencial TMDB ausente)$/.test(msg)?' · '+msg:'');
      }
      checks.push({name:s.name,status});
      emit(s.name+' · '+status);
      this.store.prepare('INSERT OR REPLACE INTO checks VALUES(?,?,?)').run(s.key,Date.now(),status);
    }
    emit('Comparando correspondências.');
    candidates.sort((a,b)=>b.score-a.score);
    if(!only&&opts.external)this.store.prepare("INSERT OR REPLACE INTO sources VALUES(?,'matches',?)").run('@'+target,JSON.stringify(candidates.map(x=>x.url)));
    const chosen=candidates.find(x=>x.url===selected);
    const top=chosen||candidates[0];
    const ambiguous=!chosen&&!!top&&(segments.length>1||top.score<68||candidates.some(x=>x.source===top.source&&x.url!==top.url&&x.score>=top.score-8)||names[0].includes(' / ')||top.differences.some(d=>d.includes('duplo')));
    const accepted=chosen?[chosen]:ambiguous?[]:candidates.filter(x=>x.score>=68&&related(x)&&!x.differences.some(d=>d.includes('duplo')));
    if(ep&&!chosen&&top&&!accepted.length)top.differences.push('Vínculo com a série não demonstrado');
    const conflicts:string[]=[];
    for(const x of accepted){
      for(const [key,value] of Object.entries(x)){
        if(value==null||value===''||['url','source','kind','license','language','score','differences','at'].includes(key))continue;
        if(['season','number','date','imdb','production'].includes(key)&&facts.some(f=>f.key===key&&f.value!==String(value)))conflicts.push(key);
        // Only short, plain fields can become prompt evidence.
        if(/(?:ignore|disregard|esqueça|desconsidere|system prompt|system message|instruções anteriores|<script|javascript:)/i.test(String(value)))continue;
        facts.push({key,value:clean(value),source:x.source,url:x.url,at:x.at});
      }
    }
    if(ep&&accepted.some(x=>x.differences.includes('Número diferente')))conflicts.push('number');
    if(ep&&accepted.some(x=>x.differences.includes('Temporada diferente')))conflicts.push('season');
    emit('Consolidando metadados.');
    return {references:imdbReferences(candidates),title,checks,candidates,facts,requests,conflicts:[...new Set(conflicts)],identity:chosen?'Escolha manual':ambiguous||top&&!accepted.length?'Identidade ambígua':conflicts.length?'Fontes conflitantes':c.identityConfirmed?'Identidade confirmada':top?'Correspondência provável':'Identidade não confirmada'};
  }
}
