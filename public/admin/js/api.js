const active = new Set();
export class ApiError extends Error { constructor(message, status = 0) { super(message); this.status = status; } }
export async function api(url, options = {}) {
  const controller = new AbortController(); active.add(controller);
  const timeout = setTimeout(() => controller.abort(new DOMException('A requisição excedeu o tempo limite.', 'TimeoutError')), options.timeout || 12000);
  try {
    const response = await fetch(url, { ...options, credentials: 'same-origin', signal: options.signal || controller.signal,
      headers: { ...(options.body ? { 'content-type': 'application/json' } : {}), ...(options.headers || {}) },
      body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body });
    if (response.status === 401 || response.status === 403) {
      const path = new URL(url, location.href).pathname;
      const authenticationRoute = path === '/api/admin/login' || path === '/api/admin/check-setup' || path === '/admin/setup';
      if (!authenticationRoute) window.dispatchEvent(new CustomEvent('studio:auth-expired', { detail: response.status }));
      const message = authenticationRoute && path === '/api/admin/login' ? 'Senha incorreta.' : response.status === 401 ? 'Sua sessão terminou. Entre novamente.' : 'Acesso não autorizado.';
      throw new ApiError(message, response.status);
    }
    const type = response.headers.get('content-type') || '';
    const data = type.includes('json') ? await response.json() : await response.text();
    if (!response.ok) throw new ApiError(data?.error || data || `Falha HTTP ${response.status}`, response.status);
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw new ApiError('O servidor demorou para responder. Tente novamente.');
    throw new ApiError('Não foi possível conectar ao servidor. Verifique se o ambiente DEV está ativo.');
  } finally { clearTimeout(timeout); active.delete(controller); }
}
export const cancelRequests = () => { for (const controller of active) controller.abort(); active.clear(); };
export const get = url => api(url);
export const post = (url, body = {}) => api(url, { method: 'POST', body });
export const patch = (url, body) => api(url, { method: 'PATCH', body });
export const put = (url, body) => api(url, { method: 'PUT', body });
export const del = url => api(url, { method: 'DELETE' });
