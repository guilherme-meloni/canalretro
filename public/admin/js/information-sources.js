import {api,get,post} from './api.js';
import {esc,toast} from './components.js';

const endpoint='/api/admin/ai/';
const date=t=>t?new Date(t).toLocaleString('pt-BR'):'Nunca';
const field={title:'Título',original:'Título original',number:'Número',season:'Temporada',date:'Data',summary:'Resumo',minutes:'Minutos',production:'Produção',absolute:'Posição absoluta',characters:'Personagens',events:'Eventos',genres:'Gêneros',aliases:'Outros nomes',imdb:'IMDb',tmdb:'TMDB',series:'Série',setting:'Cenário',continuity:'Continuidade',id:'Identificador'};
function link(url,name){
  try{if(new URL(url).protocol==='https:')return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>`;}catch{}
  return esc(name);
}
export function report(r,selectable=false){
  if(!r)return '<p>Sem pesquisa registrada. Pesquise pelo título ou confira a identificação.</p>';
  return `<p><b>${esc(r.identity==='Identidade confirmada'?'Identidade local confirmada':r.identity)}</b> · ${esc(r.title)} · ${r.requests} consultas externas</p>
   ${r.checks.map(x=>`<p>${esc(x.name)} · ${esc(x.status)}</p>`).join('')}
   ${r.conflicts.length?`<p class="warning">Fontes conflitantes em ${r.conflicts.map(k=>field[k]||esc(k)).join(', ')}. Compare os valores antes de aprovar.</p>`:''}
   ${r.candidates.map(x=>`<details><summary>${esc(x.title)} · ${esc(x.source)} · ${esc(x.kind)}</summary>
    <p>${link(x.url,'Abrir fonte')} · ${esc(x.license)} · ${date(x.at)}</p>
    ${Object.entries(x).filter(([k,v])=>Object.hasOwn(field,k)&&v!=null&&v!=='').map(([k,v])=>`<p><b>${field[k]}</b> ${esc(String(v))}</p>`).join('')}
    <small>${esc(x.differences.join(' · '))}</small>
    ${selectable?`<button data-select-source="${esc(x.url)}">Usar esta identificação na próxima pesquisa</button>`:''}</details>`).join('')||(r.requests?'<p>Nenhuma correspondência externa disponível.</p>':'')}
    ${(r.references||[]).map(x=>link(x.url,'IMDb '+x.id)+' via '+link(x.via,'catálogo público')).join(' · ')}
    ${r.facts.length?`<details><summary>Informações selecionadas</summary>${r.facts.map(f=>`<p>${field[f.key]||esc(f.key)} · ${esc(f.value)} · ${link(f.url,f.source)}</p>`).join('')}</details>`:''}`;
}
export async function research(box,target,refresh=false,only=''){
  box.innerHTML='<p role="status">Pesquisando fontes habilitadas…</p>';
  try{
    const r=await api(endpoint+'research',{method:'POST',body:{...target,refresh,only},timeout:180000});
    box.innerHTML=report(r,!only);
    box.querySelectorAll('[data-select-source]').forEach(b=>b.onclick=async()=>{
      try{
        await post(endpoint+'identification',{...target,url:b.dataset.selectSource});
        toast('Escolha salva para a pesquisa. Nenhum metadado aprovado foi alterado.');
      }catch(e){toast(e.message);}
    });
  }catch(e){box.textContent=e.message;}
}
export function mountSources(parent,slug=''){
  if(!parent)return;
  const panel=document.createElement('details');
  panel.className='information-sources';
  panel.innerHTML='<summary>Fontes de informação</summary><div></div>';
  parent.append(panel);
  const box=panel.querySelector('div');
  async function load(){
    try{
      const {sources}=await get(endpoint+'sources?slug='+encodeURIComponent(slug));
      box.innerHTML=`<p>Consultas públicas opcionais. Testar envia o nome da série ou um termo de exemplo. A pesquisa não inicia o Gemini.</p>
        <input type="search" placeholder="Filtrar fontes" aria-label="Filtrar fontes">
        ${sources.map(s=>`<section data-source="${esc(s.key)}"><label><input type="checkbox" ${s.enabled?'checked':''}> ${esc(s.name)} · ${esc(s.language)}</label>
          <small>${esc(s.kind)} · ${esc(s.license)} · ${s.count} consultas em cache · ${date(s.check?.at)} · ${esc(s.check?.status||'Sem consulta')}</small>
          <label>Prioridade <input type="number" min="0" max="99" value="${s.priority}"></label>
          <button data-save>Salvar</button><button data-test>Testar conexão</button></section>`).join('')}
        <p>IMDb · links por identificador público, sem API paga.</p>
        ${slug?`<details><summary>Cadastrar fonte da série</summary><form>
          <label>Nome <input name="sourceName" required maxlength="70"></label>
          <label>Tipo <select name="format"><option value="mediawiki">Wiki MediaWiki</option><option value="json">API oficial JSON</option></select></label>
          <label>Endpoint HTTPS <input name="endpoint" type="url" placeholder="https://wiki.exemplo.org/w/api.php" required></label>
          <label>Idioma <input name="language" value="en" required></label>
          <label>Licença <input name="license" required></label>
          <label><input type="checkbox" name="authorized" required> Confirmei permissão para acesso automatizado, cache e uso dos trechos pela IA.</label>
          <button>Cadastrar</button></form></details>
          <button data-search>Pesquisar fontes</button><button data-refresh>Atualizar metadados em cache</button>`:''}
        <div data-output></div>`;
      const output=box.querySelector('[data-output]'),target={slug,id:slug||'probe',type:'series'};
      box.querySelector('[type=search]').oninput=e=>box.querySelectorAll('section').forEach(s=>s.hidden=!s.textContent.toLowerCase().includes(e.target.value.toLowerCase()));
      for(const row of box.querySelectorAll('section')){
        const key=row.dataset.source;
        row.querySelector('[data-save]').onclick=async()=>{
          try{await post(endpoint+'sources',{slug,source:{key,enabled:row.querySelector('[type=checkbox]').checked,priority:Number(row.querySelector('[type=number]').value)}});await load();toast('Fonte atualizada.');}catch(e){toast(e.message);}
        };
        row.querySelector('[data-test]').onclick=()=>research(output,target,true,key);
      }
      if(slug){
        box.querySelector('[data-search]').onclick=()=>research(output,target);
        box.querySelector('[data-refresh]').onclick=()=>research(output,target,true);
        box.querySelector('form').onsubmit=async e=>{
          e.preventDefault();const data=Object.fromEntries(new FormData(e.target));
          try{await post(endpoint+'sources',{slug,source:{name:data.sourceName,format:data.format,language:data.language,license:data.license,endpoint:data.endpoint,authorized:!!data.authorized,enabled:true,priority:10}});await load();}catch(err){toast(err.message);}
        };
      }
    }catch(e){box.textContent=e.message;}
  }
  panel.ontoggle=()=>{if(panel.open)void load();};
}
