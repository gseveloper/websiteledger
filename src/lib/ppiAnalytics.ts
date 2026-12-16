import { getBackendMode } from './apiClient';
import type { PpiAnalyticsSnapshot, PpiCountryRow, PpiDailyRow } from '../types/erp';

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseIntSafe(raw: string | null | undefined): number {
  const cleaned = String(raw || '').replace(/[^0-9-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function parseFloatSafe(raw: string | null | undefined): number {
  const cleaned = String(raw || '').replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/**
 * Converts dates like "Dec 16, 2026" or "2026-12-16" into ISO "YYYY-MM-DD".
 */
export function normalizeStatsDate(raw: string): string | null {
  const s = raw.replace(/\b(latest|peak)\b/gi, '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m) {
    const monKey = m[1].slice(0, 3).toLowerCase();
    const mon = MONTH_MAP[monKey];
    if (!mon) return null;
    const day = m[2].padStart(2, '0');
    return `${m[3]}-${mon}-${day}`;
  }
  return null;
}

export function formatShortDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  const monIdx = Number(m) - 1;
  if (!y || monIdx < 0 || monIdx > 11 || !d) return iso;
  return `${SHORT_MONTHS[monIdx]} ${Number(d)}`;
}

export function formatFullDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  const monIdx = Number(m) - 1;
  if (!y || monIdx < 0 || monIdx > 11 || !d) return iso;
  return `${SHORT_MONTHS[monIdx]} ${Number(d)}, ${y}`;
}

/**
 * Safely parses a PPI/Download network Public Stats HTML page using DOMParser (no script execution).
 * Extracts Publisher ID/Tag, Valid OS clicks (Windows/Mac), KPI totals, Top Countries, and Daily Breakdown rows.
 */
export function parsePpiStatsHtml(rawHtml: string): PpiAnalyticsSnapshot {
  const trimmed = rawHtml.trim();
  if (!trimmed) {
    throw new Error('Paste the HTML source of your stats page first.');
  }

  const doc = new DOMParser().parseFromString(trimmed, 'text/html');

  // 1. Publisher identity (e.g., "#max10 · QjUmtuCm")
  let publisherTag = '';
  let publisherId = '';
  const pubBox = doc.querySelector('[aria-label="Publisher identity"]');
  if (pubBox) {
    const spans = Array.from(pubBox.querySelectorAll('span'))
      .map((s) => (s.textContent || '').trim())
      .filter((t) => t && t !== '·');
    if (spans.length >= 1) publisherTag = spans[0];
    if (spans.length >= 2) publisherId = spans[1];
  }
  if (!publisherId) {
    const idMatch = trimmed.match(/public-stats\/([A-Za-z0-9_-]{6,})/);
    if (idMatch) publisherId = idMatch[1];
  }

  // 2. Valid clicks by OS (Windows / Mac)
  let windowsClicks = 0;
  let macClicks = 0;
  const osSection = doc.querySelector('[aria-label="Operating system filters"]');
  if (osSection) {
    const buttons = Array.from(osSection.querySelectorAll('button'));
    for (const btn of buttons) {
      const txt = (btn.textContent || '').trim();
      const numEl = btn.querySelector('b, strong');
      const val = parseIntSafe(numEl?.textContent || txt);
      if (/windows/i.test(txt)) windowsClicks = val;
      if (/mac/i.test(txt)) macClicks = val;
    }
  }

  // 3. KPI cards (Total Impressions, Total Conversions)
  let lifetimeImpressions = 0;
  let lifetimeConversions = 0;
  const allBlocks = Array.from(doc.querySelectorAll('section > div'));
  for (const card of allBlocks) {
    const text = (card.textContent || '').trim();
    const bigVal = card.querySelector('p');
    if (!bigVal) continue;
    if (/total impressions/i.test(text) && !lifetimeImpressions) {
      lifetimeImpressions = parseIntSafe(bigVal.textContent);
    } else if (/total conversions/i.test(text) && !lifetimeConversions) {
      lifetimeConversions = parseIntSafe(bigVal.textContent);
    }
  }

  // 4. Top countries
  const topCountries: PpiCountryRow[] = [];
  const headings = Array.from(doc.querySelectorAll('h2, h3'));
  const countriesHeading = headings.find((h) => /top countries/i.test(h.textContent || ''));
  const countriesCard = countriesHeading?.closest('div')?.parentElement;
  if (countriesCard) {
    const rowEls = Array.from(countriesCard.querySelectorAll('div.grid'));
    for (const row of rowEls) {
      const spans = Array.from(row.querySelectorAll('span')).map((s) => (s.textContent || '').trim());
      const bold = row.querySelector('b, strong');
      if (!bold || spans.length < 2) continue;
      const code = spans[0].toUpperCase().slice(0, 4);
      const name = spans[1];
      const clicks = parseIntSafe(bold.textContent);
      const pctText = spans.find((s) => s.endsWith('%')) || '0%';
      const sharePct = parseFloatSafe(pctText);
      if (code && name && clicks > 0) {
        topCountries.push({ code, name, clicks, sharePct });
      }
    }
  }

  // 5. Daily breakdown table
  const dailyRows: PpiDailyRow[] = [];
  const tables = Array.from(doc.querySelectorAll('table'));
  for (const table of tables) {
    const bodyRows = Array.from(table.querySelectorAll('tbody tr'));
    for (const tr of bodyRows) {
      const cells = Array.from(tr.querySelectorAll('td')).map((td) => (td.textContent || '').trim());
      if (cells.length < 5) continue;
      const isoDate = normalizeStatsDate(cells[0]);
      if (!isoDate) continue;
      const impressions = parseIntSafe(cells[1]);
      const validWindows = parseIntSafe(cells[2]);
      const validMac = parseIntSafe(cells[3]);
      const conversions = parseIntSafe(cells[4]);
      dailyRows.push({
        date: isoDate,
        impressions,
        uniqueWins: validWindows + validMac,
        validWindows,
        validMac,
        conversions,
      });
    }
  }

  // Deduplicate & sort newest-first
  const byDate = new Map<string, PpiDailyRow>();
  for (const row of dailyRows) {
    byDate.set(row.date, row);
  }
  const sortedDaily = Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));

  if (sortedDaily.length === 0 && lifetimeImpressions === 0 && topCountries.length === 0) {
    throw new Error(
      'Could not find recognizable stats rows in the pasted HTML. Copy the full page HTML (Inspect → Copy outerHTML) from your stats page.',
    );
  }

  // Backfill totals from daily rows if header KPIs weren't matched
  if (!lifetimeImpressions && sortedDaily.length > 0) {
    lifetimeImpressions = sortedDaily.reduce((s, r) => s + r.impressions, 0);
  }
  if (!lifetimeConversions && sortedDaily.length > 0) {
    lifetimeConversions = sortedDaily.reduce((s, r) => s + r.conversions, 0);
  }
  if (!windowsClicks && sortedDaily.length > 0) {
    windowsClicks = sortedDaily.reduce((s, r) => s + r.validWindows, 0);
  }
  if (!macClicks && sortedDaily.length > 0) {
    macClicks = sortedDaily.reduce((s, r) => s + r.validMac, 0);
  }

  return {
    publisherTag,
    publisherId,
    lastSyncedAt: new Date().toISOString(),
    windowsClicks,
    macClicks,
    lifetimeImpressions,
    lifetimeConversions,
    dailyRows: sortedDaily,
    topCountries,
  };
}

/**
 * Safely inspects a pasted PPI/Download script as plain text (never executes it).
 */
export function inspectPpiScript(script: string): {
  hasScript: boolean;
  scriptSrcs: string[];
  detectedId: string;
  lineCount: number;
} {
  const trimmed = (script || '').trim();
  if (!trimmed) {
    return { hasScript: false, scriptSrcs: [], detectedId: '', lineCount: 0 };
  }
  const srcMatches = Array.from(trimmed.matchAll(/src\s*=\s*["'](https?:\/\/[^"']+)["']/gi)).map(
    (m) => m[1],
  );
  const idMatch =
    trimmed.match(/(?:pub|publisher|zone|subid|pid|id|key|code)\s*[:=]\s*["']?([A-Za-z0-9_#-]{4,40})/i) ||
    trimmed.match(/\/([A-Za-z0-9_-]{8,32})(?:\.js|\?)/i);

  return {
    hasScript: true,
    scriptSrcs: srcMatches,
    detectedId: idMatch ? idMatch[1] : '',
    lineCount: trimmed.split(/\r?\n/).length,
  };
}

/**
 * Generates a lightweight copy-paste snippet that runs the user's PPI script AND
 * sends real impressions & Windows/Mac download clicks to SiteLedger ERP's /api/track/ppi endpoint.
 */
export function buildCombinedWordPressSnippet(
  websiteId: string,
  erpOrigin: string,
  ppiScript: string,
): string {
  const cleanOrigin = erpOrigin.replace(/\/+$/, '');
  const endpoint =
    getBackendMode() === 'php'
      ? `${cleanOrigin}/api.php?route=/api/track/ppi`
      : `${cleanOrigin}/api/track/ppi`;
  const tracker = `<script>
(function(){
  var ep = ${JSON.stringify(endpoint)};
  var sid = ${JSON.stringify(websiteId)};
  var ua = navigator.userAgent || '';
  var os = /Mac/i.test(ua) ? 'mac' : (/Win/i.test(ua) ? 'windows' : 'other');
  function ping(ev){
    try {
      var body = JSON.stringify({ siteId: sid, event: ev, os: os });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(ep, new Blob([body], { type: 'application/json' }));
      } else {
        fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true });
      }
    } catch(e){}
  }
  ping('impression');
  document.addEventListener('click', function(e){
    var a = e.target && e.target.closest ? e.target.closest('a,button,[data-download]') : null;
    if (!a) return;
    var txt = ((a.textContent || '') + ' ' + (a.getAttribute('href') || '') + ' ' + (a.className || '')).toLowerCase();
    if (/download|install|setup|get|exe|dmg|zip|ppi/.test(txt)) ping('click');
  }, { passive: true });
})();
</script>`;

  return ppiScript.trim()
    ? `<!-- 1. Your Website Download / PPI Script -->\n${ppiScript.trim()}\n\n<!-- 2. SiteLedger ERP Live Stats Beacon -->\n${tracker}`
    : `<!-- SiteLedger ERP Live Stats Beacon -->\n${tracker}`;
}

export interface ComputedPpiView {
  hasData: boolean;
  filteredRows: PpiDailyRow[];
  chartSeries: {
    date: string;
    label: string;
    impressions: number;
    uniqueWins: number;
    conversions: number;
  }[];
  totalImpressions: number;
  lifetimeImpressions: number;
  totalConversions: number;
  lifetimeConversions: number;
  dailyAverage: number;
  peakDayValue: number;
  peakDayDate: string | null;
  daysTracked: number;
  windowsClicks: number;
  macClicks: number;
  windowsPct: number;
  macPct: number;
  topCountries: PpiCountryRow[];
}

export function summarizePpiAnalytics(
  snapshot: PpiAnalyticsSnapshot | undefined,
  rangeDays: 7 | 14 | 30,
  osFilter: 'all' | 'windows' | 'mac',
): ComputedPpiView {
  if (!snapshot || (snapshot.dailyRows.length === 0 && snapshot.lifetimeImpressions === 0)) {
    return {
      hasData: false,
      filteredRows: [],
      chartSeries: [],
      totalImpressions: 0,
      lifetimeImpressions: 0,
      totalConversions: 0,
      lifetimeConversions: 0,
      dailyAverage: 0,
      peakDayValue: 0,
      peakDayDate: null,
      daysTracked: 0,
      windowsClicks: 0,
      macClicks: 0,
      windowsPct: 0,
      macPct: 0,
      topCountries: [],
    };
  }

  // Sort newest first, slice window
  const allSorted = [...snapshot.dailyRows].sort((a, b) => b.date.localeCompare(a.date));
  const filteredRows = allSorted.slice(0, rangeDays);

  // OS totals across snapshot (or filtered rows)
  const rawWin = snapshot.windowsClicks || filteredRows.reduce((s, r) => s + r.validWindows, 0);
  const rawMac = snapshot.macClicks || filteredRows.reduce((s, r) => s + r.validMac, 0);
  const totalOsClicks = rawWin + rawMac;
  const windowsPct = totalOsClicks > 0 ? Number(((rawWin / totalOsClicks) * 100).toFixed(1)) : 0;
  const macPct = totalOsClicks > 0 ? Number(((rawMac / totalOsClicks) * 100).toFixed(1)) : 0;

  // Scale factor if user filters by a single OS
  const osRatio =
    osFilter === 'windows' && totalOsClicks > 0
      ? rawWin / totalOsClicks
      : osFilter === 'mac' && totalOsClicks > 0
        ? rawMac / totalOsClicks
        : 1;

  const totalImpressions =
    filteredRows.length > 0
      ? Math.round(filteredRows.reduce((s, r) => s + r.impressions, 0) * osRatio)
      : Math.round(snapshot.lifetimeImpressions * osRatio);

  const totalConversions =
    filteredRows.length > 0
      ? Math.round(filteredRows.reduce((s, r) => s + r.conversions, 0) * osRatio)
      : Math.round(snapshot.lifetimeConversions * osRatio);

  const daysWithData = filteredRows.filter((r) => r.impressions > 0 || r.conversions > 0 || r.validWindows > 0 || r.validMac > 0).length || filteredRows.length;
  const dailyAverage = daysWithData > 0 ? Math.round(totalImpressions / daysWithData) : 0;

  let peakDayValue = 0;
  let peakDayDate: string | null = null;
  for (const row of filteredRows) {
    const val =
      osFilter === 'windows'
        ? row.validWindows
        : osFilter === 'mac'
          ? row.validMac
          : row.impressions;
    if (val > peakDayValue) {
      peakDayValue = val;
      peakDayDate = row.date;
    }
  }

  // Chronological chart series (oldest -> newest)
  const chartSeries = [...filteredRows].reverse().map((r) => ({
    date: r.date,
    label: formatShortDate(r.date),
    impressions: Math.round(r.impressions * osRatio),
    uniqueWins:
      osFilter === 'windows'
        ? r.validWindows
        : osFilter === 'mac'
          ? r.validMac
          : r.uniqueWins || r.validWindows + r.validMac,
    conversions: Math.round(r.conversions * osRatio),
  }));

  return {
    hasData: true,
    filteredRows,
    chartSeries,
    totalImpressions,
    lifetimeImpressions: snapshot.lifetimeImpressions || totalImpressions,
    totalConversions,
    lifetimeConversions: snapshot.lifetimeConversions || totalConversions,
    dailyAverage,
    peakDayValue,
    peakDayDate,
    daysTracked: filteredRows.length,
    windowsClicks: rawWin,
    macClicks: rawMac,
    windowsPct,
    macPct,
    topCountries: snapshot.topCountries || [],
  };
}
