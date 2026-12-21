/**
 * Single-Codebase Dual-Deployment API & Asset Bridge
 * - On Google AI Studio (.ai.studio) / local Express dev: calls same-origin `/api/*`
 * - On GitHub Pages (e.g. /CinderellaScience/): routes `/api/*` to Vercel Hobby (`fra1`)
 *   via `VITE_API_BASE_URL` and resolves static pack assets cleanly against `BASE_URL`.
 */

export function getApiBaseUrl(): string {
  const raw = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
  return raw.trim().replace(/\/+$/, '');
}

export function apiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${cleanPath}` : cleanPath;
}

export function assetUrl(path: string): string {
  if (!path) return '';
  if (/^(https?:|blob:|data:)/i.test(path)) {
    return path;
  }

  // Strip leading `./` or `/` so subpath deployments (/CinderellaScience/) never escape root
  const normalized = path.replace(/^\.\//, '').replace(/^\/+/, '');
  const baseUrl = (import.meta.env.BASE_URL as string | undefined) || './';

  try {
    if (baseUrl === './' || baseUrl === '.') {
      return new URL(normalized, window.location.href).href;
    }
    const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    return new URL(`${cleanBase}${normalized}`, window.location.origin).href;
  } catch {
    return `./${normalized}`;
  }
}

export function apiHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(extra ?? {}),
  };
  const sessionToken = ((import.meta.env.VITE_APP_SESSION_TOKEN as string | undefined) || '').trim();
  if (sessionToken) {
    headers['x-cinderella-token'] = sessionToken;
  }
  return headers;
}
