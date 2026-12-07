let inMemoryCsrfToken = '';
let phpEndpointMode = false;

export function setCsrfToken(token: string | undefined | null): void {
  inMemoryCsrfToken = typeof token === 'string' ? token : '';
}

export function clearCsrfToken(): void {
  inMemoryCsrfToken = '';
}

export function toPhpUrl(inputUrl: string): string {
  const match = /^\/?api\/([a-z0-9_-]+)(.*)$/i.exec(inputUrl);
  if (!match) return inputUrl;
  const endpoint = match[1];
  const rest = match[2] || '';
  if (rest.startsWith('.php')) return inputUrl;
  return `api/${endpoint}.php${rest}`;
}

export function resolveApiUrl(inputUrl: string): string {
  return phpEndpointMode ? toPhpUrl(inputUrl) : inputUrl;
}

export function markPhpEndpointMode(): void {
  phpEndpointMode = true;
}

export async function apiFetch(inputUrl: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');

  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && inMemoryCsrfToken) {
    headers.set('X-CSRF-Token', inMemoryCsrfToken);
  }

  const reqInit: RequestInit = {
    ...init,
    credentials: 'include',
    headers,
  };

  if (phpEndpointMode) {
    return fetch(toPhpUrl(inputUrl), reqInit);
  }

  const res = await fetch(inputUrl, reqInit);
  if (res.status === 404) {
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const phpRes = await fetch(toPhpUrl(inputUrl), reqInit);
      if (phpRes.status !== 404 || (phpRes.headers.get('content-type') || '').includes('application/json')) {
        phpEndpointMode = true;
      }
      return phpRes;
    }
  }

  return res;
}
