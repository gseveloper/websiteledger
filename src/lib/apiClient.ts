import { handleLocalFallbackRequest } from './localFallbackApi';

// Strictly in-memory session token (never written to localStorage or sessionStorage)
let authToken: string | null = null;
let browserFallbackActive = false;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function isBrowserStorageMode(): boolean {
  return browserFallbackActive;
}

export async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; skipAuth?: boolean } = {},
): Promise<T> {
  const method = options.method || 'GET';

  if (browserFallbackActive) {
    return handleLocalFallbackRequest<T>(
      path,
      method,
      options.body,
      options.skipAuth ? null : authToken,
    );
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (!options.skipAuth && authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  try {
    const res = await fetch(path, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const isMissingApiOnStaticHost =
      (!isJson && (res.status === 404 || res.status === 405 || res.ok)) ||
      (path === '/api/auth/status' && (res.status === 404 || res.status === 405));

    // Static hosting (e.g., Hostinger/Netlify/Vercel serving only dist/) has no Node.js server.ts running
    if (isMissingApiOnStaticHost) {
      browserFallbackActive = true;
      return handleLocalFallbackRequest<T>(
        path,
        method,
        options.body,
        options.skipAuth ? null : authToken,
      );
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Request failed with status ${res.status}`);
    }
    return data as T;
  } catch (err) {
    // Network unreachable on static/offline environments during initial check
    if (err instanceof TypeError && path === '/api/auth/status') {
      browserFallbackActive = true;
      return handleLocalFallbackRequest<T>(
        path,
        method,
        options.body,
        options.skipAuth ? null : authToken,
      );
    }
    throw err;
  }
}
