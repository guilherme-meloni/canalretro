import {post} from './api.js';
import {dialog,esc,toast} from './components.js';

export function amount(n,one,many){return String(n)+' '+(Number(n)===1?one:many);}
const fallback={theme:'Temática',mood:'Atmosfera',visual_era:'Era e identidade visual',action:'Ação',humor:'Humor',energy:'Energia',emotion:'Carga emocional',genre:'Gênero',narrative:'Característica narrativa',special_event:'Evento especial',weather:'Clima mostrado',complexity:'Complexidade narrativa',setting:'Ambiente e cenário',suspense:'Suspense',horror:'Terror'};
export const dimension=(item,k)=>item.dimensions?.find(x=>x.key===k)?.name||fallback[k]||'';
const groups=['Sugestões disponíveis','Já classificadas','Precisam de confirmação','Conflitos','Descartadas'];
const who=(x,item)=>esc(x.name||x.category_name||x.character_name||dimension(item,x.dimension||x.dimension_key)||'Proposta sem nome');
const evidenceText=(source,excerpt,labels)=>[esc(labels[source]||''),excerpt?'“'+esc(excerpt)+'”':''].filter(Boolean).join(' · ');
export function audit(item,labels){
  const a=item.audit,r=item.response;
  const rows=[r.suggestions,r.intensities,r.characters,r.new_categories,r.new_characters].flat();
  const historical=r.missing_information.join(' ').match(/(\d+) proposta/);
  const buckets=groups.map(()=>[]);
  for(const x of rows){
    const ev=x.evidence||[],prior=ev.some(e=>e.source==='model_knowledge');
    const tag=x.validation?.label||(prior||ev.some(e=>e.source==='inference')?'Sugestão inferida':x.possible_equivalent_character_ids?'Personagem novo':'Sugestão fundamentada');
    const state=x.decision==='reject'?'Rejeitada':x.decision?'Aprovada':tag;
    buckets[x.decision==='reject'?4:x.decision?1:0].push(`<p><b>${who(x,item)}${x.value?' · '+x.value+'/5':''}</b> · ${esc(state)} · ${x.confidence==='high'?'Confiança alta':x.confidence==='moderate'?'Confiança moderada':'Confiança baixa'}
      ${!item.identityConfirmed&&item.target_type==='episode'?' · Depende da identidade':''}<br>${esc(x.reason)}<br><small>${esc(x.validation?.origin||'')} ${ev.map(e=>evidenceText(e.source,e.excerpt,labels)).join(' · ')}</small></p>`);
  }
  for(const [index,d] of (a?.discarded||[]).entries()){
    if(d.forwarded||item.validation?.recovered?.includes(index))continue;
    const assessment=item.assessments?.find(x=>x.index===index);
    const label=assessment?.label||d.classification||d.reason;
    const group=/Já existente|Já presente|duplicada/i.test(label)?1:/Diverge|conflito|bloqueio/i.test(label)?3:assessment?.recoverable?2:4;
    const name=who(d,item),dim=esc(dimension(item,d.dimension));
    buckets[group].push(`<p><b>${name}${d.group==='intensities'&&Number.isInteger(d.value)?' · '+d.value+'/5':''}</b> ${dim&&dim!==name?' · '+dim:''} · ${esc(label)}
      <br>${esc(d.justification)}<br><small>${evidenceText(d.source,d.excerpt,labels)}${assessment?.origin?' · Conferida em '+esc(assessment.origin):''} · ${assessment?.recoverable?'Confiança baixa · Revisão manual':({high:'Confiança alta',moderate:'Confiança moderada',low:'Confiança baixa'})[d.confidence]||'Confiança original indisponível'}</small>
      ${assessment?.recoverable?`<button data-quality="recover" data-index="${index}">Revalidar proposta</button>`:d.group==='new_categories'&&d.name&&d.excerpt&&d.justification&&['insufficient','pending_review'].includes(item.state)?`<button data-forward="${index}">Conferir e encaminhar para revisão manual</button>`:''}</p>`);
  }
  const total=a?`Original · ${amount(a.received,'recebida','recebidas')} · ${amount(a.valid,'válida','válidas')} · ${amount(a.received-a.valid,'descartada','descartadas')}`:
    `${amount(rows.length,'mantida','mantidas')} · ${historical?amount(historical[1],'descartada','descartadas'):'descartes não registrados'}. Este registro não contém os detalhes originais.`;
  return `<details class="ai-research"><summary>Auditoria da análise</summary><p>${total}</p>
    <p>${esc(item.quality?.label||'')} · Validação ${esc(item.validation?.version||a?.version||'anterior à 6B.2')} · ${amount(item.validation?.recovered?.length||0,'recuperada','recuperadas')}</p>
    ${groups.map((g,i)=>`<details><summary>${g} (${buckets[i].length})</summary>${buckets[i].join('')||'<p>Nenhuma proposta neste grupo.</p>'}</details>`).join('')}</details>`;
}

export function qualityActions(item){
  if(item.target_type!=='episode')return '';
  return `<div class="row">
    <button data-quality="recover">Revalidar análise</button>
    <button data-quality="confirm">Conferir correspondência</button>
    <button data-quality="season">Revalidar temporada</button>
    <button data-quality="season-confirm">Conferir temporada</button></div>`;
}

export async function previewQuality(body,done){
  const result=await post('/api/admin/ai/quality',body);
  const confirm=body.mode==='confirm';
  const changes=result.preview.filter(p=>p.eligible).flatMap(p=>p.changes);
  const title=confirm?'Confirmar correspondências':'Recuperar para revisão';
  const node=dialog(`<form method="dialog" class="ai-quality-preview"><h2>${title}</h2>
    <p>Somente dados armazenados · Validação ${esc(result.version)} · Sem chamadas externas.</p>
    <p>${amount(result.count,'episódio elegível','episódios elegíveis')} ${confirm?'· A confirmação vincula o episódio ao TMDB sem substituir os títulos locais.':'· '+amount(changes.length,'proposta','propostas')+'. Nenhuma classificação será aplicada.'}</p>
    ${body.season!==undefined?'<p>Será considerada a análise mais recente de cada episódio da temporada.</p>':''}
    <div class="ai-quality-rows">${result.preview.map(p=>`<details ${result.preview.length===1?'open':''}><summary>E${p.episode} · ${esc(p.title)} · ${esc(p.eligible?(confirm?p.identity:amount(p.changes.length,'proposta','propostas')):p.reason)}</summary>
      <p>${esc(p.identity)} · TMDB ${esc(p.target||'sem título')} · ${esc(p.date||'sem data')}</p>
      <p>Duração local ${Math.round(p.localSeconds||0)} s · TMDB ${p.minutes||'—'} min · TVmaze ${p.otherMinutes||'—'} min</p>
      ${!confirm?p.changes.map(c=>`<p><b>${who(c,{})}</b> · ${esc(c.label)} · ${esc(c.origin)} · Confiança baixa<br>${esc(c.excerpt)}</p>`).join(''):''}
    </details>`).join('')||'<p>Nenhuma análise de episódio elegível.</p>'}</div>
    <footer class="modal-actions"><button value="cancel">Cancelar</button><button class="pri" value="apply" ${result.count?'':'disabled'}>${title}</button></footer></form>`,async value=>{
      if(value!=='apply')return;
      try{await post('/api/admin/ai/quality',{...body,token:result.token});toast(confirm?'Associações confirmadas.':'Propostas disponíveis para revisão.');await done();}
      catch(e){toast(e.message);}
    });
  node.querySelector('button[value=cancel]').focus();
}
