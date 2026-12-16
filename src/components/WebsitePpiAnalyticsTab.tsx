import React, { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  CalendarDays,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  Plus,
  Trash2,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { saveWebsitePpiAnalytics } from '../lib/erpService';
import {
  buildCombinedWordPressSnippet,
  formatFullDate,
  formatShortDate,
  inspectPpiScript,
  parsePpiStatsHtml,
  summarizePpiAnalytics,
} from '../lib/ppiAnalytics';
import { getTodayDateStr } from '../lib/khataEngine';
import type { PpiAnalyticsSnapshot, Website } from '../types/erp';

interface WebsitePpiAnalyticsTabProps {
  website: Website;
  canManage: boolean;
  canEditStats: boolean;
  onRefresh: () => Promise<void>;
}

function MiniSparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const w = 96;
  const h = 34;
  const step = w / (values.length - 1);
  const pts = values.map((v, i) => {
    const x = Number((i * step).toFixed(1));
    const y = Number((h - 4 - (v / max) * (h - 10)).toFixed(1));
    return `${x} ${y}`;
  });
  const linePath = `M${pts.join(' L')}`;
  const areaPath = `${linePath} L${w} ${h} L0 ${h} Z`;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="absolute right-0 bottom-0 w-24 h-[34px] opacity-75 pointer-events-none"
      aria-hidden="true"
    >
      <path d={areaPath} fill={color} opacity="0.12" />
      <path d={linePath} fill="none" stroke={color} strokeWidth="1.6" opacity="0.85" />
    </svg>
  );
}

export function WebsitePpiAnalyticsTab({
  website,
  canManage,
  canEditStats,
  onRefresh,
}: WebsitePpiAnalyticsTabProps) {
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(7);
  const [osFilter, setOsFilter] = useState<'all' | 'windows' | 'mac'>('all');
  const [showImpressions, setShowImpressions] = useState(true);
  const [showUniqueWins, setShowUniqueWins] = useState(true);
  const [showConversions, setShowConversions] = useState(true);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Script Editor State
  const [editingScript, setEditingScript] = useState(false);
  const [scriptDraft, setScriptDraft] = useState(website.ppiScript || '');
  const [statsUrlDraft, setStatsUrlDraft] = useState(website.ppiStatsUrl || '');

  // Import Stats HTML Modal
  const [importOpen, setImportOpen] = useState(false);
  const [htmlInput, setHtmlInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  // Manual Daily Entry Modal
  const [dailyModalOpen, setDailyModalOpen] = useState(false);
  const [dailyForm, setDailyForm] = useState({
    date: getTodayDateStr(),
    impressions: '',
    validWindows: '',
    validMac: '',
    conversions: '',
    publisherTag: website.ppiAnalytics?.publisherTag || '',
    publisherId: website.ppiAnalytics?.publisherId || '',
    countryCode: '',
    countryName: '',
    countryClicks: '',
  });

  const summary = useMemo(
    () => summarizePpiAnalytics(website.ppiAnalytics, rangeDays, osFilter),
    [website.ppiAnalytics, rangeDays, osFilter],
  );

  const scriptInfo = useMemo(() => inspectPpiScript(website.ppiScript || ''), [website.ppiScript]);

  const erpOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:3000';

  const combinedSnippet = useMemo(
    () => buildCombinedWordPressSnippet(website.id, erpOrigin, website.ppiScript || ''),
    [website.id, erpOrigin, website.ppiScript],
  );

  const copyText = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const downloadScriptFile = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveScript = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await saveWebsitePpiAnalytics(website.id, {
        ppiScript: scriptDraft,
        ppiStatsUrl: statsUrlDraft,
      });
      await onRefresh();
      setEditingScript(false);
      setFeedback({ type: 'ok', text: 'Website PPI download script saved.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save script.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleImportHtml = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    try {
      const parsed = parsePpiStatsHtml(htmlInput);
      setBusy(true);
      await saveWebsitePpiAnalytics(website.id, { ppiAnalytics: parsed });
      await onRefresh();
      setImportOpen(false);
      setHtmlInput('');
      setFeedback({
        type: 'ok',
        text: `Imported ${parsed.dailyRows.length} days (${parsed.lifetimeImpressions.toLocaleString()} impressions, ${parsed.lifetimeConversions.toLocaleString()} conversions).`,
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to parse stats HTML.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDailyEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const existing: PpiAnalyticsSnapshot = website.ppiAnalytics || {
        publisherTag: '',
        publisherId: scriptInfo.detectedId || website.id.slice(-8),
        lastSyncedAt: new Date().toISOString(),
        windowsClicks: 0,
        macClicks: 0,
        lifetimeImpressions: 0,
        lifetimeConversions: 0,
        dailyRows: [],
        topCountries: [],
      };

      const imp = Math.max(0, Math.round(Number(dailyForm.impressions) || 0));
      const win = Math.max(0, Math.round(Number(dailyForm.validWindows) || 0));
      const mac = Math.max(0, Math.round(Number(dailyForm.validMac) || 0));
      const conv = Math.max(0, Math.round(Number(dailyForm.conversions) || 0));

      const nextRows = [
        ...existing.dailyRows.filter((r) => r.date !== dailyForm.date),
        {
          date: dailyForm.date,
          impressions: imp,
          uniqueWins: win + mac,
          validWindows: win,
          validMac: mac,
          conversions: conv,
        },
      ].sort((a, b) => b.date.localeCompare(a.date));

      const nextCountries = [...existing.topCountries];
      const cc = dailyForm.countryCode.trim().toUpperCase().slice(0, 4);
      const cClicks = Math.max(0, Math.round(Number(dailyForm.countryClicks) || 0));
      if (cc && cClicks > 0) {
        const idx = nextCountries.findIndex((c) => c.code === cc);
        const cname = dailyForm.countryName.trim() || cc;
        if (idx >= 0) {
          nextCountries[idx] = { ...nextCountries[idx], name: cname, clicks: cClicks };
        } else {
          nextCountries.push({ code: cc, name: cname, clicks: cClicks, sharePct: 0 });
        }
        const totalC = nextCountries.reduce((s, c) => s + c.clicks, 0);
        nextCountries.forEach((c) => {
          c.sharePct = totalC > 0 ? Number(((c.clicks / totalC) * 100).toFixed(1)) : 0;
        });
        nextCountries.sort((a, b) => b.clicks - a.clicks);
      }

      const nextSnapshot: PpiAnalyticsSnapshot = {
        publisherTag: dailyForm.publisherTag.trim() || existing.publisherTag,
        publisherId: dailyForm.publisherId.trim() || existing.publisherId,
        lastSyncedAt: new Date().toISOString(),
        windowsClicks: nextRows.reduce((s, r) => s + r.validWindows, 0),
        macClicks: nextRows.reduce((s, r) => s + r.validMac, 0),
        lifetimeImpressions: nextRows.reduce((s, r) => s + r.impressions, 0),
        lifetimeConversions: nextRows.reduce((s, r) => s + r.conversions, 0),
        dailyRows: nextRows,
        topCountries: nextCountries,
      };

      await saveWebsitePpiAnalytics(website.id, { ppiAnalytics: nextSnapshot });
      await onRefresh();
      setDailyModalOpen(false);
      setFeedback({ type: 'ok', text: `Saved daily PPI stats for ${dailyForm.date}.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save daily stats.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDailyRow = async (dateToDelete: string) => {
    if (!website.ppiAnalytics) return;
    setBusy(true);
    try {
      const nextRows = website.ppiAnalytics.dailyRows.filter((r) => r.date !== dateToDelete);
      const nextSnapshot: PpiAnalyticsSnapshot = {
        ...website.ppiAnalytics,
        lastSyncedAt: new Date().toISOString(),
        windowsClicks: nextRows.reduce((s, r) => s + r.validWindows, 0),
        macClicks: nextRows.reduce((s, r) => s + r.validMac, 0),
        lifetimeImpressions: nextRows.reduce((s, r) => s + r.impressions, 0),
        lifetimeConversions: nextRows.reduce((s, r) => s + r.conversions, 0),
        dailyRows: nextRows,
      };
      await saveWebsitePpiAnalytics(website.id, { ppiAnalytics: nextSnapshot });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const impSpark = summary.chartSeries.map((c) => c.impressions);
  const convSpark = summary.chartSeries.map((c) => c.conversions);
  const maxCountryClicks = Math.max(...summary.topCountries.map((c) => c.clicks), 1);

  return (
    <div className="space-y-5">
      {/* Top Action & Identity Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              PPI &amp; Download Analytics
            </h3>
            <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5">
              {website.ppiAnalytics?.publisherTag && (
                <span className="font-semibold text-blue-600 dark:text-blue-400">
                  {website.ppiAnalytics.publisherTag}
                </span>
              )}
              {website.ppiAnalytics?.publisherTag && (website.ppiAnalytics?.publisherId || scriptInfo.detectedId) && (
                <span aria-hidden="true">·</span>
              )}
              {(website.ppiAnalytics?.publisherId || scriptInfo.detectedId) && (
                <span className="font-mono text-slate-600 dark:text-slate-300">
                  {website.ppiAnalytics?.publisherId || scriptInfo.detectedId}
                </span>
              )}
              {website.ppiAnalytics?.lastSyncedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Updated {new Date(website.ppiAnalytics.lastSyncedAt).toLocaleString()}
                  </span>
                </>
              )}
              {!website.ppiAnalytics && (
                <span>Paste your website&apos;s PPI script or import a stats snapshot to populate analytics.</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={rangeDays}
            onChange={(e) => setRangeDays(Number(e.target.value) as 7 | 14 | 30)}
            aria-label="Select date range"
            className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none"
          >
            <option value={7}>Last 7 Days</option>
            <option value={14}>Last 14 Days</option>
            <option value={30}>Last 30 Days</option>
          </select>

          {website.ppiStatsUrl && /^https?:\/\//i.test(website.ppiStatsUrl) && (
            <a
              href={website.ppiStatsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Stats URL
            </a>
          )}

          {canEditStats && (
            <>
              <button
                type="button"
                onClick={() => {
                  setImportError(null);
                  setImportOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Stats HTML
              </button>
              <button
                type="button"
                onClick={() => {
                  setDailyForm((f) => ({
                    ...f,
                    date: getTodayDateStr(),
                    publisherTag: website.ppiAnalytics?.publisherTag || f.publisherTag,
                    publisherId: website.ppiAnalytics?.publisherId || scriptInfo.detectedId || f.publisherId,
                  }));
                  setDailyModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Daily Row
              </button>
            </>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Website Download / PPI Script Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              Website Download / PPI Script
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {scriptInfo.hasScript
                ? `${scriptInfo.lineCount} line${scriptInfo.lineCount === 1 ? '' : 's'} saved${
                    scriptInfo.detectedId ? ` · Detected ID: ${scriptInfo.detectedId}` : ''
                  } · Stored safely as plain text`
                : 'Save your download/PPI script for this website to copy, download, or wrap with SiteLedger live tracking.'}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {scriptInfo.hasScript && (
              <>
                <button
                  type="button"
                  onClick={() => copyText('raw', website.ppiScript)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap"
                >
                  {copiedKey === 'raw' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'raw' ? 'Copied' : 'Copy Script'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadScriptFile(
                      website.ppiScript,
                      `${website.domain.replace(/[^a-z0-9.-]/gi, '_')}_ppi_script.html`,
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => copyText('combined', combinedSnippet)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/50 rounded-lg whitespace-nowrap"
            >
              {copiedKey === 'combined' ? <Check className="w-3.5 h-3.5" /> : <Code2 className="w-3.5 h-3.5" />}
              {copiedKey === 'combined' ? 'Copied Tracker Snippet' : 'Copy Combined ERP Tracker'}
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setScriptDraft(website.ppiScript || '');
                  setStatsUrlDraft(website.ppiStatsUrl || '');
                  setEditingScript((v) => !v);
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                {editingScript ? 'Cancel' : scriptInfo.hasScript ? 'Edit Script' : 'Add Script'}
              </button>
            )}
          </div>
        </div>

        {editingScript ? (
          <form onSubmit={handleSaveScript} className="p-5 space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Download / PPI Script Code
              </label>
              <textarea
                rows={5}
                value={scriptDraft}
                onChange={(e) => setScriptDraft(e.target.value)}
                placeholder={'<script src="https://network.example.com/ppi.js" data-pub="QjUmtuCm" async></script>'}
                className="w-full px-3 py-2.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Network Public Stats URL (Optional)
              </label>
              <input
                type="url"
                value={statsUrlDraft}
                onChange={(e) => setStatsUrlDraft(e.target.value)}
                placeholder="https://stats.example.com/public-stats/XMCL3QgC4JWYePiFAq6dQBLW"
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingScript(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save Script & URL'}
              </button>
            </div>
          </form>
        ) : scriptInfo.hasScript ? (
          <div className="px-5 py-3.5 bg-slate-50/70 dark:bg-slate-950/60">
            <pre className="text-xs font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-36 whitespace-pre-wrap break-all">
              <code>{website.ppiScript}</code>
            </pre>
          </div>
        ) : null}
      </div>

      {/* Analytics Dashboard Body */}
      {!summary.hasData ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <BarChart3 className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-700" />
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            No PPI analytics recorded for {website.name} yet
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
            Paste your PPI network&apos;s Public Stats HTML to load Impressions, Valid Windows/Mac clicks, Top Countries, and Daily Breakdown instantly — or embed the Combined ERP Tracker snippet on your website to stream real visits automatically.
          </p>
          {canEditStats && (
            <div className="flex items-center justify-center gap-2.5 pt-1 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setImportError(null);
                  setImportOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Stats HTML
              </button>
              <button
                type="button"
                onClick={() => setDailyModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Daily Stats Manually
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Valid Clicks by OS Filter Bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Valid clicks by OS
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                aria-pressed={osFilter === 'all'}
                onClick={() => setOsFilter('all')}
                className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                  osFilter === 'all'
                    ? 'bg-slate-900 dark:bg-teal-700 text-white border-slate-900 dark:border-teal-700'
                    : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                }`}
              >
                All OS
                <strong className="font-mono tabular-nums">
                  {(summary.windowsClicks + summary.macClicks).toLocaleString()}
                </strong>
              </button>
              <button
                type="button"
                aria-pressed={osFilter === 'windows'}
                onClick={() => setOsFilter(osFilter === 'windows' ? 'all' : 'windows')}
                className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                  osFilter === 'windows'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-400'
                }`}
              >
                Windows
                <strong className="font-mono tabular-nums">
                  {summary.windowsClicks.toLocaleString()}
                </strong>
              </button>
              <button
                type="button"
                aria-pressed={osFilter === 'mac'}
                onClick={() => setOsFilter(osFilter === 'mac' ? 'all' : 'mac')}
                className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                  osFilter === 'mac'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-400'
                }`}
              >
                Mac
                <strong className="font-mono tabular-nums">
                  {summary.macClicks.toLocaleString()}
                </strong>
              </button>
            </div>
          </div>

          {/* 5 KPI Cards with Corner Sparklines */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
            <div className="relative overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 pt-3.5 pb-3">
              <MiniSparkline values={impSpark} color="#3B82F6" />
              <div className="relative flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 pt-0.5">
                  Total Impressions
                </span>
                <span className="w-8 h-8 rounded-lg grid place-items-center bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                  <Eye className="w-4 h-4" />
                </span>
              </div>
              <p className="relative text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
                {summary.totalImpressions.toLocaleString()}
              </p>
              <div className="relative flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span className="text-slate-500">Lifetime views</span>
                <strong className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                  {summary.lifetimeImpressions.toLocaleString()}
                </strong>
              </div>
            </div>

            <div className="relative overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 pt-3.5 pb-3">
              <MiniSparkline values={convSpark} color="#F59E0B" />
              <div className="relative flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 pt-0.5">
                  Total Conversions
                </span>
                <span className="w-8 h-8 rounded-lg grid place-items-center bg-violet-500/10 text-violet-600 dark:text-violet-400 shrink-0">
                  <Download className="w-4 h-4" />
                </span>
              </div>
              <p className="relative text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
                {summary.totalConversions.toLocaleString()}
              </p>
              <div className="relative flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span className="text-slate-500">Lifetime conversions</span>
                <strong className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                  {summary.lifetimeConversions.toLocaleString()}
                </strong>
              </div>
            </div>

            <div className="relative overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 pt-3.5 pb-3">
              <MiniSparkline values={impSpark} color="#22C55E" />
              <div className="relative flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 pt-0.5">
                  Daily Average
                </span>
                <span className="w-8 h-8 rounded-lg grid place-items-center bg-sky-500/10 text-sky-600 dark:text-sky-400 shrink-0">
                  <BarChart3 className="w-4 h-4" />
                </span>
              </div>
              <p className="relative text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
                {summary.dailyAverage.toLocaleString()}
              </p>
              <div className="relative flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span className="text-slate-500">Mean impressions / day</span>
              </div>
            </div>

            <div className="relative overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 pt-3.5 pb-3">
              <MiniSparkline values={impSpark} color="#F59E0B" />
              <div className="relative flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 pt-0.5">
                  Peak Day
                </span>
                <span className="w-8 h-8 rounded-lg grid place-items-center bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                  <TrendingUp className="w-4 h-4" />
                </span>
              </div>
              <p className="relative text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
                {summary.peakDayValue.toLocaleString()}
              </p>
              <div className="relative flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span className="text-slate-500">Best day</span>
                <strong className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                  {summary.peakDayDate ? formatShortDate(summary.peakDayDate) : '—'}
                </strong>
              </div>
            </div>

            <div className="relative overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 pt-3.5 pb-3">
              <div className="relative flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 pt-0.5">
                  Days Tracked
                </span>
                <span className="w-8 h-8 rounded-lg grid place-items-center bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                  <CalendarDays className="w-4 h-4" />
                </span>
              </div>
              <p className="relative text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
                {summary.daysTracked}
              </p>
              <div className="relative flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span className="text-slate-500">Days with recorded data</span>
              </div>
            </div>
          </div>

          {/* Traffic Over Time Multi-Series Chart */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Traffic over time
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Impressions, unique wins, and conversions per day
                </p>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowImpressions((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md border transition-opacity ${
                    showImpressions
                      ? 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                      : 'opacity-45 border-slate-200 dark:border-slate-800 text-slate-500'
                  }`}
                >
                  <span className="w-2 h-2 rounded-xs bg-blue-500 shrink-0" />
                  Impressions
                </button>
                <button
                  type="button"
                  onClick={() => setShowUniqueWins((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md border transition-opacity ${
                    showUniqueWins
                      ? 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                      : 'opacity-45 border-slate-200 dark:border-slate-800 text-slate-500'
                  }`}
                >
                  <span className="w-2 h-2 rounded-xs bg-violet-500 shrink-0" />
                  Unique wins
                </button>
                <button
                  type="button"
                  onClick={() => setShowConversions((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md border transition-opacity ${
                    showConversions
                      ? 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                      : 'opacity-45 border-slate-200 dark:border-slate-800 text-slate-500'
                  }`}
                >
                  <span className="w-2 h-2 rounded-xs bg-amber-500 shrink-0" />
                  Conversions
                </button>
              </div>
            </div>
            <div className="p-4 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={summary.chartSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id={`ppiImpGrad_${website.id}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3B82F6" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#3B82F6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #334155',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  {showImpressions && (
                    <Area
                      yAxisId="left"
                      type="monotone"
                      dataKey="impressions"
                      name="Impressions"
                      stroke="#3B82F6"
                      strokeWidth={2.2}
                      fill={`url(#ppiImpGrad_${website.id})`}
                    />
                  )}
                  {showUniqueWins && (
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="uniqueWins"
                      name="Unique wins"
                      stroke="#8B5CF6"
                      strokeWidth={1.8}
                      dot={false}
                    />
                  )}
                  {showConversions && (
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="conversions"
                      name="Conversions"
                      stroke="#F59E0B"
                      strokeWidth={1.8}
                      strokeDasharray="4 4"
                      dot={{ r: 2.5 }}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Top Platforms + Top Countries 2-Column Split */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Top platforms
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Share of valid OS clicks (click to filter)
                </p>
              </div>
              <div className="px-5 py-2 divide-y divide-slate-100 dark:divide-slate-800">
                {[
                  {
                    key: 'windows' as const,
                    code: 'WI',
                    name: 'Windows',
                    clicks: summary.windowsClicks,
                    pct: summary.windowsPct,
                    barWidth:
                      Math.max(summary.windowsClicks, summary.macClicks, 1) > 0
                        ? (summary.windowsClicks / Math.max(summary.windowsClicks, summary.macClicks, 1)) * 100
                        : 0,
                  },
                  {
                    key: 'mac' as const,
                    code: 'MA',
                    name: 'Mac',
                    clicks: summary.macClicks,
                    pct: summary.macPct,
                    barWidth:
                      Math.max(summary.windowsClicks, summary.macClicks, 1) > 0
                        ? (summary.macClicks / Math.max(summary.windowsClicks, summary.macClicks, 1)) * 100
                        : 0,
                  },
                ].map((plat) => (
                  <button
                    key={plat.key}
                    type="button"
                    onClick={() => setOsFilter(osFilter === plat.key ? 'all' : plat.key)}
                    className="w-full text-left grid grid-cols-[1fr_92px] gap-3 items-center py-3 hover:opacity-90 transition-opacity"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono text-[10px] font-semibold text-slate-500 uppercase">
                          {plat.code}
                        </span>
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {plat.name}
                        </span>
                      </div>
                      <div className="relative h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 mt-2 overflow-hidden">
                        <span
                          className="absolute inset-y-0 left-0 rounded-full bg-blue-500"
                          style={{ width: `${Math.min(100, plat.barWidth)}%` }}
                        />
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums text-xs">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {plat.pct}%
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {plat.clicks.toLocaleString()}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Top countries
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Clicks by country
                </p>
              </div>
              {summary.topCountries.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No country breakdown recorded yet.
                </div>
              ) : (
                <div className="px-5 py-2 divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                  {summary.topCountries.slice(0, 10).map((c) => (
                    <div
                      key={c.code}
                      className="grid grid-cols-[1fr_112px] gap-3 items-center py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono text-[10px] font-semibold text-slate-500 uppercase w-5 shrink-0">
                            {c.code}
                          </span>
                          <span className="text-slate-800 dark:text-slate-200 truncate">
                            {c.name}
                          </span>
                        </div>
                        <div className="relative h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 mt-1.5 overflow-hidden">
                          <span
                            className="absolute inset-y-0 left-0 rounded-full bg-violet-500"
                            style={{ width: `${Math.min(100, (c.clicks / maxCountryClicks) * 100)}%` }}
                          />
                        </div>
                      </div>
                      <div className="text-right text-xs font-mono tabular-nums flex items-baseline justify-end gap-2">
                        <strong className="text-slate-900 dark:text-white font-semibold">
                          {c.clicks.toLocaleString()}
                        </strong>
                        <span className="text-[11px] text-slate-500">{c.sharePct}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Daily Breakdown Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Daily breakdown
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Valid clicks per OS and conversions per day
                </p>
              </div>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                Showing {summary.filteredRows.length} days · Last {rangeDays} Days
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 bg-slate-50/70 dark:bg-slate-950/50">
                    <th className="py-2.5 px-5">Date</th>
                    <th className="py-2.5 px-4 text-right text-cyan-700 dark:text-cyan-400">
                      Impressions
                    </th>
                    <th className="py-2.5 px-4 text-right">Valid Windows</th>
                    <th className="py-2.5 px-4 text-right">Valid Mac</th>
                    <th className="py-2.5 px-4 text-right text-violet-700 dark:text-violet-400">
                      Conv.
                    </th>
                    {canEditStats && <th className="py-2.5 px-5 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {summary.filteredRows.map((row, index) => {
                    const isLatest = index === 0;
                    const isPeak = summary.peakDayDate === row.date && summary.peakDayValue > 0;
                    return (
                      <tr
                        key={row.date}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          <span>{formatFullDate(row.date)}</span>
                          {isLatest && (
                            <span className="ml-2 text-[11px] font-medium text-blue-600 dark:text-blue-400">
                              · latest
                            </span>
                          )}
                          {isPeak && (
                            <span className="ml-2 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                              · peak
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-cyan-700 dark:text-cyan-400">
                          {row.impressions.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {row.validWindows.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {row.validMac.toLocaleString()}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                            row.conversions > 0
                              ? 'text-violet-700 dark:text-violet-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {row.conversions.toLocaleString()}
                        </td>
                        {canEditStats && (
                          <td className="py-3 px-5 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteDailyRow(row.date)}
                              title="Remove day row"
                              className="p-1 text-slate-400 hover:text-red-600 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Modal: Import Stats Page HTML */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl my-8">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Import PPI Stats Snapshot (HTML)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Paste your PPI Public Stats page HTML — parsed safely locally (zero script execution).
                </p>
              </div>
              <button type="button" onClick={() => setImportOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleImportHtml} className="p-6 space-y-4">
              {importError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                  {importError}
                </div>
              )}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Paste Stats Page HTML *
                  </label>
                  <label className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer">
                    Upload .html file
                    <input
                      type="file"
                      accept=".html,.htm,.txt"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => setHtmlInput(String(reader.result || ''));
                        reader.readAsText(file);
                      }}
                    />
                  </label>
                </div>
                <textarea
                  rows={8}
                  required
                  value={htmlInput}
                  onChange={(e) => setHtmlInput(e.target.value)}
                  placeholder="Open your network's public stats page → Right-click → Inspect → Right-click <html> → Copy outerHTML → Paste here..."
                  className="w-full px-3 py-2.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || !htmlInput.trim()}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                >
                  {busy ? 'Importing...' : 'Parse & Save Analytics'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Log Daily PPI Stats Row */}
      {dailyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl my-8">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Log / Update Daily PPI Stats
              </h3>
              <button type="button" onClick={() => setDailyModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveDailyEntry} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Date *</label>
                  <input
                    type="date"
                    required
                    value={dailyForm.date}
                    onChange={(e) => setDailyForm((f) => ({ ...f, date: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Impressions *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={dailyForm.impressions}
                    onChange={(e) => setDailyForm((f) => ({ ...f, impressions: e.target.value }))}
                    placeholder="e.g. 2007"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Valid Windows Clicks</label>
                  <input
                    type="number"
                    min="0"
                    value={dailyForm.validWindows}
                    onChange={(e) => setDailyForm((f) => ({ ...f, validWindows: e.target.value }))}
                    placeholder="e.g. 719"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Valid Mac Clicks</label>
                  <input
                    type="number"
                    min="0"
                    value={dailyForm.validMac}
                    onChange={(e) => setDailyForm((f) => ({ ...f, validMac: e.target.value }))}
                    placeholder="e.g. 100"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Conversions</label>
                  <input
                    type="number"
                    min="0"
                    value={dailyForm.conversions}
                    onChange={(e) => setDailyForm((f) => ({ ...f, conversions: e.target.value }))}
                    placeholder="e.g. 14"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Publisher Tag (Optional)</label>
                  <input
                    type="text"
                    value={dailyForm.publisherTag}
                    onChange={(e) => setDailyForm((f) => ({ ...f, publisherTag: e.target.value }))}
                    placeholder="#max10"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                  Optional: Add / Update a Top Country
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    maxLength={4}
                    value={dailyForm.countryCode}
                    onChange={(e) => setDailyForm((f) => ({ ...f, countryCode: e.target.value }))}
                    placeholder="Code (FR)"
                    className="px-3 py-2 text-xs font-mono uppercase bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="text"
                    value={dailyForm.countryName}
                    onChange={(e) => setDailyForm((f) => ({ ...f, countryName: e.target.value }))}
                    placeholder="France"
                    className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="number"
                    min="0"
                    value={dailyForm.countryClicks}
                    onChange={(e) => setDailyForm((f) => ({ ...f, countryClicks: e.target.value }))}
                    placeholder="Clicks"
                    className="px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDailyModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                >
                  {busy ? 'Saving...' : 'Save Daily Row'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
