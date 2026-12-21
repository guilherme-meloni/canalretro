export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let toastTimer;
export function toast(message) { const node = document.querySelector('#toast'); node.textContent = message; clearTimeout(toastTimer); toastTimer = setTimeout(() => node.textContent = '', 3200); }
export function setLoading(node, text = 'Carregando…') { node.innerHTML = `<p class="tc" role="status">${esc(text)}</p>`; }
export function empty(message, action = '') { return `<div class="empty-state"><p>${esc(message)}</p>${action}</div>`; }
export function dialog(content, onClose) { const node = document.querySelector('#dlg'); node.onclose = null; node.innerHTML = content; node.returnValue = ''; node.showModal(); node.onclose = () => { const value = node.returnValue; onClose?.(value, node); }; return node; }
export function confirmDialog(message, onConfirm) { dialog(`<form method="dialog"><h2>Confirmar ação</h2><p>${esc(message)}</p><div class="row"><button class="pri" value="yes">Confirmar</button><button value="no">Cancelar</button></div></form>`, value => { if (value === 'yes') onConfirm(); }); }
