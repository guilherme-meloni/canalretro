import { state, cleanupPage } from './state.js';
import { cancelRequests } from './api.js';
import { esc } from './components.js';
import * as dashboard from './pages/dashboard.js';
import * as transmission from './pages/transmission.js';
import * as library from './pages/library.js';
import * as series from './pages/series.js';
import * as bumpers from './pages/bumpers.js';
import * as schedule from './pages/schedule.js';
import * as reviews from './pages/reviews.js';
import * as matching from './pages/matching.js';
import * as scanner from './pages/scanner.js';
import * as settings from './pages/settings.js';
import * as organization from './pages/organization.js';

export const pages = [
  ['inicio','VG','Visão geral',dashboard.render], ['transmissao','TX','Transmissão',transmission.render], ['biblioteca','BI','Biblioteca',library.render],
  ['bumpers','ED','Editor de bumpers',bumpers.render], ['programacao','PR','Programação',schedule.render], ['revisoes','IA','Revisões de IA',reviews.render],
  ['correspondencia','CE','Correspondência',matching.render], ['scanner','SC','Varredura do acervo',scanner.render], ['organizacao','OR','Organização',organization.render], ['ajustes','AJ','Configurações',settings.render]
];
let routeGeneration = 0;
export async function route() {
  const generation = ++routeGeneration;
  const raw = decodeURIComponent(location.hash.slice(1) || 'inicio'), hash = raw.split('?')[0]; state.route = raw; cleanupPage(); cancelRequests();
  const main = document.querySelector('#main'); main.setAttribute('aria-busy','true');
  document.querySelector('#nav').innerHTML = pages.map(([id, glyph, label]) => `<a href="#${id}" ${hash === id || (id === 'biblioteca' && hash.startsWith('serie/')) ? 'aria-current="page"' : ''} title="${label}"><i>${glyph}</i><span>${label}</span></a>`).join('');
  main.innerHTML = '<section class="route-loading" role="status" aria-live="polite">Carregando tela…</section>';
  try {
    if (hash.startsWith('serie/')) await series.render(decodeURIComponent(hash.slice(6)));
    else {
      const page = pages.find(candidate => candidate[0] === hash);
      if (!page) {
        main.innerHTML = `<section><h1>Tela não encontrada</h1><p>A rota <code>${esc(hash)}</code> não corresponde a uma página disponível.</p><a href="#inicio"><button class="pri">Ir para Visão geral</button></a></section>`;
      } else await page[3]();
    }
  } catch (error) {
    if (generation !== routeGeneration) return;
    const activeMain = document.querySelector('#main');
    if (activeMain) activeMain.innerHTML = `<section><h1>Não foi possível abrir esta tela</h1><p>${esc(String(error.message || error))}</p><button data-retry>Recarregar</button></section>`;
  }
  finally { if (generation === routeGeneration) { const activeMain = document.querySelector('#main'); activeMain?.setAttribute('aria-busy','false'); activeMain?.focus({ preventScroll: true }); } }
}
