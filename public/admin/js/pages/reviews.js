import {ApprovalSelection} from '../ai-approval.js';
const approval=new ApprovalSelection();
import {amount,audit,qualityActions,previewQuality,dimension} from '../ai-quality.js';
import { research,report } from '../information-sources.js';
import { openAIAnalysis } from '../ai-analysis-dialog.js';
import { del, get, post, patch } from '../api.js';
import { dialog, empty, esc, toast } from '../components.js';

let timer=null;
const confidence={high:'Alta confiança',moderate:'Confiança moderada',low:'Baixa confiança',insufficient:'Informações insuficientes'};
const states={pending_review:'Aguardando revisão',approved:'Aprovadas',rejected:'Rejeitadas',ignored:'Ignoradas',insufficient:'Informações insuficientes',conflict:'Conflitos encontrados'};
const sourceLabels={model_knowledge:'Conhecimento prévio do modelo',external:'Fonte consultada',inference:'Inferência',confirmed_tmdb:'TMDB confirmado',local_metadata:'Metadados locais',series_context:'Contexto da série',existing_classification:'Classificação existente'};
const tabs={review:'Para revisar',active:'Processamento',history:'Histórico',issues:'Pendências',preferences:'Preferências'};
let tab,view,page,size,sequence,statsKey,searchTimer;
const $=s=>document.querySelector(s);
const selected=()=>[...document.querySelectorAll('#ai-body [data-pick]:checked')].map(x=>Number(x.dataset.pick));
const jobView=()=>['history','active','failed','archived','deleted','all'].includes(view);
const button=(action,label)=>`<button type="button" data-cmd="${action}">${label}</button>`;
const opts=items=>Object.entries(items).map(([k,v])=>`<option value="${esc(k)}" ${k===view?'selected':''}>${esc(v)}</option>`).join('');
const statusName=j=>j.status==='paused'&&j.stage==='limit'?'Aguardando disponibilidade':jobStatus[j.status]||'Interrompido';
function cleanup(){clearTimeout(timer);clearTimeout(searchTimer);}
export async function render(){
  cleanup();sequence=0;size=25;statsKey='';
  $('#main').innerHTML=`<section id="ai-center">
    <div class="row ai-reviews-heading"><h1>Revisões de IA</h1><a href="#ajustes?section=ia">Configurar assistência</a></div>
    <div id="ai-metrics"></div><nav aria-label="Central de IA">${Object.entries(tabs).map(([k,v])=>`<button data-tab="${k}">${v}</button>`).join('')}</nav>
    <div id="ai-tools"></div><p id="ai-poll-error" class="error" role="status"></p><div id="ai-body"></div><div class="row" id="ai-pages"></div></section>`;
  $('#ai-center').onclick=async e=>{
    const b=e.target.closest('button');if(!b)return;
    try{
      if(b.dataset.tab)await openTab(b.dataset.tab,b.dataset.view);
      if(b.dataset.cmd)await command(b.dataset.cmd,b);
    }catch(err){notice(err.message);}
  };
  await openTab('review');schedulePoll();
}
function notice(message){const node=$('#ai-poll-error');if(node)node.textContent=message;}
async function stats(){
  const s=await get('/api/admin/ai/summary'),box=$('#ai-metrics');if(!box)return false;
  const key=JSON.stringify(s),changed=statsKey!==key;statsKey=key;
  if(changed){
    box.innerHTML=[['pending','Para revisar','review','pending'],['suggestions','Sugestões','review','suggestions'],['categories','Categorias','review','categories'],['intensities','Intensidades','review','intensities'],['active','Em processamento','active','active'],['jobs','Trabalhos','history','all'],['contents','Conteúdos analisados','history','results'],['failures','Com falha','issues','failed']].map(([k,label,t,v])=>`<button data-tab="${t}" data-view="${v}"><b>${s[k]}</b> ${label}</button>`).join('');
    window.dispatchEvent(new Event('ai-updated'));
  }
  return changed;
}
async function openTab(t,v){
  approval.reset();tab=t;view=v||({review:'pending',active:'active',history:'history',issues:'issues',preferences:'memory'})[t];page=0;
  clearTimeout(searchTimer);
  $('#ai-body').textContent='Carregando…';$('#ai-pages').innerHTML='';
  document.querySelectorAll('#ai-center nav button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===t)));
  const views={history:{history:'Finalizados',all:'Todos os trabalhos',archived:'Arquivados',deleted:'Lixeira de trabalhos',trash:'Lixeira de análises',results:'Todos os resultados',approved:'Aprovadas',rejected:'Rejeitadas',ignored:'Ignoradas'},
    issues:{issues:'Pendências de análise',failed:'Trabalhos com falha',insufficient:'Informações insuficientes',ambiguous:'Identidade ambígua',sources:'Conflitos',partial:'Incompletas'},
    review:{pending:'Aguardando decisão',categories:'Categorias',intensities:'Intensidades',suggestions:'Todas as sugestões',conflict:'Conflitos de aprovação'}};
  const tools=$('#ai-tools');
  tools.innerHTML=t==='preferences'?'':`<div class="row">
    ${views[t]?`<select aria-label="Filtro" id="ai-state">${opts(views[t])}</select>`:''}
    <input type="search" id="ai-search" maxlength="120" placeholder="${jobView()?'Série ou número do trabalho':'Série ou título'}" aria-label="Buscar">
    ${!jobView()?`<select id="ai-confidence" aria-label="Confiança"><option value="">Toda confiança</option>${opts(confidence)}</select>
    ${t==='review'?'<select id="ai-series" aria-label="Série"><option value="">Todas as séries</option></select>':''}
    <select id="ai-type"  aria-label="Conteúdo"><option value="">Todo conteúdo</option><option value="episode">Episódios</option><option value="series">Séries</option></select>
    <input type="number" id="ai-season" min="0" max="99" placeholder="Temporada" aria-label="Temporada">`:''}
    ${!jobView()?'<details><summary>Mais filtros</summary><div class="row"><label>Desde <input id="ai-after" type="date"></label><label>Até <input id="ai-before" type="date"></label><select aria-label="Categoria" id="ai-category"><option value="">Todas as categorias</option></select></div></details>':''}
    ${button('refresh','Atualizar')}</div>
    ${t!=='active'?`<div class="row ai-bulk"><label><input type="checkbox" id="ai-all"> Página</label><small id="ai-selected">0 selecionados</small>
    ${view==='trash'||view==='deleted'?button('restore','Restaurar')+button('purge','Excluir definitivamente'):
      (!jobView()?button('recover','Revalidar selecionadas')+button('confirm','Conferir correspondências'):'')+(t==='review'?button('scope','Selecionar todos os filtrados para aprovação')+button('approve','Conferir aprovação')+button('reject','Rejeitar marcadas nesta página'):'')+
      (t==='issues'&&!jobView()?button('ignore','Ignorar seleção'):'')+
      (view==='archived'?button('restore','Desarquivar'):view==='failed'?button('archive','Ignorar e arquivar'):view==='history'?button('archive','Arquivar finalizados'):'')+button('delete','Excluir seleção')}
    </div>`:''}
    ${t==='history'?`<details><summary>Limpeza do histórico</summary><div class="row">${button('failures','Excluir trabalhos com falha')}${button('insufficient','Excluir resultados insuficientes')}<label>De <input type="date" id="ai-from"></label><label>Até <input type="date" id="ai-to"></label>${button('period','Limpar período')}</div></details>`:''}`;
  const series=$('#ai-series');
  if(series)try{
    for(let offset=0;;offset+=50){
      const data=await get('/api/admin/library/series?limit=50&offset='+offset);
      if(!series.isConnected)return;
      for(const x of data.series)series.add(new Option(x.name,x.slug));
      if(offset+50>=data.total)break;
    }
  }catch(e){notice(e.message);}
  const category=$('#ai-category');
  if(category)category.closest('details').ontoggle=async e=>{
    if(!e.target.open||category.options.length>1)return;
    try{const d=await get('/api/admin/metadata/categories?limit=250');for(const x of d.categories)category.add(new Option(x.name,x.id));}catch(e){notice(e.message);}
  };
  tools.onchange=e=>{
    if(e.target.id==='ai-state')void openTab(tab,e.target.value);
    else if(e.target.id==='ai-all'){
      document.querySelectorAll('#ai-body [data-pick]').forEach(x=>x.checked=e.target.checked);updateSelection();
    }else if(!['ai-search','ai-from','ai-to'].includes(e.target.id)){page=0;void loadResults();}
  };
  if($('#ai-search'))$('#ai-search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{page=0;void loadResults();},250);};
  $('#ai-body').onchange=updateSelection;
  await loadResults();
}
function updateSelection(){
  if(tab==='review'){
    approval.remember($('#ai-body'));
    $('#ai-selected').textContent=approval.all?'Todos os filtrados, exceto '+approval.exclude.size:approval.ids.size+' para aprovação';
    $('[data-cmd="scope"]').textContent=approval.all?'Limpar seleção completa':'Selecionar todos os filtrados para aprovação';
    return;
  }
  if($('#ai-selected'))$('#ai-selected').textContent=selected().length+' selecionados';}
function pick(id){return `<input type="checkbox" data-pick="${id}" aria-label="Selecionar #${id}">`;}
function historyTable(jobs){
  if(!jobs.length)return empty('Nenhum trabalho neste filtro.');
  return `<div class="ai-table"><table><thead><tr>${['Sel.','ID','Série','Data e horário','Conteúdos','Estado','Sugestões','Tokens','Ações'].map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${jobs.map(j=>`<tr>
    <td>${pick(j.id)}</td><td>#${j.id}</td><td>${esc(j.seriesName||j.series_slug)}</td><td>${new Date(j.created_at).toLocaleString('pt-BR')}</td><td>${j.requested}</td>
    <td>${statusName(j)}</td><td>${j.suggestions}</td><td>${j.tokens}</td><td data-id="${j.id}">${button('details','Detalhes')}${view==='deleted'?button('restore','Restaurar'):button('delete','Excluir')}</td></tr>
    <tr hidden><td colspan="9"></td></tr>`).join('')}</tbody></table></div>`;
}
async function expand(b,id){
  const row=b.closest('tr').nextElementSibling;
  row.hidden=!row.hidden;b.setAttribute('aria-expanded',String(!row.hidden));
  if(row.hidden||row.dataset.loaded)return;
  const cell=row.firstElementChild;cell.textContent='Carregando…';
  const d=await get('/api/admin/ai/jobs/'+id+'/events');
  cell.innerHTML=`<strong>${d.usage.attempts} tentativas · ${d.usage.requests} envios · ${d.usage.inputTokens} tokens de entrada · ${d.usage.outputTokens} de saída · ${d.usage.sources} consultas externas</strong>
    ${d.items.map(i=>`<p>${esc(i.title||'Série')} · ${esc(stageLabel[i.status]||jobStatus[i.status]||'Sem confirmação')} ${esc(i.error_code||'')} ${i.checks?JSON.parse(i.checks).map(x=>esc(x.name)+' — '+esc(x.status)).join(', '):''}</p>`).join('')}
    <ol class="ai-event-list">${d.events.map(e=>`<li>${new Date(e.created_at).toLocaleString('pt-BR')} · ${esc(stageLabel[e.event_type]||({research:"Pesquisa",request_received:"Solicitação recebida",saved:"Resultado salvo",review:"Revisão",limit:"Limite",blocked:"Bloqueio local",cache_saved:"Resultado em cache",cache_hit:"Cache utilizado",retry:"Nova tentativa"})[e.event_type]||"Atividade")} · ${esc(e.message)}</li>`).join('')}</ol>`;
  row.dataset.loaded='1';
}
async function command(cmd,b){
  if(cmd==='refresh')return loadResults();
  if(cmd==='prev'||cmd==='next'){page+=cmd==='prev'?-1:1;return loadResults();}
  const id=Number(b.closest('td[data-id],span[data-id]')?.dataset.id);
  if(cmd==='details')return expand(b,id);
  if(cmd==='scope'){
    approval.all=!approval.all;approval.ids.clear();approval.exclude.clear();
    $('#ai-all').checked=approval.all;$('#ai-all').dispatchEvent(new Event('change',{bubbles:true}));return;
  }
  if(cmd==='approve')return approval.preview(async result=>{
    await loadResults();
    toast(result.count+' propostas aplicadas. Sem aplicação em '+result.skipped+' itens.');
  });
  const ids=id?[id]:selected();
  if(!ids.length&&!['period','failures','insufficient'].includes(cmd))return toast('Selecione pelo menos um registro.');
  if(['recover','confirm'].includes(cmd))return previewQuality({mode:cmd,ids},loadResults);
  if(['reject','ignore'].includes(cmd)){
    if(!await askConfirm(b.textContent,`Aplicar esta decisão a ${ids.length} análises?`))return;
    await post('/api/admin/ai/decide',{action:cmd,ids});
  }else{
    const body={action:cmd,ids,kind:cmd==='insufficient'?'result':['period','failures'].includes(cmd)||jobView()?'job':'result'};
    if(cmd==='period'){
      body.from=Date.parse($('#ai-from').value+'T00:00:00-03:00');body.to=Date.parse($('#ai-to').value+'T23:59:59.999-03:00');
      if(!body.from||!body.to)return toast('Informe as duas datas.');
    }
    const p=await post('/api/admin/ai/manage',body);
    const label=({restore:'Restaurar',archive:'Arquivar',purge:'Excluir definitivamente'})[cmd]||'Mover para a lixeira';
    if(!await askConfirm(label,`${p.count} ${p.kind==='job'?'trabalhos':'análises'} · ${p.results} resultados · ${p.pending} aguardando decisão · ${p.skipped} preservados pela proteção. Episódios, vídeos, classificações aplicadas e consumo serão preservados. ${cmd==='purge'?'Esta ação não pode ser desfeita.':'Ação reversível pelo Histórico.'}`))return;
    await post('/api/admin/ai/manage',{...body,confirm:p.token});
  }
  toast('Alterações registradas.');await loadResults();
}
async function loadResults(){
  const box=$('#ai-body');if(!box)return;
  const seq=++sequence;notice('');
  try{
    await stats();if(seq!==sequence||!box.isConnected)return;
    if(tab==='preferences'){box.innerHTML='<div id="ai-memory"></div>';$('#ai-pages').innerHTML='';return loadMemory();}
    const query=new URLSearchParams({limit:String(size),offset:String(page*size),search:$('#ai-search').value});
    if(jobView())query.set('view',view);
    else{
      if(Object.hasOwn(states,view))query.set('state',view);
      else query.set('view',view==='results'?'all':view);
      for(const key of ['after','before']){
        const date=$('#ai-'+key).value;
        if(date)query.set(key,Date.parse(date+(key==='after'?'T00:00:00-03:00':'T23:59:59.999-03:00')));
      }
      for(const [id,key] of [['ai-category','categoryId'],['ai-confidence','confidence'],['ai-type','targetType'],['ai-season','season']])if($('#'+id).value)query.set(key,$('#'+id).value);
    }
    if($('#ai-series')?.value)query.set('seriesSlug',$('#ai-series').value);
    const d=await get('/api/admin/ai/'+(jobView()?'history':'reviews')+'?'+query);
    if(seq!==sequence||!box.isConnected)return;
    if(page&&page*size>=d.total){page=Math.max(0,Math.ceil(d.total/size)-1);return loadResults();}
    if(['active','failed'].includes(view)){
      const opened=[...box.querySelectorAll('[data-job-events][open]')].map(x=>x.dataset.jobEvents);
      box.innerHTML='<div id="ai-jobs">'+renderJobs(d.jobs)+'</div>';wireJobs(box);
      for(const id of opened){const el=box.querySelector('[data-job-events="'+id+'"]');if(el)el.open=true;}
      box.querySelectorAll('[data-failed-item]').forEach(el=>{
        const target={slug:el.dataset.slug,type:el.dataset.type,id:el.dataset.failedItem};
        el.querySelector('[data-lookup]').onclick=async()=>{
          if(await askConfirm('Pesquisar e corrigir identificação','Consultar fontes habilitadas para este título sem usar Gemini?'))await research(el.querySelector('[data-output]'),target,true);
        };
        el.querySelector('[data-retry-one]').onclick=()=>openAIAnalysis({seriesSlug:target.slug,seriesName:target.slug,kind:target.type==='episode'?'episodes':'series',targets:[{type:target.type,id:target.id}],force:true});
      });
    }else if(jobView())box.innerHTML=historyTable(d.jobs);
    else{
      box.innerHTML='<div id="ai-result-list" class="ai-result-list">'+(d.results.map(renderResult).join('')||empty('Nenhuma análise neste filtro.'))+'</div>';if(view==='trash')box.querySelectorAll('article details').forEach(n=>n.remove());else wireResults(box,d.results);
    }
    if(tab==='review')approval.show(box,query);
    if($('#ai-all'))$('#ai-all').checked=!!box.querySelector('[data-pick]')&&!box.querySelector('[data-pick]:not(:checked)');updateSelection();
    $('#ai-pages').innerHTML=`<small>${d.total} registros · Página ${page+1} de ${Math.max(1,Math.ceil(d.total/size))}</small><select aria-label="Registros por página">${[10,25,50,100].map(n=>`<option ${n===size?'selected':''}>${n}</option>`).join('')}</select>
      <button data-cmd="prev" ${page?'':'disabled'}>Anterior</button><button data-cmd="next" ${page*size+size>=d.total?'disabled':''}>Próxima</button>`;
    $('#ai-pages select').onchange=e=>{size=Number(e.target.value);page=0;void loadResults();};
  }catch(e){notice(e.message);}
}
function schedulePoll(){
  timer=setTimeout(async()=>{
    if(!$('#ai-center'))return;
    try{
      const changed=await stats();
      if(tab==='active'||changed&&tab!=='preferences'&&!selected().length&&!$('#ai-body details[open],#ai-body [data-editing],#ai-body [data-report]:not([hidden]),#ai-body tr[data-loaded]:not([hidden]),#dlg[open]'))await loadResults();
    }catch(e){notice(e.message);}
    if($('#ai-center'))schedulePoll();
  },5000);
}
const jobStatus={queued:'Na fila',running:'Em processamento',paused:'Pausada',completed:'Concluída',failed:'Falhou',cancelled:'Cancelada',interrupted:'Interrompida'};
const stageLabel={insufficient:'Informações insuficientes',queued:'Na fila',preparing:'Preparando análise',preparing_metadata:'Preparando metadados',cache_check:'Consultando cache',sending:'Aguardando resposta do Gemini',validating:'Validando resposta',saving:'Salvando sugestões',limit:'Limite atingido',completed:'Concluída',failed:'Falhou',cancelled:'Cancelada',unknown:'Resultado não confirmado'};
const durationText=ms=>{const s=Math.max(0,Math.floor(ms/1000));return s<60?`${s} s`:`${Math.floor(s/60)} min ${s%60} s`;};
function failedTargets(j){
  return (j.issues||[]).map(i=>`<div data-failed-item="${esc(i.target_id)}" data-type="${esc(i.target_type)}" data-slug="${esc(j.series_slug)}"><p>${esc(i.title||j.seriesName)}</p>
    <button data-lookup>Enriquecer e corrigir identificação</button><button data-retry-one>Analisar novamente</button><div data-output></div></div>`).join('');
}
function renderJobs(jobs){return jobs.length?jobs.map(j=>{const pct=j.requested?Math.min(100,Math.floor(j.processed/j.requested*100)):0,updated=new Date(j.updated_at).toLocaleTimeString('pt-BR'),usage=j.usage||{};return `<article class="ai-job">${view==='failed'?pick(j.id):''}<div class="ai-job-detail"><b>${esc(j.seriesName||j.series_slug)} · Trabalho #${j.id}</b><span>${statusName(j)} ${['running','queued'].includes(j.status)?esc(stageLabel[j.stage]||'Preparando análise'):''}</span>${(j.failed||j.status==="paused"||j.counts?.unknown)&&j.reason?`<strong>${esc(j.reason)}</strong>`:""}<small>${amount(j.requested,'conteúdo','conteúdos')} · ${amount(j.completed,'concluído','concluídos')} · ${j.counts?.unknown||0} sem confirmação · ${amount(j.remaining,'restante','restantes')} · ${amount(j.failed,'falha','falhas')}</small><progress value="${pct}" max="100" aria-label="${pct}% processados"></progress><small>${j.current_label?`Agora: ${esc(j.current_label)} · `:''}${durationText(j.durationMs)} · modelo ${esc(j.model||'Gemini configurado')}</small><small>${amount(j.suggestions||0,'sugestão','sugestões')} · ${amount(usage.sources||0,'consulta externa','consultas externas')} · ${amount(usage.attempts||0,'tentativa','tentativas')} Gemini · ${amount(usage.requests||0,'envio','envios')} ao SDK · ${(usage.inputTokens||0)+(usage.outputTokens||0)} tokens · ${j.cache_hits||0} do cache · atualizado ${updated}</small>${failedTargets(j)}<details data-job-events="${j.id}"><summary>Atividade da IA · detalhes técnicos (mais recentes primeiro)</summary><ol class="ai-event-list"><li>Carregando histórico…</li></ol></details></div><div>${j.failed>0&&["failed","completed"].includes(j.status)?`<button data-job="${j.id}" data-action="retry">Tentar novamente itens com falha</button>`:""}${['queued','running'].includes(j.status)?`<button data-job="${j.id}" data-action="pause">Pausar</button><button data-job="${j.id}" data-action="cancel">Cancelar</button>`:''}${j.status==='paused'?`<button data-job="${j.id}" data-action="resume">Retomar</button><button data-job="${j.id}" data-action="cancel">Cancelar</button>`:''}</div></article>`;}).join(''):empty('Nenhuma análise foi iniciada.');}

function identity(item){
  const e=item.enrichment;
  const local=item.target_type==='series'?'Identidade local confirmada':'Episódio do catálogo local';
  const tmdb=item.identityConfirmed&&item.target_type==='episode'?true:item.target_type==='series'?item.metadata?.series?.tmdb_series_id:item.metadata?.item?.confirmed_tmdb;
  const info=e?.requests?'Consultas externas realizadas':e?.checks?.some(x=>x.status.startsWith('Cache'))?'Dados recuperados do cache':item.research?.external===false?'Busca externa desativada':item.research?.external&&!e?.checks?.some(x=>x.status.startsWith('Indisponível'))?'Pesquisa dispensada pelos dados disponíveis':'Busca externa não executada ou sem registro';
  return `<p>${local} · ${tmdb?'Associação TMDB confirmada':'Sem associação TMDB confirmada'} · ${info}</p>${item.sources?.includes('model_knowledge')?'<p>Inclui conhecimento prévio do modelo.</p>':''}`;
}
function renderResult(item){const r=item.response,series=item.seriesName||item.series_slug;return `<article class="ai-result" data-result="${item.id}" data-slug="${esc(item.series_slug)}" data-type="${item.target_type}" data-id="${esc(String(item.target_id))}" ><header>${pick(item.id)}<div><b>${esc(series)}</b><span>${item.target_type==='series'?'Análise da série':`T${item.temporada??'—'} E${item.episodio??'—'} · ${esc(item.titulo||'Episódio')}`}</span></div><span class="ai-confidence confidence-${r.confidence}">${confidence[r.confidence]||confidence.low}</span><span data-id="${item.id}">${view==='trash'?button('restore','Restaurar'):button('delete','Excluir')}</span></header>
<details class="ai-review-detail"><summary>${esc(item.outcome)} · ${amount(r.suggestions.length,'categoria','categorias')} · ${amount(r.intensities.length,'intensidade','intensidades')} · ${amount(r.characters.length+r.new_categories.length+r.new_characters.length,'outra','outras')}</summary>
${qualityActions(item)}${audit(item,sourceLabels)}<p><b>Estado:</b> ${states[item.state]||esc(item.state)} · <b>Estado da análise:</b> ${esc(item.outcome)}</p>
<details class="ai-research"><summary>Identificação, metadados e fontes</summary>${identity(item)}
<p>${esc(item.metadata?.series?.original_name||series)} · ${esc(item.metadata?.series?.year||'Ano desconhecido')}</p>
<p>${esc(item.metadata?.series?.overview||'')}</p>
${item.metadata?.item?`<p>${esc(item.metadata.item.titulo)} · ${Math.round(item.metadata.item.duracao_segundos||0)} s</p><p>${esc(item.metadata.item.sinopse||item.metadata.item.confirmed_tmdb?.overview||'Sem sinopse local')}</p>`:''}
${report(item.enrichment)}</details>
${item.state==='insufficient'?'<p>Pesquise outros títulos e sinopses. Confira a identidade antes de analisar novamente.</p>':''}
<div class="row"><button data-search-info>Pesquisar informações</button><button data-search-info="refresh">Enriquecer metadados</button><button data-search-info="identify">Corrigir identificação</button></div>
<div class="ai-research" data-report hidden></div><div class="ai-current"><b>Classificação atual</b><p>${item.currentCategories?.length?item.currentCategories.map(c=>`<span class="chip">${esc(c.name)}${c.inherited?' · herdada':''}${c.locked?' · protegida':''}</span>`).join(' '):'Sem classificação registrada.'}</p></div><div class="ai-suggestions"><b>Sugestões</b>${item.state==='pending_review'?'<button data-edit-selection>Editar sugestões</button>':''}${r.suggestions.map((s,i)=>s.decision?`<p>${s.decision==='reject'?'Rejeitada':'Já aprovada'} · ${esc(s.category_name||s.character_name||s.dimension_name)}</p>`:`<label class="ai-suggestion"><input type="checkbox" data-category-id="${s.category_id}" checked><span><strong>${esc(s.category_name||'Categoria indisponível')}</strong><small>${s.edited?'Editada · ':''}${esc(s.reason)}</small><small>${confidence[s.confidence]} · ${s.evidence.map(e=>`${sourceLabels[e.source]||e.source}: “${esc(e.excerpt)}”`).join(' · ')}</small></span></label>`).join('')}${r.intensities.map(s=>s.decision?`<p>${s.decision==='reject'?'Rejeitada':'Já aprovada'} · ${esc(s.category_name||s.character_name||s.dimension_name)}</p>`:`<label class="ai-suggestion"><input type="checkbox" data-scale-key="${esc(s.dimension_key)}" data-scale-value="${s.value}" checked><span><strong>${esc(s.dimension_name||dimension(item,s.dimension_key))} · ${s.value}/5</strong><small>${s.edited?'Editada · ':''}${esc(s.reason)}</small><small>${s.evidence.map(e=>sourceLabels[e.source]||e.source).join(', ')}</small></span></label>`).join('')}${r.characters.map(s=>s.decision?`<p>${s.decision==='reject'?'Rejeitada':'Já aprovada'} · ${esc(s.category_name||s.character_name||s.dimension_name)}</p>`:`<label class="ai-suggestion"><input type="checkbox" data-character-id="${s.character_id}" checked><span><strong>${esc(s.character_name||'Personagem indisponível')}</strong><small>${s.edited?'Editada · ':''}${esc(s.reason)}</small></span></label>`).join('')}${!r.suggestions.length&&!r.intensities.length&&!r.characters.length?'<p>Nenhuma classificação específica proposta.</p>':''}</div>${r.new_categories.length?`<details><summary>Novas categorias sugeridas (${r.new_categories.length})</summary>${r.new_categories.map((x,i)=>x.decision?`<p>${esc(x.name)} · ${x.decision==="reject"?"Rejeitada":"Resolvida"}</p>`:`<div class="ai-suggestion"><span><strong>${esc(x.name)} · ${esc(dimension(item,x.dimension_key))}</strong><small>${esc(x.description)} · ${esc(x.reason)}</small>${x.possible_equivalent_category_ids.length?`<label>Categoria equivalente<select data-new-category-equivalent="${i}"><option value="">Escolha uma categoria</option>${(x.possible_equivalent_category_names||[]).map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label><button data-new-category-associate="${i}">Associar a esta categoria</button>`:''}<button data-new-category-create="${i}">Criar categoria</button><button data-new-category-reject="${i}">Rejeitar sugestão</button></span></div>`).join('')}</details>`:''}${r.new_characters.length?`<details><summary>Novos personagens sugeridos (${r.new_characters.length})</summary>${r.new_characters.map((x,i)=>x.decision?`<p>${esc(x.name)} · ${x.decision==='reject'?'Rejeitada':'Aprovada'}</p>`:`<div class="ai-suggestion"><span><strong>${esc(x.name)}</strong><small>${esc(x.description)} · ${esc(x.reason)}</small>${x.possible_equivalent_character_ids.length?`<label>Personagem equivalente<select data-new-character-equivalent="${i}"><option value="">Escolha</option>${(x.possible_equivalent_character_names||[]).map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label><button data-new-character-associate="${i}">Associar existente</button>`:''}<button data-new-character-create="${i}">Cadastrar personagem</button><button data-new-character-reject="${i}">Rejeitar sugestão</button></span></div>`).join('')}</details>`:''}${r.inconsistencies.map(x=>`<p class="warning"><b>Possível inconsistência:</b> ${esc(x.description)}</p>`).join('')}${r.missing_information.filter(x=>!item.audit||!x.includes('proposta(s)')).filter(x=>!item.identityConfirmed||!x.startsWith('Identidade não confirmada')).map(x=>`<p class="muted"><b>Informação ausente:</b> ${esc(x)}</p>`).join('')}<p class="muted">Fontes: ${(item.sources||[]).map(s=>sourceLabels[s]||s).join(', ')||'Nenhuma evidência suficiente'} · A confiança é qualitativa, não uma probabilidade.</p><footer><label class="ai-inline"><input type="checkbox" data-future> Usar esta correção em análises futuras desta série</label><div class="row">${item.state==='pending_review'||item.state==='conflict'?`<button data-action="approve">Aprovar sugestões selecionadas</button><button data-action="reject">Rejeitar</button><button data-action="ignore">Ignorar</button>`:''}${item.approvalBatch?`<button data-action="undo">Desfazer última aprovação aqui</button><button data-action="undo-batch" data-batch="${esc(item.approvalBatch)}">Desfazer lote</button>`:''}<button data-action="reanalyze">Analisar novamente</button></div></footer><p class="ai-action-message" role="status"></p></details></article>`;}
function wireResults(box,items){
  for(const card of box.querySelectorAll('.ai-result')){
    const {slug,type,id}=card.dataset;
    card.querySelectorAll('[data-quality]').forEach(b=>b.onclick=async()=>{
      const row=items.find(x=>x.id===Number(card.dataset.result)),key=b.dataset.quality;
      const body={mode:key.includes('confirm')?'confirm':'recover',...(key.startsWith('season')?{slug,season:row.temporada}:{ids:[row.id]})};
      if(b.dataset.index!==undefined)body.index=Number(b.dataset.index);
      try{await previewQuality(body,loadResults);}catch(e){toast(e.message);}
    });
    for(const b of card.querySelectorAll('[data-search-info]'))b.onclick=async()=>{
      const out=card.querySelector('[data-report]');
      if(!confirm('Consultar fontes habilitadas, incluindo wikis cadastradas, com o título deste conteúdo? A pesquisa não usa Gemini.'))return;
      out.hidden=false;b.disabled=true;
      try{await research(out,{slug,type,id},b.dataset.searchInfo==='refresh');}
      finally{b.disabled=false;}
    };
    card.querySelectorAll('[data-forward]').forEach(b=>b.onclick=async()=>{
      if(!await askConfirm('Revisar categoria','Uma correspondência exata será proposta para associação. Um nome novo poderá ser proposto para criação. A classificação continua dependendo de aprovação.'))return;
      try{await post('/api/admin/ai/reviews/'+card.dataset.result+'/forward',{index:Number(b.dataset.forward)});await openTab('review');}catch(e){toast(e.message);}
    });
    const edit=card.querySelector('[data-edit-selection]');
    if(edit)edit.onclick=()=>{
      const item=items.find(x=>x.id===Number(card.dataset.result));
      const choices=['suggestions','intensities','characters'].flatMap(group=>item.response[group].map((x,index)=>({x,group,index})));
      if(!choices.length){toast('Use os controles das novas categorias ou personagens.');return;}
      dialog(`<form><h2>Editar sugestões</h2><label>Proposta <select name="choice">${choices.map(({x},i)=>`<option value="${i}">${esc(x.category_name||x.dimension_name||x.character_name||x.name||'Proposta '+(i+1))}</option>`).join('')}</select></label>
        <label>Justificativa<textarea required name="reason" maxlength="400"></textarea></label>
        <label data-level>Intensidade <input name="level" type="number" min="1" max="5"></label>
        <p>A edição fica no histórico e continua aguardando aprovação.</p>
        <button type="button" data-dialog-close>Cancelar</button><button>Salvar edição</button></form>`);
      const form=document.querySelector('#dlg form');
      const choice=()=>choices[Number(form.elements.choice.value)];
      const show=()=>{const {x,group}=choice();form.elements.reason.value=x.reason;form.querySelector('[data-level]').hidden=group!=='intensities';form.elements.level.value=x.value||'';};
      form.elements.choice.onchange=show;show();
      form.onsubmit=async e=>{
        e.preventDefault();const {group,index}=choice();
        try{
          await post('/api/admin/ai/reviews/'+item.id+'/edit',{group,index,reason:form.elements.reason.value,value:group==='intensities'?Number(form.elements.level.value):undefined});
          form.closest('dialog').close();await loadResults();
        }catch(error){toast(error.message);}
      };
    };
    card.onchange=()=>card.dataset.editing='1';
  }
box.querySelectorAll('.ai-result').forEach(card=>{card.querySelectorAll('[data-new-character-create],[data-new-character-associate],[data-new-character-reject]').forEach(button=>button.onclick=async()=>{const index=Number(button.dataset.newCharacterCreate??button.dataset.newCharacterAssociate??button.dataset.newCharacterReject),action=button.hasAttribute('data-new-character-create')?'create':button.hasAttribute('data-new-character-associate')?'associate':'reject',payload={index,action};if(action!=='reject'&&!await askConfirm('Confirmar personagem','Uma menção não demonstra presença. Confirma o personagem neste conteúdo e autoriza a associação?'))return;if(action==='associate'){const select=[...card.querySelectorAll('[data-new-character-equivalent]')].find(x=>Number(x.dataset.newCharacterEquivalent)===index);if(!select?.value){toast('Escolha um personagem equivalente.');return;}payload.characterId=Number(select.value);}if(action==='create'){const name=await askName('Cadastrar personagem','Nome do personagem');if(!name)return;payload.name=name;}try{await post(`/api/admin/ai/reviews/${card.dataset.result}/new-character`,payload);toast('Decisão sobre personagem registrada.');await loadResults();}catch(error){toast(error.message);}});card.querySelectorAll('[data-new-category-create],[data-new-category-associate],[data-new-category-reject]').forEach(button=>button.onclick=async()=>{const index=Number(button.dataset.newCategoryCreate??button.dataset.newCategoryAssociate??button.dataset.newCategoryReject);let payload={index,action:button.hasAttribute('data-new-category-create')?'create':button.hasAttribute('data-new-category-associate')?'associate':'reject'};if(payload.action==='associate'){const select=[...card.querySelectorAll('[data-new-category-equivalent]')].find(x=>Number(x.dataset.newCategoryEquivalent)===index);if(!select?.value){toast('Escolha uma categoria equivalente.');return;}payload.categoryId=Number(select.value);}if(payload.action==='create'){const name=await askName('Criar categoria','Nome da nova categoria');if(!name)return;payload.name=name;}try{await post(`/api/admin/ai/reviews/${card.dataset.result}/new-category`,payload);toast(payload.action==='create'?'Categoria criada e associada após aprovação.':payload.action==='associate'?'Categoria existente associada.':'Sugestão de categoria rejeitada.');await loadResults();}catch(error){toast(error.message);}});});box.querySelectorAll('.ai-result').forEach(card=>card.querySelectorAll('[data-action]').forEach(button=>button.onclick=async()=>{const id=Number(card.dataset.result),action=button.dataset.action;button.disabled=true;try{if(action==='approve'){const categoryIds=[...card.querySelectorAll('[data-category-id]:checked')].map(x=>Number(x.dataset.categoryId));const intensities=[...card.querySelectorAll('[data-scale-key]:checked')].map(x=>({dimensionKey:x.dataset.scaleKey,value:Number(x.dataset.scaleValue)}));const characterIds=[...card.querySelectorAll('[data-character-id]:checked')].map(x=>Number(x.dataset.characterId));const preview=`Serão aplicadas ${categoryIds.length} categorias, ${intensities.length} intensidades e ${characterIds.length} personagens selecionados. Classificações atuais e protegidas serão preservadas.`;const ok=await confirmAction(preview);if(!ok)return;const result=await post(`/api/admin/ai/reviews/${id}/approve`,{categoryIds,intensities,characterIds,useForFuture:card.querySelector('[data-future]').checked});card.querySelector('.ai-action-message').textContent=result.conflicts?.length?`Aprovado parcialmente. ${result.conflicts.length} conflito(s) precisam de revisão.`:'Sugestões aplicadas e registradas. Você pode desfazer enquanto os metadados não forem alterados.';}
else if(action==='reject'){await post(`/api/admin/ai/reviews/${id}/reject`,{reason:'Rejeitada pelo administrador',useForFuture:card.querySelector('[data-future]').checked});card.querySelector('.ai-action-message').textContent='Sugestão rejeitada; decisão registrada.';}
else if(action==='ignore'){await post(`/api/admin/ai/reviews/${id}/ignore`);card.querySelector('.ai-action-message').textContent='Resultado ignorado.';}
else if(action==='undo-batch'){
  const batch=button.dataset.batch,url='/api/admin/ai/undo-batch',preview=await post(url,{batch});
  if(!await askConfirm('Desfazer aprovação',`Reverter as aplicações deste lote em ${preview.count} análises e reabrir as propostas?`))return;
  await post(url,{batch,confirm:preview.token});
}
else if(action==='undo'){await post(`/api/admin/ai/reviews/${id}/undo`);card.querySelector('.ai-action-message').textContent='Alterações da aprovação desfeitas.';}
else if(action==='reanalyze'){
  const {slug,type,id:targetId}=card.dataset;
  await openAIAnalysis({seriesSlug:slug,seriesName:card.querySelector('header b').textContent,targets:[{type,id:targetId}],kind:type==='series'?'series':'episodes',force:true});return;
}
await loadResults();
}catch(error){card.querySelector('.ai-action-message').textContent=`Não foi possível concluir: ${error.message}`;}finally{button.disabled=false;}}));}
function confirmAction(message){return new Promise(resolve=>dialog(`<form method="dialog"><h2>Prévia da aprovação</h2><p>${esc(message)}</p><p>As alterações são gravadas no banco local. Nenhum arquivo físico será modificado.</p><footer class="modal-actions"><button value="no">Voltar</button><button class="pri" value="yes">Confirmar alterações</button></footer></form>`,value=>resolve(value==='yes')));}
function askName(title,label){return new Promise(resolve=>dialog(`<form method="dialog"><h2>${esc(title)}</h2><label>${esc(label)}<input name="value" maxlength="120" required></label><footer class="modal-actions"><button value="cancel">Cancelar</button><button class="pri" value="yes">Salvar categoria</button></footer></form>`,value=>resolve(value==='yes'?document.querySelector('#dlg input[name=value]')?.value?.trim()||'':null)));}
function askConfirm(title,message){return new Promise(resolve=>dialog(`<form method="dialog"><h2>${esc(title)}</h2><p>${esc(message)}</p><footer class="modal-actions"><button value="no">Cancelar</button><button class="pri" value="yes">Confirmar</button></footer></form>`,value=>resolve(value==='yes')));}
function wireJobs(box){box.querySelectorAll('[data-action]').forEach(button=>button.onclick=async()=>{try{if(button.dataset.action==="retry"&&!confirm("Reenviar apenas os itens com falha ao Gemini? Pode haver cobrança."))return;box.querySelectorAll("details").forEach(d=>d.open=false);const result=await post(`/api/admin/ai/jobs/${button.dataset.job}/${button.dataset.action}`);toast(`Análise ${jobStatus[result.job.status]||result.job.status}.`);await loadResults();}catch(error){toast(error.message);}});box.querySelectorAll('[data-job-events]').forEach(details=>details.ontoggle=async()=>{if(!details.open||details.dataset.loaded)return;try{const data=await get(`/api/admin/ai/jobs/${details.dataset.jobEvents}/events`);details.dataset.loaded='1';details.querySelector('ol').innerHTML=data.events.map(e=>`<li><time>${new Date(e.created_at).toLocaleTimeString('pt-BR')}</time> ${esc(stageLabel[e.event_type]||({research:"Pesquisa",request_received:"Solicitação recebida",saved:"Resultado salvo",review:"Revisão",limit:"Limite",blocked:"Bloqueio local",cache_saved:"Resultado em cache",cache_hit:"Cache utilizado",retry:"Nova tentativa"})[e.event_type]||"Atividade")} · ${esc(e.message)}</li>`).join('')||'<li>Nenhum evento registrado.</li>';}catch(error){details.querySelector('ol').innerHTML=`<li class="error">Não foi possível carregar: ${esc(error.message)}</li>`;}});}
async function loadMemory(){const box=document.querySelector('#ai-memory');if(!box)return;try{const [p,t]=await Promise.all([get('/api/admin/ai/preferences'),get('/api/admin/ai/templates')]);box.innerHTML=`<h3>Preferências registradas</h3>${p.preferences.length?p.preferences.map(x=>`<article class="ai-job">${view==='failed'?pick(j.id):''}<div><b>${esc(x.scope_type)} · ${esc(x.scope_key||'geral')}</b><span>${esc(x.instruction)}</span></div><div><label><input type="checkbox" data-pref-active="${x.id}" ${x.active?'checked':''}> Ativa</label><button data-pref-edit="${x.id}">Editar</button><button data-pref-delete="${x.id}">Excluir</button></div></article>`).join(''):empty('Ainda não há preferências locais.') }<h3>Modelos de análise</h3>${t.templates.map(x=>`<article class="ai-job">${view==='failed'?pick(j.id):''}<div><b>${esc(x.name)} ${x.favorite?'★':''}</b><span>${esc(x.description||x.instructions)}</span></div><div><button data-template-edit="${x.id}">Editar</button><button data-template-copy="${x.id}">Duplicar</button><button data-template-favorite="${x.id}" data-fav="${x.favorite?0:1}">${x.favorite?'Desfavoritar':'Favoritar'}</button>${!x.builtin?`<button data-template-delete="${x.id}">Excluir</button>`:''}</div></article>`).join('')}<button id="ai-template-new">Criar modelo</button><button id="ai-preferences-clear">Limpar todas as preferências</button>`;
box.querySelectorAll('[data-pref-active]').forEach(e=>e.onchange=async()=>{try{await patch(`/api/admin/ai/preferences/${e.dataset.prefActive}`,{active:e.checked});toast('Preferência atualizada.');}catch(error){toast(error.message);e.checked=!e.checked;}});box.querySelectorAll('[data-pref-edit]').forEach(e=>e.onclick=()=>editPreference(p.preferences.find(x=>x.id===Number(e.dataset.prefEdit))));box.querySelectorAll('[data-pref-delete]').forEach(e=>e.onclick=async()=>{if(await askConfirm('Excluir preferência','A decisão já registrada será preservada, mas deixará de orientar análises futuras.')){await del(`/api/admin/ai/preferences/${e.dataset.prefDelete}`);await loadMemory();}});box.querySelectorAll('[data-template-edit],[data-template-copy],[data-template-favorite]').forEach(e=>e.onclick=async()=>{if(e.hasAttribute('data-template-favorite')){const item=t.templates.find(x=>x.id===Number(e.dataset.templateFavorite));await patch(`/api/admin/ai/templates/${item.id}`,{name:item.name,description:item.description,instructions:item.instructions,favorite:e.dataset.fav==='1'});}else if(e.hasAttribute('data-template-copy'))await post(`/api/admin/ai/templates/${e.dataset.templateCopy}/duplicate`);else{const item=t.templates.find(x=>x.id===Number(e.dataset.templateEdit));await editTemplate(item);}await loadMemory();});box.querySelectorAll('[data-template-delete]').forEach(e=>e.onclick=async()=>{if(await askConfirm('Excluir modelo','Este modelo deixará de aparecer nas próximas análises.')){await del(`/api/admin/ai/templates/${e.dataset.templateDelete}`);await loadMemory();}});box.querySelector('#ai-template-new').onclick=()=>editTemplate(null);box.querySelector('#ai-preferences-clear').onclick=async()=>{if(await askConfirm('Limpar preferências locais','Todas as preferências locais serão removidas.')){for(const item of p.preferences)await del(`/api/admin/ai/preferences/${item.id}`);await loadMemory();}};
}catch(error){box.textContent=`Não foi possível carregar preferências: ${error.message}`;}}
function editPreference(item){dialog(`<form method="dialog"><h2>Editar preferência da IA</h2><label>Escopo<select name="scope"><option value="global" ${item.scope_type==='global'?'selected':''}>Global</option><option value="series" ${item.scope_type==='series'?'selected':''}>Série</option><option value="content_type" ${item.scope_type==='content_type'?'selected':''}>Tipo de conteúdo</option></select></label><label>Chave do escopo<input name="scopeKey" value="${esc(item.scope_key)}" maxlength="180"><small>Para tipo de conteúdo use series ou episode. Global não usa chave.</small></label><label>Instrução<textarea name="instruction" required maxlength="1000" rows="4">${esc(item.instruction)}</textarea></label><footer class="modal-actions"><button value="cancel">Cancelar</button><button class="pri" value="save">Salvar preferência</button></footer></form>`,async value=>{if(value!=='save')return;const form=document.querySelector('#dlg form');try{await patch(`/api/admin/ai/preferences/${item.id}`,{scopeType:form.elements.scope.value,scopeKey:form.elements.scopeKey.value,instruction:form.elements.instruction.value,active:item.active});await loadMemory();}catch(error){toast(error.message);}});}
function editTemplate(item){dialog(`<form method="dialog"><h2>${item?'Editar':'Criar'} modelo de análise</h2><label>Nome<input name="name" required maxlength="100" value="${esc(item?.name||'')}"></label><label>Descrição<input name="description" maxlength="300" value="${esc(item?.description||'')}"></label><label>Instrução<textarea name="instructions" required maxlength="2000" rows="5">${esc(item?.instructions||'')}</textarea></label><label><input name="favorite" type="checkbox" ${item?.favorite?'checked':''}> Favorito</label><footer class="modal-actions"><button value="cancel">Cancelar</button><button class="pri" value="save">Salvar</button></footer></form>`,async value=>{if(value!=='save')return;const form=document.querySelector('#dlg form'),data={name:form.elements.name.value,description:form.elements.description.value,instructions:form.elements.instructions.value,favorite:form.elements.favorite.checked};try{if(item)await patch(`/api/admin/ai/templates/${item.id}`,data);else await post('/api/admin/ai/templates',data);await loadMemory();}catch(error){toast(error.message);}});}
