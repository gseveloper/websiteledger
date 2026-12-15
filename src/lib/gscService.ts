import type { GscDailyMetric, GscTopQuery } from '../types/erp';

export interface GscSessionToken {
  email: string;
  accessToken: string;
  connectedAt: number;
}

export interface GscSiteEntry {
  siteUrl: string;
  permissionLevel: string;
}

export interface GscAnalyticsResult {
  clicks: number;
  impressions: number;
  ctr: number;
  avgPosition: number;
  dailyMetrics: GscDailyMetric[];
  topQueries: GscTopQuery[];
  syncedAt: string;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            hint?: string;
            prompt?: string;
            callback: (resp: { access_token?: string; error?: string; error_description?: string }) => void;
          }) => { requestAccessToken: (override?: { prompt?: string; hint?: string }) => void };
        };
      };
    };
  }
}

const gscTokenCache = new Map<string, GscSessionToken>();

export function hasGscClientId(): boolean {
  return Boolean(import.meta.env.VITE_GSC_CLIENT_ID);
}

export function clearGscTokenCache(): void {
  gscTokenCache.clear();
}

export function getCachedGscToken(email: string): GscSessionToken | null {
  const normalized = email.trim().toLowerCase();
  const entry = gscTokenCache.get(normalized);
  if (!entry) return null;
  if (Date.now() - entry.connectedAt > 50 * 60 * 1000) {
    gscTokenCache.delete(normalized);
    return null;
  }
  return entry;
}

function loadGisScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-gis="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Identity script.')));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.gis = 'true';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Identity script.'));
    document.head.appendChild(script);
  });
}

/**
 * Connects any Gmail account directly via Google Identity Services (no Firebase required).
 * Requires VITE_GSC_CLIENT_ID in .env for live OAuth popup sync; otherwise users can use
 * instant GSC CSV Upload or Manual Traffic Update.
 */
export async function connectGscGmailAccount(loginHintEmail?: string): Promise<GscSessionToken> {
  const clientId = String(import.meta.env.VITE_GSC_CLIENT_ID || '').trim();
  if (!clientId) {
    throw new Error(
      'Live Google Search Console OAuth requires VITE_GSC_CLIENT_ID in your local .env file. You can use "Import GSC CSV" or "Update Metrics Manually" right now without any Google Cloud setup.',
    );
  }

  await loadGisScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google Identity Services failed to initialize.');
  }

  const accessToken = await new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/userinfo.email',
      hint: loginHintEmail?.trim() || undefined,
      prompt: 'select_account',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google authorization cancelled.'));
          return;
        }
        resolve(resp.access_token);
      },
    });
    client.requestAccessToken({ prompt: 'select_account', hint: loginHintEmail?.trim() || undefined });
  });

  // Resolve the chosen Gmail address
  let email = (loginHintEmail || '').trim().toLowerCase();
  try {
    const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (infoRes.ok) {
      const info = (await infoRes.json()) as { email?: string };
      if (info.email) email = info.email.toLowerCase();
    }
  } catch {
    // Keep hint email if userinfo lookup fails
  }

  const session: GscSessionToken = {
    email: email || 'connected-gmail',
    accessToken,
    connectedAt: Date.now(),
  };
  gscTokenCache.set(session.email, session);
  return session;
}

export async function fetchGscSites(accessToken: string): Promise<GscSiteEntry[]> {
  const response = await fetch('https://www.googleapis.com/webmasters/v3/sites', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(
      body?.error?.message || `Google Search Console API returned status ${response.status}.`,
    );
  }
  const data = await response.json();
  const entries: GscSiteEntry[] = Array.isArray(data.siteEntry)
    ? data.siteEntry.map((item: { siteUrl?: string; permissionLevel?: string }) => ({
        siteUrl: String(item.siteUrl || ''),
        permissionLevel: String(item.permissionLevel || ''),
      }))
    : [];
  return entries.filter((e) => e.siteUrl.length > 0);
}

function formatIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function fetchGscAnalytics(
  accessToken: string,
  siteUrl: string,
  days = 28,
): Promise<GscAnalyticsResult> {
  const end = new Date();
  end.setDate(end.getDate() - 1);
  const start = new Date(end);
  start.setDate(end.getDate() - Math.min(Math.max(days, 7), 89));

  const startDate = formatIsoDate(start);
  const endDate = formatIsoDate(end);
  const encodedSite = encodeURIComponent(siteUrl);
  const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodedSite}/searchAnalytics/query`;

  const [dailyRes, queryRes] = await Promise.all([
    fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ startDate, endDate, dimensions: ['date'], rowLimit: 90 }),
    }),
    fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ startDate, endDate, dimensions: ['query'], rowLimit: 20 }),
    }),
  ]);

  if (!dailyRes.ok) {
    const body = await dailyRes.json().catch(() => ({}));
    throw new Error(body?.error?.message || `Search Console query failed (${dailyRes.status}).`);
  }

  const dailyJson = await dailyRes.json();
  const queryJson = queryRes.ok ? await queryRes.json() : { rows: [] };

  const rawDaily = Array.isArray(dailyJson.rows) ? dailyJson.rows : [];
  const dailyMetrics: GscDailyMetric[] = rawDaily.slice(0, 90).map(
    (row: { keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number }) => ({
      date: String(row.keys?.[0] || '').slice(0, 20),
      clicks: Math.round(Number(row.clicks || 0)),
      impressions: Math.round(Number(row.impressions || 0)),
      ctr: Number((Number(row.ctr || 0) * 100).toFixed(2)),
      position: Number(Number(row.position || 0).toFixed(1)),
    }),
  );

  const rawQueries = Array.isArray(queryJson.rows) ? queryJson.rows : [];
  const topQueries: GscTopQuery[] = rawQueries.slice(0, 20).map(
    (row: { keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number }) => ({
      query: String(row.keys?.[0] || '').slice(0, 120),
      clicks: Math.round(Number(row.clicks || 0)),
      impressions: Math.round(Number(row.impressions || 0)),
      ctr: Number((Number(row.ctr || 0) * 100).toFixed(2)),
      position: Number(Number(row.position || 0).toFixed(1)),
    }),
  );

  const totalClicks = dailyMetrics.reduce((acc, r) => acc + r.clicks, 0);
  const totalImpressions = dailyMetrics.reduce((acc, r) => acc + r.impressions, 0);
  const weightedPosNumerator = dailyMetrics.reduce(
    (acc, r) => acc + r.position * Math.max(r.impressions, 1),
    0,
  );
  const weightedPosDenominator = dailyMetrics.reduce((acc, r) => acc + Math.max(r.impressions, 1), 0);

  return {
    clicks: totalClicks,
    impressions: totalImpressions,
    ctr: totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0,
    avgPosition:
      weightedPosDenominator > 0
        ? Number((weightedPosNumerator / weightedPosDenominator).toFixed(1))
        : 0,
    dailyMetrics,
    topQueries,
    syncedAt: new Date().toISOString(),
  };
}

export function parseGscCsv(csvText: string): {
  mode: 'dates' | 'queries';
  dailyMetrics: GscDailyMetric[];
  topQueries: GscTopQuery[];
  clicks: number;
  impressions: number;
  ctr: number;
  avgPosition: number;
} {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one data row.');
  }

  const header = lines[0].toLowerCase();
  const isDateCsv = header.startsWith('date') || /^\d{4}-\d{2}-\d{2}/.test(lines[1]);

  const parseLine = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const dailyMetrics: GscDailyMetric[] = [];
  const topQueries: GscTopQuery[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseLine(lines[i]);
    if (cols.length < 4) continue;
    const label = cols[0];
    const clicks = Math.max(0, Math.round(Number(cols[1].replace(/,/g, '')) || 0));
    const impressions = Math.max(0, Math.round(Number(cols[2].replace(/,/g, '')) || 0));
    const ctrRaw = Number(cols[3].replace('%', '').trim()) || 0;
    const ctr = Number(Math.min(100, Math.max(0, ctrRaw)).toFixed(2));
    const position = Number(Math.max(0, Number(cols[4] || 0)).toFixed(1));

    if (isDateCsv) {
      if (dailyMetrics.length < 90) {
        dailyMetrics.push({ date: label.slice(0, 20), clicks, impressions, ctr, position });
      }
    } else if (topQueries.length < 20) {
      topQueries.push({ query: label.slice(0, 120), clicks, impressions, ctr, position });
    }
  }

  const rows = isDateCsv ? dailyMetrics : topQueries;
  if (rows.length === 0) {
    throw new Error('No valid rows found. Expected columns: Date/Query, Clicks, Impressions, CTR, Position.');
  }

  const clicks = rows.reduce((s, r) => s + r.clicks, 0);
  const impressions = rows.reduce((s, r) => s + r.impressions, 0);
  const ctr = impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0;
  const avgPosition =
    rows.length > 0
      ? Number((rows.reduce((s, r) => s + r.position, 0) / rows.length).toFixed(1))
      : 0;

  return {
    mode: isDateCsv ? 'dates' : 'queries',
    dailyMetrics,
    topQueries,
    clicks,
    impressions,
    ctr,
    avgPosition,
  };
}
