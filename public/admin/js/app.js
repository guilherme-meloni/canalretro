import { get, post } from './api.js';
import { toast, esc } from './components.js';
import { installShortcuts } from './shortcuts.js';
import { route } from './router.js';
import { state } from './state.js';

function applyVisualPreferences(){document.documentElement.dataset.density=state.preferences.density||'normal';document.documentElement.dataset.fontSize=state.preferences.fontSize||'normal';}
async function updateAIIndicator(){const node=document.querySelector('#ai-global-state');if(!node)return;try{const data=await get('/api/admin/ai/activity'),job=data.job,assistant=data.assistant;if(job?.status==='running'){node.textContent=job.stage==='sending'?'IA · Aguardando Gemini':`IA · Analisando ${job.processed}/${job.requested}`;node.dataset.state=job.stage==='sending'?'waiting':'active';}else if(job?.status==='queued'){node.textContent='IA · Na fila';node.dataset.state='active';}else if(job?.status==='paused'){node.textContent='IA · Pausada';node.dataset.state='paused';}else if(job?.status==='failed'){node.textContent='IA · Erro';node.dataset.state='error';}else if(data.pending){node.textContent=`IA · ${data.pending} ${data.pending===1?'análise':'análises'} para revisar`;node.dataset.state='review';}else if(!assistant?.assistanceEnabled){node.textContent='IA · Desativada';node.dataset.state='off';}else if(!assistant?.credentialConfigured){node.textContent='IA · Sem chave';node.dataset.state='error';}else{node.textContent='IA · Disponível';node.dataset.state='ready';}}catch{node.textContent='IA · Indisponível';node.dataset.state='error';}}

let activated = false;
function activate() {
  if (activated) return; activated = true; applyVisualPreferences();
  installShortcuts(); document.querySelector('#logout').addEventListener('click', async () => { try { await post('/api/admin/logout'); } finally { authView(false); } });
  document.addEventListener('click', event => { if (event.target.closest('[data-dialog-close]')) document.querySelector('#dlg').close(); if (event.target.closest('[data-retry]')) route(); });
  const clock = document.querySelector('#clock'), tick = () => clock.textContent = new Date().toLocaleTimeString('pt-BR'); tick(); setInterval(tick,1000);document.querySelector('#ai-global-state').onclick=()=>location.hash='#revisoes';window.addEventListener('ai-updated',updateAIIndicator);void updateAIIndicator();setInterval(updateAIIndicator,5000);
  window.addEventListener('hashchange', route); window.addEventListener('studio:auth-expired', () => authView(false));
}

function authView(needsSetup) {
  const app = document.querySelector('#app'), auth = document.querySelector('#auth'); app.hidden = true; auth.hidden = false;
  auth.innerHTML = `<div class="auth-card"><div class="logo">CanalRetro<b>Studio</b></div><div class="check"></div><h1>${needsSetup ? 'Primeiro acesso' : 'Acesso administrativo'}</h1><p>${needsSetup ? 'Crie a senha para proteger as ferramentas do CanalRetro.' : 'Entre para abrir o painel de desenvolvimento.'}</p><form id="auth-form"><label>Senha<input type="password" name="password" autocomplete="${needsSetup ? 'new-password' : 'current-password'}" minlength="8" required autofocus></label><button class="pri" type="submit">${needsSetup ? 'Criar senha' : 'Entrar'}</button><p id="auth-error" class="error" role="alert"></p></form><p class="tc">Ambiente DEV · ${esc(location.host)}</p></div>`;
  auth.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault(); const button = event.currentTarget.querySelector('button'), password = new FormData(event.currentTarget).get('password'); button.disabled = true;
    try { if (needsSetup) { await post('/admin/setup',{password}); authView(false); toast('Senha criada. Entre para continuar.'); }
      else { await post('/api/admin/login',{password}); auth.hidden = true; app.hidden = false; activate(); await route(); }
    } catch (error) { auth.querySelector('#auth-error').textContent = error.message; }
    finally { button.disabled = false; }
  });
}
async function boot() {
  applyVisualPreferences();
  try { const setup = await get('/api/admin/check-setup'); if (setup.needsSetup) { authView(true); return; }
    try { await get('/api/admin/status'); } catch (error) { if (error.status === 401) { authView(false); return; } throw error; }
    document.querySelector('#auth').hidden = true; document.querySelector('#app').hidden = false;
    activate(); await route();
  } catch (error) { document.querySelector('#auth').hidden = false; document.querySelector('#auth').innerHTML = `<div class="auth-card"><h1>CanalRetro Studio</h1><p class="error">${esc(error.message)}</p><button onclick="location.reload()">Tentar novamente</button></div>`; }
}
boot();
