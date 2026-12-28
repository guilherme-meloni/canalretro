const groups=['suggestions','intensities','characters','new_categories','new_characters'];
const text=(s:unknown)=>typeof s==='string'&&!/https?:|www\.|bearer|api.?key|password|senha|secret|token|@|[\w-]{28,}/i.test(s)?s.replace(/[<>\x00-\x1f]/g,'').slice(0,180):'';
const key=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function retainUnique(value:any){
  for(const group of groups){
    const seen=new Set();
    value[group]=value[group].filter((p:any)=>{
      const id=p.category_id??p.character_id??(p.dimension_key||'')+':'+key(p.name||'');
      if(seen.has(id))return false;
      seen.add(id);return true;
    });
  }
}
// The raw provider payload never leaves memory. Store only allowlisted proposal fields.
export function auditProposals(raw:any,accepted:any,c:any){
  const discarded:any[]=[];
  let received=0,valid=0;
  for(const group of groups){
    const kept=[...accepted[group]];
    valid+=kept.length;
    const rows=Array.isArray(raw?.[group])?raw[group]:[];
    received+=rows.length;
    for(const p of rows){
      const index=kept.findIndex(x=>p&&['category_id','character_id','dimension_key','name','value'].every(k=>x[k]===p[k])&&
        (x.reason===p.reason||x.reason===('Se a identificação estiver correta, '+p.reason).slice(0,400)));
      if(index>=0){kept.splice(index,1);continue;}
      const cat=c.categories.find((x:any)=>x.id===p?.category_id);
      const current=c.currentCategories.find((x:any)=>x.id===p?.category_id);
      const scale=c.currentScales.find((x:any)=>x.key===p?.dimension_key);
      const name=text(cat?.name||p?.name||c.seriesCharacters.find((x:any)=>x.id===p?.character_id)?.name);
      const dimension=text(cat?.dimension_key||p?.dimension_key);
      let reason='Evidência insuficiente ou não verificável';
      if(!p||!text(p.reason)||!Array.isArray(p.evidence))reason='Formato ou valor inválido';
      else if(current?.locked||scale?.locked||c.rejectedCategoryIds.includes(p.category_id))reason='Bloqueio ou rejeição anterior';
      else if(group==='intensities'&&scale&&scale.value!==p.value)reason=scale.inherited?'Diverge da intensidade herdada':'Diverge da intensidade direta';
      else if(current||group==='intensities'&&scale||group==='characters'&&c.currentCharacters.some((x:any)=>x.id===p.character_id))reason=(current||scale)?.inherited?'Já existente por herança':'Já existente diretamente';
      else if(group==='suggestions'&&!cat)reason='Categoria não cadastrada ou fora das dimensões';
      else if(group==='new_categories'&&c.knownCategoryNames.has(key(name)))reason='Categoria já cadastrada';
      else if(group==='characters'&&!c.allowedCharacterIds.has(p.character_id))reason='Personagem fora da lista';
      else if(group==='intensities'&&(!c.allowedScaleKeys.has(dimension)||!Number.isInteger(p.value)||p.value<1||p.value>5))reason='Valor ou dimensão inválida';
      else if(accepted[group].some((x:any)=>['category_id','character_id','dimension_key','name'].every(k=>p[k]===x[k])))reason='Proposta duplicada';
      if(discarded.length<100)discarded.push({group,name,dimension,reason,value:[p?.value,p?.category_id,p?.character_id].find(Number.isSafeInteger),
        confidence:['low','moderate','high'].includes(p?.confidence)?p.confidence:undefined,justification:text(p?.reason),source:text(p?.evidence?.[0]?.source),excerpt:text(p?.evidence?.[0]?.excerpt)});
    }
  }
  return {received,valid,discarded};
}
