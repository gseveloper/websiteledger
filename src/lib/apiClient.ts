import { handleLocalFallbackRequest } from './localFallbackApi';

export type BackendMode = 'node' | 'php' | 'browser';

// Strictly in-memory session token (never written to localStorage or sessionStorage)
let authToken: string | null = null;
let detectedBackend: BackendMode | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function getBackendMode(): BackendMode {
  return detectedBackend ?? 'node';
}

export function isBrowserStorageMode(): boolean {
  return detectedBackend === 'browser';
}

function buildTargetUrl(path: string, mode: BackendMode): string {
  if (mode === 'php') {
    return `/api.php?route=${encodeURIComponent(path)}`;
  }
  return path;
}

async function tryFetchJson(
  url: string,
  method: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<{ ok: boolean; status: number; isJson: boolean; data: Record<string, unknown> }> {
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = contentType.includes('application/json');
  if (!isJson) {
    return { ok: res.ok, status: res.status, isJson: false, data: {} };
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, isJson: true, data };
}

export async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; skipAuth?: boolean } = {},
): Promise<T> {
  const method = options.method || 'GET';

  if (detectedBackend === 'browser') {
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
    headers['X-SiteLedger-Token'] = authToken;
  }

  // Initial detection or explicit PHP mode
  if (detectedBackend === 'php') {
    const phpRes = await tryFetchJson(buildTargetUrl(path, 'php'), method, headers, options.body);
    if (!phpRes.isJson) {
      throw new Error(`Unexpected response from server (${phpRes.status}).`);
    }
    if (!phpRes.ok) {
      throw new Error(String(phpRes.data?.error || `Request failed with status ${phpRes.status}`));
    }
    return phpRes.data as T;
  }

  try {
    const primaryRes = await tryFetchJson(path, method, headers, options.body);

    const isValidStatus =
      path === '/api/auth/status' &&
      primaryRes.ok &&
      primaryRes.isJson &&
      typeof primaryRes.data?.needsSetup === 'boolean';

    if (isValidStatus) {
      detectedBackend = primaryRes.data.backend === 'php' ? 'php' : 'node';
      return primaryRes.data as T;
    }

    if (primaryRes.isJson && detectedBackend === 'node') {
      if (!primaryRes.ok) {
        throw new Error(
          String(primaryRes.data?.error || `Request failed with status ${primaryRes.status}`),
        );
      }
      return primaryRes.data as T;
    }

    // If /api/* returned non-JSON (SPA HTML fallback), 404, or 405, check Hostinger PHP endpoint (/api.php)
    const missingDirectApi =
      !primaryRes.isJson ||
      (path === '/api/auth/status' && (primaryRes.status === 404 || primaryRes.status === 405));

    if (missingDirectApi) {
      try {
        const phpRes = await tryFetchJson(
          buildTargetUrl(path, 'php'),
          method,
          headers,
          options.body,
        );
        const validPhp =
          phpRes.isJson &&
          (path !== '/api/auth/status' || typeof phpRes.data?.needsSetup === 'boolean');

        if (validPhp) {
          detectedBackend = 'php';
          if (!phpRes.ok) {
            throw new Error(String(phpRes.data?.error || `Request failed with status ${phpRes.status}`));
          }
          return phpRes.data as T;
        }
      } catch (phpErr) {
        // Re-throw real server JSON errors from PHP
        if (phpErr instanceof Error && !(phpErr instanceof TypeError)) {
          if (detectedBackend === 'php') throw phpErr;
        }
      }

      // Neither Node.js nor PHP is available -> fall back to browser localStorage
      detectedBackend = 'browser';
      return handleLocalFallbackRequest<T>(
        path,
        method,
        options.body,
        options.skipAuth ? null : authToken,
      );
    }

    if (!primaryRes.ok) {
      throw new Error(
        String(primaryRes.data?.error || `Request failed with status ${primaryRes.status}`),
      );
    }
    return primaryRes.data as T;
  } catch (err) {
    if (err instanceof TypeError && path === '/api/auth/status') {
      try {
        const phpRes = await tryFetchJson(buildTargetUrl(path, 'php'), method, headers, options.body);
        if (phpRes.isJson && typeof phpRes.data?.needsSetup === 'boolean') {
          detectedBackend = 'php';
          return phpRes.data as T;
        }
      } catch {
        // Ignore and fall back
      }
      detectedBackend = 'browser';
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
