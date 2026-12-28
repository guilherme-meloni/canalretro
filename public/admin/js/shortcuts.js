import { pages } from './router.js';
import { get } from './api.js';
import { state } from './state.js';
import { esc } from './components.js';

export async function palette() {
  let series = [];
  try { series = (await get('/api/admin/library/series?limit=100')).series || []; } catch {}
  const commands = [...pages.map(([id,,label]) => [label, `#${id}`]), ...series.map(item => [item.name, `#serie/${encodeURIComponent(item.slug)}`])];
  const dlg = document.querySelector('#dlg'); dlg.innerHTML = `<h2>Paleta de comandos <kbd>Ctrl K</kbd></h2><input id="palette-query" placeholder="Digite para buscar" aria-label="Buscar páginas e séries"><ul id="palette-results"></ul><button data-dialog-close>Fechar</button>`; dlg.showModal();
  const input = dlg.querySelector('input'), results = dlg.querySelector('ul');
  const paint = () => { const query = input.value.toLocaleLowerCase('pt-BR'); const matches = commands.filter(([label]) => label.toLocaleLowerCase('pt-BR').includes(query)).slice(0,10); results.innerHTML = matches.map(([label,href]) => `<li><a href="${href}">${esc(label)}</a></li>`).join('') || '<li>Nenhum resultado.</li>'; };
  input.addEventListener('input', paint); input.addEventListener('keydown', event => { if (event.key === 'Enter') results.querySelector('a')?.click(); }); paint(); input.focus();
}

export function installShortcuts() {
  document.addEventListener('keydown', event => {
    const target = event.target, editing = target?.closest?.('input,textarea,select,[contenteditable="true"]');
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); palette(); return; }
    if (editing || document.querySelector('#dlg[open]')) return;
    if (event.key === 'Escape') location.hash = '#inicio';
  });
  document.querySelector('#find').addEventListener('click', palette);
  document.querySelector('#fold').addEventListener('click', () => { const app = document.querySelector('#app'); app.classList.toggle('min'); state.preferences.sidebarCollapsed = app.classList.contains('min'); });
}
