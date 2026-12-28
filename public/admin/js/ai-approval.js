import {api} from './api.js';
import {dialog,esc,toast} from './components.js';

const post=(url,body)=>api(url,{method:'POST',body,timeout:120000});
const fields='[data-category-id],[data-scale-key],[data-character-id]';
const key=x=>x.dataset.categoryId?'c'+x.dataset.categoryId:x.dataset.characterId?'p'+x.dataset.characterId:'s'+x.dataset.scaleKey;
export class ApprovalSelection {
  constructor(){this.reset();}
  reset(filters={}){
    this.filters=filters;this.all=false;this.ids=new Set();this.exclude=new Set();this.omit={};
  }
  show(box,query){
    const filters=Object.fromEntries(query);
    delete filters.limit;delete filters.offset;
    if(JSON.stringify(filters)!==JSON.stringify(this.filters))this.reset(filters);
    for(const card of box.querySelectorAll('[data-result]')){
      const id=Number(card.dataset.result);
      card.querySelector('[data-pick]').checked=this.all?!this.exclude.has(id):this.ids.has(id);
      for(const x of card.querySelectorAll(fields))x.checked=!this.omit[id]?.includes(key(x));
    }
  }
  remember(box){
    for(const card of box.querySelectorAll('[data-result]')){
      const id=Number(card.dataset.result),checked=card.querySelector('[data-pick]').checked;
      const set=this.all?this.exclude:this.ids;
      if(checked!==this.all)set.add(id);else set.delete(id);
      const omitted=[...card.querySelectorAll(fields)].filter(x=>!x.checked).map(key);
      if(omitted.length)this.omit[id]=omitted;else delete this.omit[id];
    }
  }
  async preview(done){
    if(!this.all&&!this.ids.size)return toast('Selecione as análises que deseja aprovar.');
    const body=structuredClone({action:'approve',omit:this.omit,...(this.all?
      {filters:this.filters,exclude:[...this.exclude]}:{ids:[...this.ids]})});
    const url='/api/admin/ai/approval';
    const first=await post(url,body);
    const display=(d,page)=>{
      const node=dialog(`<form method="dialog"><h2>Conferir aprovação parcial</h2>
        <p>${d.count} propostas elegíveis em ${d.affected} de ${d.total} análises. ${d.skipped} propostas ou análises sem aplicação.</p>
        <p>${Object.entries(d.reasons).map(([k,n])=>esc(k)+' · '+n).join(' / ')}</p>
        <p>${d.conditional} propostas elegíveis dependem da identificação do conteúdo. Confira as justificativas antes de aprovar.</p>
        <p>As demais propostas permanecem com suas decisões atuais. A aprovação respeita as caixas desmarcadas.</p>
        ${d.details.map(x=>`<details><summary>#${x.id} · ${esc(x.label)}</summary>${x.items.map(i=>`<p>${esc(i.name)} — ${esc(i.status)}${i.note?' · '+esc(i.note):''}</p>`).join('')}</details>`).join('')}
        <div class="row"><button value="prev" ${page?'':'disabled'}>Anterior</button>
        ${page+1} / ${Math.max(1,Math.ceil(d.total/25))}
        <button value="next" ${(page+1)*25<d.total?'':'disabled'}>Próxima</button></div>
        <footer class="modal-actions"><button value="cancel" autofocus>Cancelar</button>
        <button class="pri" value="apply" ${d.count?'':'disabled'}>Aprovar ${d.count} propostas</button></footer></form>`,async value=>{
        try{
          if(value==='prev'||value==='next'){
            const next=page+(value==='next'?1:-1);
            const fresh=await post(url,{...body,page:next});
            if(fresh.token!==first.token)throw Error('A seleção mudou. Refaça a prévia.');
            display(fresh,next);
          }else if(value==='apply'){
            const result=await post(url,{...body,confirm:first.token});
            this.reset();
            await done(result);
          }
        }catch(e){toast(e.message);}
      });
      node.scrollTop=0;
    };
    display(first,0);
  }
}
