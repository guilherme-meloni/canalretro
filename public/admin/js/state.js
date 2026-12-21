export const state = { userReady: false, route: 'inicio', series: [], selectedStation: 'retro', timers: new Set(), cleanups: new Set(), preferences: readPreferences() };
function readPreferences() { try { return JSON.parse(localStorage.getItem('cr-studio-preferences') || '{}'); } catch { return {}; } }
export function savePreferences(patch) { state.preferences = { ...state.preferences, ...patch }; try { localStorage.setItem('cr-studio-preferences', JSON.stringify(state.preferences)); } catch {} }
export function cleanupPage() { for (const timer of state.timers) { clearInterval(timer); clearTimeout(timer); } state.timers.clear(); for (const fn of state.cleanups) fn(); state.cleanups.clear(); }
export function timer(fn, ms) { const id = setInterval(fn, ms); state.timers.add(id); return id; }
export function cleanup(fn) { state.cleanups.add(fn); }
