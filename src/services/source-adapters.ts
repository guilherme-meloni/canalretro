export type Entry={id:string,url:string,title:string,summary?:string,original?:string,season?:number,number?:number,absolute?:number,production?:string,minutes?:number,date?:string,year?:string,aliases?:string,imdb?:string,tmdb?:string,characters?:string,genres?:string,series?:string};
export type Reader=(url:string)=>Promise<any>;
export type Source={key:string,name:string,language:string,license:string,kind:string,endpoint?:string,format?:"mediawiki"|"json",priority:number,enabled:boolean};
export const defaults:Source[]=[
  ['tmdb','TMDB','pt-BR','TMDB • uso não comercial','catálogo'],
  ['tvmaze','TVmaze','en','CC BY-SA • TVmaze','catálogo'],
  ['wikidata','Wikidata','pt/en','CC0','enciclopédia'],
  ['pt','Wikipedia PT','pt','CC BY-SA 4.0 • colaboradores da Wikipédia','enciclopédia'],
  ['en','Wikipedia EN','en','CC BY-SA 4.0 • Wikipedia contributors','enciclopédia']
].map(([key,name,language,license,kind],priority)=>({key,name,language,license,kind,priority,enabled:true}));
export const clean=(x:unknown,n=400)=>String(x??'').replace(/<[^>]*>|https?:\/\/\S+|[\x00-\x1f\u202a-\u202e]/gi,' ').replace(/\s+/g,' ').trim().slice(0,n);
export const norm=(x:string)=>clean(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const api=(url:string,params:Record<string,string>)=>url+'?'+new URLSearchParams(params);
export async function tvmaze(read:Reader,q:string,show?:string):Promise<Entry[]>{
  const base='https://api.tvmaze.com/';
  const data=await read(show?base+'shows/'+Number(show)+'/episodes?specials=1':api(base+'search/shows',{q}));
  return data.slice(0,show?1500:5).map((v:any,index:number)=>{
    const x=show?v:v.show;
    return {id:String(x.id),url:'https://www.tvmaze.com/'+(show?'episodes/':'shows/')+Number(x.id),
      title:clean(x.name),summary:clean(x.summary),season:x.season,number:x.number,absolute:show?index+1:undefined,
      minutes:x.runtime,date:clean(x.airdate||x.premiered),genres:clean(x.genres?.join(', ')),imdb:clean(x.externals?.imdb)};
  });
}
export async function wikidata(read:Reader,q:string):Promise<Entry[]>{
  const base='https://www.wikidata.org/w/api.php';
  const found=await read(api(base,{action:'wbsearchentities',format:'json',language:'pt',uselang:'pt',search:q,limit:'3'}));
  const ids=found.search.map((x:any)=>x.id).filter((id:string)=>/^Q\d+$/.test(id));
  if(!ids.length)return [];
  const data=await read(api(base,{action:'wbgetentities',ids:ids.join('|'),format:'json',languages:'pt|en',props:'labels|aliases|descriptions|claims'}));
  return ids.map((id:string)=>{
    const x=data.entities[id],val=(p:string)=>x.claims?.[p]?.[0]?.mainsnak?.datavalue?.value;
    return {id,url:'https://www.wikidata.org/wiki/'+id,title:clean(x.labels?.pt?.value||x.labels?.en?.value),
      original:clean(x.labels?.en?.value),aliases:clean(Object.values(x.aliases||{}).flat().map((a:any)=>a.value).join(', ')),
      summary:clean(x.descriptions?.pt?.value||x.descriptions?.en?.value),tmdb:clean(val('P4983')),imdb:clean(val('P345')),
      date:clean(val('P577')?.time||val('P580')?.time).slice(1,11),series:clean(val('P179')?.id)};
  });
}
export async function mediaWiki(read:Reader,s:Source,q:string):Promise<Entry[]>{
  const base=s.endpoint||'https://'+s.key+'.wikipedia.org/w/api.php';
  const params={action:'query',format:'json',formatversion:'2',generator:'search',gsrsearch:q,gsrlimit:'3',gsrnamespace:'0',prop:'extracts',exintro:'1',explaintext:'1',exchars:'600',exlimit:'3'};
  // Search snippets also work on sites without TextExtracts.
  const snippets=!!s.endpoint||q.startsWith('intitle:');
  const data=await read(api(base,snippets?{action:'query',format:'json',list:'search',srsearch:q,srlimit:'4',srprop:'snippet'}:params));
  const rows=snippets?data.query?.search:data.query?.pages;
  if(!Array.isArray(rows)&&!data.query&&!data.batchcomplete&&data.batchcomplete!==true&&data.batchcomplete!=='')throw Error('Consulta inválida');
  return (rows||[]).slice(0,4).filter((x:any)=>Number.isSafeInteger(x.pageid)).map((x:any)=>({id:String(x.pageid),
    url:new URL('index.php?curid='+x.pageid,base).href,title:clean(x.title),summary:clean(x.extract||x.snippet,560)}));
}

// Public JSON endpoint explicitly registered by the administrator.
// Only these fields cross the boundary. Never follow links from the payload.
export async function official(read:Reader,s:Source,q:string):Promise<Entry[]>{
  const endpoint=new URL(s.endpoint!);
  const data=await read(api(endpoint.href,{q}));
  if(!Array.isArray(data.results))throw Error('Formato inválido');
  return data.results.slice(0,15).filter((x:any)=>x&&typeof x.title==='string').map((x:any)=>{
    const id=clean(x.id,80);
    const n=(v:any)=>Number.isSafeInteger(v)&&v>=0?v:undefined;
    const url=new URL(endpoint);url.searchParams.set('id',id);
    return {id,url:url.href,title:clean(x.title),summary:clean(x.summary,550),original:clean(x.original),
      season:n(x.season),number:n(x.number),production:clean(x.production),absolute:n(x.absolute),
      minutes:n(x.minutes),date:clean(x.date,20),characters:clean(x.characters),genres:clean(x.genres),
      aliases:clean(x.aliases),setting:clean(x.setting),events:clean(x.events),continuity:clean(x.continuity)};
  });
}

// Link-out only. No IMDb credentials, content requests or dataset ingestion.
export function imdbReferences(rows:Entry[]){
  return rows.flatMap(x=>typeof x.imdb==='string'&&/^tt[0-9]{7,12}$/.test(x.imdb)?
    [{id:x.imdb,url:'https://www.imdb.com/title/'+x.imdb+'/',via:x.url}]:[]);
}
