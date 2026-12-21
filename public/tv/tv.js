const $ = s => document.querySelector(s), video = $('#video'), prefKey = 'canal24h.tv.preferences.v1';
const defaults = { channel:'retro', lastChannel:true, hudSeconds:5, bannerSeconds:4, showClock:true, showIdentity:true, fit:'contain', wheelEnabled:true, invertWheel:false, wheelInterval:450, favorites:[], carrara:[], diagnostics:false };
let prefs; try { prefs={...defaults,...JSON.parse(localStorage.getItem(prefKey)||'{}')}; } catch { prefs={...defaults}; }
let catalog={channels:[],episodes:[]}, movieCatalog=[], current=prefs.channel, state=null, seq=0, busy=false, pausedByUser=false, onDemand=false, serverOffset=0, lastWheel=0, lastPauseAction=0, panelName='', hudTimer, bannerTimer, retryTimer, retryDelay=1500;
const channel=id=>catalog.channels.find(c=>c.id===id), channels=()=>catalog.channels.filter(c=>c.enabled), now=()=>Date.now()+serverOffset;
function save(){try{localStorage.setItem(prefKey,JSON.stringify(prefs));}catch{}}
function time(ms){return new Date(ms).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'});}
function toast(text){const el=$('#toast');el.textContent=text;el.classList.add('on');setTimeout(()=>el.classList.remove('on'),2400);}
async function json(url,signal){const r=await fetch(url,{cache:'no-store',signal});if(!r.ok)throw Error('http '+r.status);return r.json();}
async function refresh(){catalog=await json('/api/tv/catalog');serverOffset=Number(catalog.serverTime)-Date.now();if(!catalog.channels.some(c=>c.id===current)){current='retro';prefs.channel=current;save();}$('#clock').textContent=time(now());}
function panelOpen(){return !$('#panel').hidden;}
function banner(ch){const el=$('#banner');el.style.borderColor=ch.accent;el.innerHTML='<strong>'+String(ch.number).padStart(2,'0')+'</strong><h2></h2><p>Carregando programação…</p>';el.querySelector('h2').textContent=ch.name;el.hidden=false;clearTimeout(bannerTimer);bannerTimer=setTimeout(()=>el.hidden=true,prefs.bannerSeconds*1000);}
async function tune(id,show=true){
 if(busy)return;const ch=channel(id);if(!ch||!ch.enabled){toast(ch?.name+' está sem programação disponível.');return;}
 busy=true;current=id;prefs.channel=id;save();const ticket=++seq;if(show)banner(ch);
 try{
  const ids=ch.type==='favorites'?prefs.favorites:ch.type==='editorial'?prefs.carrara:null;
  const url='/api/tv/now/'+encodeURIComponent(id)+(ids?'?ids='+encodeURIComponent(ids.join(',')):'');
  const d=await json(url);if(ticket!==seq)return;state=d;serverOffset=Number(d.serverTime)-Date.now();
  if(!d.available){ch.enabled=false;draw();toast(d.reason||'Canal sem conteúdo.');return;}
  const src=d.stream||('/stream/canal/'+encodeURIComponent(ch.id)+'/'+d.program.id);
  const pos=Math.max(0,Number(d.position)||0), path=d.program?.caminho_arquivo||'';
  const native=Boolean(d.native);
  const target=native?src:src+(src.includes('?')?'&':'?')+'t='+pos.toFixed(2);
  if(video.getAttribute('src')!==target){video.pause();video.removeAttribute('src');video.load();video.src=target;video.load();}
  if(native){const seek=()=>{if(ticket===seq&&Number.isFinite(video.duration))video.currentTime=Math.min(pos,Math.max(0,video.duration-1));};if(video.readyState)seek();else video.addEventListener('loadedmetadata',seek,{once:true});}
  if(!pausedByUser)await video.play().catch(()=>toast('Pressione Iniciar transmissão para reproduzir.'));
  draw();
 }catch{if(ticket===seq){toast('Conexão interrompida. Tentando reconectar…');reconnect();}}
 finally{if(ticket===seq)busy=false;}
}
function reconnect(){clearTimeout(retryTimer);retryTimer=setTimeout(async()=>{try{await refresh();await tune(current,false);retryDelay=1500;}catch{retryDelay=Math.min(20000,retryDelay*1.8);reconnect();}},retryDelay);}
function draw(){
 if(!state)return;const ch=channel(current),p=state.program||{},pos=Math.max(0,Number(state.position||0)+(video.paused?0:(now()-state.serverTime)/1000)),dur=Math.max(1,Number(state.duration)||1);
 $('#channel-label').textContent=String(ch.number).padStart(2,'0')+' · '+ch.name;$('#mark-number').textContent=String(ch.number).padStart(2,'0');$('#mark-name').textContent=ch.name;$('#live-mark').classList.toggle('on',prefs.showIdentity);
 $('#program-title').textContent=p.titulo||state.reason||'Programação';$('#series-label').textContent=p.slug_serie?(p.slug_serie+' · T'+p.temporada+' E'+p.episodio).toUpperCase():'CANAL24H';$('#description').textContent=p.sinopse||'';$('#next-title').textContent=state.next?.titulo||'Programação contínua';
 $('#progress').style.width=Math.min(100,pos/dur*100)+'%';$('#timespan').textContent=state.start?time(state.start)+' – '+time(state.end):'';$('#remaining').textContent=Math.ceil(Math.max(0,dur-pos))+' s restantes';$('#clock').hidden=!prefs.showClock;$('#pause-btn').textContent=video.paused?'Reproduzir':'Pausar';
}
function hud(){if(panelOpen())return;$('#hud').hidden=false;clearTimeout(hudTimer);if(prefs.hudSeconds)hudTimer=setTimeout(()=>{if(!panelOpen())$('#hud').hidden=true;},prefs.hudSeconds*1000);}
function open(title,render){panelName=title.toLowerCase();$('#hud').hidden=true;$('#panel-title').textContent=title;$('#panel').hidden=false;render();}
function close(){panelName='';$('#panel').hidden=true;hud();}
function renderChannels(){
 const body=$('#panel-body');body.innerHTML='<div class="rows">'+catalog.channels.map(c=>'<button class="row '+(c.id===current?'current ':'')+(!c.enabled?'disabled':'')+'" data-id="'+c.id+'"><strong style="color:'+c.accent+'">'+String(c.number).padStart(2,'0')+'</strong><span></span><small></small><small></small></button>').join('')+'</div>';
 body.querySelectorAll('[data-id]').forEach(b=>{const c=channel(b.dataset.id);b.children[1].textContent=c.name;b.children[2].textContent=c.id===current?state?.program?.titulo||'Em transmissão':c.enabled?'Programação linear':'Sem conteúdo configurado';b.onclick=()=>{close();tune(c.id);};});
}
function guide(){
 const list=channels();$('#panel-body').innerHTML='<p class="muted">Horários de Brasília · últimas 2 horas e próximas 6 horas</p><div class="grid-guide"></div><button id="guide-more">Expandir intervalo</button>';
 const grid=$('#panel-body .grid-guide');grid.innerHTML=list.map(c=>'<div class="guide-row"><button data-id="'+c.id+'" style="border-left:4px solid '+c.accent+'">'+String(c.number).padStart(2,'0')+' · '+c.name+'</button><div class="guide-program"><div class="guide-time"><span>'+time(now()-7200000)+'</span><span>'+time(now())+'</span><span>'+time(now()+10800000)+'</span><span>'+time(now()+21600000)+'</span></div><b></b><small class="muted">Grade calculada pelo relógio do servidor</small></div></div>').join('');
 grid.querySelectorAll('.guide-row').forEach((r,i)=>r.querySelector('b').textContent=list[i].id===current?state?.program?.titulo||'Programação':'Programação linear');
 grid.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>{const id=b.dataset.id;close();tune(id);});$('#guide-more').onclick=()=>toast('O guia carrega seis horas por vez.');
}
function episodes(){
 const body=$('#panel-body');body.innerHTML='<div class="setting"><label>Buscar episódios</label><input id="search" placeholder="Título, temporada ou episódio"></div><div id="episode-rows" class="rows"></div>';
 const list=$('#episode-rows'),draw=q=>{const items=catalog.episodes.filter(e=>(e.titulo+' '+e.slug_serie+' '+e.temporada+' '+e.episodio).toLowerCase().includes(q.toLowerCase())).slice(0,100);list.innerHTML=items.map(e=>'<button class="row" data-ep="'+e.id+'"><strong>T'+e.temporada+' E'+e.episodio+'</strong><span></span><small>'+Math.round(e.duracao_segundos/60)+' min</small><small></small></button>').join('')||'<p class="muted">Nenhum episódio disponível.</p>';list.querySelectorAll('[data-ep]').forEach(b=>{const e=items.find(x=>String(x.id)===b.dataset.ep);b.children[1].textContent=e.titulo;b.children[3].textContent=prefs.favorites.includes(e.id)?'★ Favorito':'☆ Favoritar';b.onclick=ev=>{if(ev.offsetX>b.clientWidth*.75){const s=new Set(prefs.favorites);s.has(e.id)?s.delete(e.id):s.add(e.id);prefs.favorites=[...s];save();draw($('#search').value);}else{onDemand=true;pausedByUser=false;state={...state,program:e,position:0,duration:e.duracao_segundos,serverTime:now(),start:now(),end:now()+e.duracao_segundos*1000,next:null};++seq;video.src='/stream/canal/'+encodeURIComponent(e.slug_serie)+'/'+e.id;video.load();video.play().catch(()=>{});close();draw();toast('Sob demanda · use Voltar ao vivo para retornar.');}};});};
 $('#search').oninput=e=>draw(e.target.value);draw('');
}
async function movies(){
 open('Modo Filme',()=>{$('#panel-body').innerHTML='<p class="muted">Carregando filmes…</p>';});
 try{
  movieCatalog=await json('/api/filmes/catalogo');
  const body=$('#panel-body');
  body.innerHTML='<div class="setting"><label>Buscar filmes</label><input id="movie-search" placeholder="Título do filme"></div><div id="movie-rows" class="rows"></div>';
  const list=$('#movie-rows'),draw=q=>{const items=movieCatalog.filter(m=>m.titulo.toLowerCase().includes(q.toLowerCase())).slice(0,120);list.innerHTML=items.map(m=>'<button class="row" data-movie="'+m.id+'"><strong>FILME</strong><span></span><small>'+Math.round(m.duracao_segundos/60)+' min</small><small>Assistir</small></button>').join('')||'<p class="muted">Nenhum filme cadastrado.</p>';list.querySelectorAll('[data-movie]').forEach(b=>b.onclick=()=>playMovie(items.find(m=>String(m.id)===b.dataset.movie)));};
  $('#movie-search').oninput=e=>draw(e.target.value);draw('');
 }catch{ $('#panel-body').innerHTML='<p class="muted">Não foi possível carregar os filmes.</p>'; }
}
function playMovie(movie){
 if(!movie)return;onDemand=true;pausedByUser=false;++seq;
 state={serverTime:now(),available:true,channel:channel(current),program:movie,start:now(),end:now()+movie.duracao_segundos*1000,position:0,duration:movie.duracao_segundos,next:null};
 video.pause();video.src='/stream/filme/'+movie.id;video.load();
 if(movie.seek_nativo)video.addEventListener('loadedmetadata',()=>{if(onDemand&&video.duration)video.currentTime=0;},{once:true});
 video.play().catch(()=>toast('Pressione Iniciar transmissão para reproduzir o filme.'));close();draw();toast('Modo Filme · Voltar ao vivo retorna ao canal.');
}
function pauseAction(){
 const stamp=performance.now();if(stamp-lastPauseAction<400)return;lastPauseAction=stamp;
 if(video.paused){pausedByUser=false;video.play().catch(()=>{});}else{pausedByUser=true;video.pause();}
 $('#paused').hidden=!video.paused;draw();
}
function settings(){
 const opts=[['Canal inicial','channel',catalog.channels.map(c=>[c.id,c.name])],['Tempo do HUD','hudSeconds',[['3','3 s'],['5','5 s'],['8','8 s'],['10','10 s'],['0','Nunca']]],['Proporção','fit',[['contain','Original'],['cover','Preencher com corte'],['fill','Esticar']]]];
 const checks=[['Retomar último canal','lastChannel'],['Exibir relógio','showClock'],['Identificação do canal','showIdentity'],['CH+/CH− pelo wheel','wheelEnabled'],['Inverter CH+ e CH−','invertWheel']];
 $('#panel-body').innerHTML='<div class="settings">'+opts.map(([label,key,values])=>'<label class="setting">'+label+'<select data-key="'+key+'">'+values.map(v=>'<option value="'+v[0]+'" '+(String(prefs[key])===String(v[0])?'selected':'')+'>'+v[1]+'</option>').join('')+'</select></label>').join('')+checks.map(([label,key])=>'<label class="setting">'+label+'<input type="checkbox" data-key="'+key+'" '+(prefs[key]?'checked':'')+'></label>').join('')+'</div><div class="actions" style="margin-top:1em"><button id="calibrate">Configurar controle remoto</button><button id="diag">Diagnóstico</button><button id="reset">Restaurar preferências</button><a class="setting" href="/">Sair do modo TV</a></div><p class="muted">Viewport '+innerWidth+' × '+innerHeight+' · '+navigator.userAgent+'</p>';
 $('#panel-body').querySelectorAll('[data-key]').forEach(el=>el.onchange=()=>{const k=el.dataset.key;prefs[k]=el.type==='checkbox'?el.checked:el.value;save();video.style.objectFit=prefs.fit;});$('#calibrate').onclick=calibrate;$('#diag').onclick=diagnostics;$('#reset').onclick=()=>{prefs={...defaults};save();settings();};
}
function diagnostics(){open('Diagnóstico',()=>{$('#panel-body').innerHTML='<p>Canal '+(channel(current)?.name||'')+' · vídeo '+Math.floor(video.currentTime||0)+' s · deslocamento relógio '+Math.round(serverOffset)+' ms · viewport '+innerWidth+' × '+innerHeight+'</p><p class="muted">'+navigator.userAgent+'</p><pre id="event-log"></pre>';$('#event-log').textContent=JSON.stringify(events.slice(-20),null,2);});}
const events=[];function log(e){if(!prefs.diagnostics)return;events.push({type:e.type,key:e.key,code:e.code,keyCode:e.keyCode,deltaX:e.deltaX,deltaY:e.deltaY,deltaMode:e.deltaMode,x:e.clientX,y:e.clientY});if(events.length>40)events.shift();}
function calibrate(){
 open('Configurar controle remoto',()=>{let phase=0,readings=[];const labels=['Pressione CH+','Pressione CH−','Pressione Play/Pause','Pressione OK'];$('#panel-body').innerHTML='<h3 id="step"></h3><p id="result" class="muted"></p><button id="next">Avançar etapa</button><button id="invert">Inverter CH+ e CH−</button><button id="done">Concluir</button>';const update=()=>{$('#step').textContent=labels[phase]||'Calibração concluída';$('#result').textContent=JSON.stringify(readings);};update();$('#next').onclick=()=>{phase=Math.min(4,phase+1);update();};$('#invert').onclick=()=>{prefs.invertWheel=!prefs.invertWheel;save();};$('#done').onclick=()=>close();const capture=e=>{if(phase===0&&e.type==='wheel'||phase===1&&e.type==='wheel'||phase===2&&e.type==='keyup'&&(e.keyCode===10252||/play/i.test(e.key))||phase===3&&e.type==='click'){readings.push({step:labels[phase],type:e.type,key:e.key,keyCode:e.keyCode,deltaX:e.deltaX,deltaY:e.deltaY,deltaMode:e.deltaMode});phase=Math.min(4,phase+1);update();}};document.addEventListener('wheel',capture,true);document.addEventListener('keyup',capture,true);document.addEventListener('click',capture,true);$('#done').onclick=()=>{document.removeEventListener('wheel',capture,true);document.removeEventListener('keyup',capture,true);document.removeEventListener('click',capture,true);close();toast('Calibração concluída.');};});
}
function step(dir){const a=channels();if(a.length<2)return;const i=a.findIndex(c=>c.id===current);tune(a[(i+dir+a.length)%a.length].id);}
document.addEventListener('wheel',e=>{log(e);if(panelOpen()||onDemand||!prefs.wheelEnabled)return;const unit=e.deltaMode===1?16:e.deltaMode===2?innerHeight:1,y=e.deltaY*unit,x=e.deltaX*unit;if(!y||Math.abs(y)<Math.abs(x)||performance.now()-lastWheel<prefs.wheelInterval)return;lastWheel=performance.now();if(e.cancelable)e.preventDefault();let d=y<0?1:-1;if(prefs.invertWheel)d=-d;step(d);},{passive:false});
document.addEventListener('pointermove',e=>{log(e);if(Math.abs(e.movementX||0)+Math.abs(e.movementY||0)>3)hud();},{passive:true});
document.addEventListener('keyup',e=>{log(e);if(e.target?.matches?.('input,select,textarea,[contenteditable=true]'))return;const k=String(e.key||'').toLowerCase();if(e.keyCode===10252||k==='mediaplaypause'||k===' '){e.preventDefault();pauseAction();hud();return;}if(e.key==='PageUp')step(1);else if(e.key==='PageDown')step(-1);else if(e.key==='Escape'&&panelOpen())close();else if(k==='g')open('Guia de programação',guide);else if(k==='c')open('Canais',renderChannels);else if(k==='m')open('Configurações',settings);else if(k==='d')diagnostics();else if(k==='f')full();else if(k==='l')live();else if(e.key==='Enter')hud();});
document.addEventListener('click',e=>{log(e);if(!e.target.closest('button,a,input,select'))hud();});
async function full(){try{const root=$('#stage'),request=root.requestFullscreen||root.webkitRequestFullscreen;if(document.fullscreenElement||document.webkitFullscreenElement)(document.exitFullscreen||document.webkitExitFullscreen)?.call(document);else if(request)await request.call(root);else toast('Tela cheia indisponível.');}catch{toast('A televisão não permitiu tela cheia.');}}
function live(){onDemand=false;pausedByUser=false;$('#paused').hidden=true;tune(current,false);}
document.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>{const a=b.dataset.action;if(a==='close')close();else if(a==='channels')open('Canais',renderChannels);else if(a==='guide')open('Guia de programação',guide);else if(a==='episodes')open('Episódios',episodes);else if(a==='movies')movies();else if(a==='settings')open('Configurações',settings);else if(a==='fullscreen')full();else if(a==='live')live();else if(a==='pause')pauseAction();});
$('#stage').addEventListener('dblclick',event=>{event.preventDefault();});
$('#start').onclick=async()=>{ $('#welcome').hidden=true;await full();pausedByUser=false;tune(current,false);hud();};
video.addEventListener('playing',()=>{$('#welcome').hidden=true;$('#paused').hidden=true;});video.addEventListener('error',()=>{if(video.src)toast('Arquivo ausente ou formato não compatível.');});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh().then(()=>{if(!pausedByUser&&!onDemand)tune(current,false);}).catch(reconnect);});
setInterval(()=>{if(state){draw();$('#clock').textContent=time(now());if(!pausedByUser&&!onDemand&&now()>=state.end-700)tune(current,false);}},1000);
(async()=>{try{await refresh();video.style.objectFit=prefs.fit;await tune(current,false);$('#welcome').hidden=true;hud();}catch{toast('Não foi possível conectar ao servidor.');reconnect();}})();
