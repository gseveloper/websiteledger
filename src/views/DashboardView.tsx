import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowUpRight, CalendarClock, CheckCircle2, Clock, Globe, Play, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useErpData } from '../context/ErpDataContext';
import {
  computeGroupRollups,
  computeKhataSummary,
  computeWebsiteAttention,
  formatCompactNumber,
  formatDuration,
  formatPkr,
  getTodayDateStr,
} from '../lib/khataEngine';
import { canAccessFinance, type ActiveNavSection } from '../types/erp';

interface DashboardViewProps {
  onNavigate: (section: ActiveNavSection) => void;
  onSelectWebsite: (websiteId: string) => void;
}

export function DashboardView({ onNavigate, onSelectWebsite }: DashboardViewProps) {
  const { account } = useAuth();
  const {
    loading,
    websites,
    groups,
    tasks,
    timeLogs,
    incomes,
    expenses,
    withdrawals,
    subPartners,
    members,
    khataSettings,
    startTimer,
  } = useErpData();

  const hasFinance = canAccessFinance(account?.role);

  const khata = useMemo(
    () =>
      computeKhataSummary(
        khataSettings,
        incomes,
        expenses,
        withdrawals,
        subPartners,
        websites,
      ),
    [khataSettings, incomes, expenses, withdrawals, subPartners, websites],
  );

  const groupRollups = useMemo(
    () => computeGroupRollups(groups, websites, incomes, expenses, timeLogs),
    [groups, websites, incomes, expenses, timeLogs],
  );

  const todayStr = useMemo(() => getTodayDateStr(), []);

  const attentionBySiteId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeWebsiteAttention>>();
    websites.forEach((site) => {
      map.set(site.id, computeWebsiteAttention(site, timeLogs, todayStr));
    });
    return map;
  }, [websites, timeLogs, todayStr]);

  const unworkedSites = useMemo(() => {
    return websites
      .filter((w) => attentionBySiteId.get(w.id)?.needsAttentionToday)
      .sort((a, b) => {
        const attA = attentionBySiteId.get(a.id);
        const attB = attentionBySiteId.get(b.id);
        const dA = attA?.daysSinceLastWork === null || attA?.daysSinceLastWork === undefined ? 9999 : attA.daysSinceLastWork;
        const dB = attB?.daysSinceLastWork === null || attB?.daysSinceLastWork === undefined ? 9999 : attB.daysSinceLastWork;
        return dB - dA;
      });
  }, [websites, attentionBySiteId]);

  const expiringSites = useMemo(() => {
    return websites
      .filter((w) => {
        const days = attentionBySiteId.get(w.id)?.renewalDaysLeft;
        return days !== null && days !== undefined && days <= 30;
      })
      .sort((a, b) => {
        const dA = attentionBySiteId.get(a.id)?.renewalDaysLeft ?? 999;
        const dB = attentionBySiteId.get(b.id)?.renewalDaysLeft ?? 999;
        return dA - dB;
      });
  }, [websites, attentionBySiteId]);

  const todayMinutesTotal = useMemo(
    () =>
      timeLogs
        .filter((l) => l.workDate === todayStr)
        .reduce((sum, l) => sum + l.durationMinutes, 0),
    [timeLogs, todayStr],
  );

  const memberNameByUid = useMemo(() => {
    const m = new Map<string, string>();
    members.forEach((mem) => m.set(mem.uid, mem.displayName));
    return m;
  }, [members]);

  const totalClicks = useMemo(
    () => websites.reduce((sum, w) => sum + w.gscClicks28d, 0),
    [websites],
  );
  const totalImpressions = useMemo(
    () => websites.reduce((sum, w) => sum + w.gscImpressions28d, 0),
    [websites],
  );
  const totalMinutes = useMemo(
    () => timeLogs.reduce((sum, l) => sum + l.durationMinutes, 0),
    [timeLogs],
  );
  const openTasksCount = useMemo(
    () => tasks.filter((t) => t.status !== 'done').length,
    [tasks],
  );

  const effectivePkrPerHour =
    totalMinutes > 0 && hasFinance
      ? Math.round(khata.totalRevenuePkr / (totalMinutes / 60))
      : 0;

  const chartData = useMemo(() => {
    return khata.monthlyRows.slice(-8).map((row) => ({
      month: row.label,
      Income: Math.round(row.incomePkr),
      Expenses: Math.round(row.expensesPkr),
      Profit: Math.round(row.netProfitPkr),
    }));
  }, [khata.monthlyRows]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {hasFinance ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Combined Portfolio Revenue
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatPkr(khata.totalRevenuePkr, khataSettings.currency)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <span>Net Profit:</span>
              <span
                className={`font-mono tabular-nums font-medium ${
                  khata.netProfitPkr >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {formatPkr(khata.netProfitPkr, khataSettings.currency)}
              </span>
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Assigned Websites
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {websites.length}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Active properties in your scope
            </div>
          </div>
        )}

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Search Console Clicks (28d)
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatCompactNumber(totalClicks)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {formatCompactNumber(totalImpressions)} impressions · {websites.length} sites
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Team Time Logged
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatDuration(totalMinutes)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Today: <span className="font-semibold text-teal-700 dark:text-teal-400">{formatDuration(todayMinutesTotal)}</span>
            {hasFinance && effectivePkrPerHour > 0
              ? ` · ${formatPkr(effectivePkrPerHour, khataSettings.currency)}/hr`
              : ` · ${timeLogs.length} sessions`}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Active Website Tasks
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {openTasksCount}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {tasks.filter((t) => t.status === 'done').length} completed · {tasks.length} total
          </div>
        </div>
      </section>

      {/* Daily Attention Required (No Work Logged Today + Expiring Domains) */}
      {(unworkedSites.length > 0 || expiringSites.length > 0) && (
        <section className="space-y-3">
          {unworkedSites.length > 0 && (
            <div className="bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/60 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-amber-200/80 dark:border-amber-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <div>
                    <h2 className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                      Needs Attention Today — {unworkedSites.length}{' '}
                      {unworkedSites.length === 1 ? 'Website Has' : 'Websites Have'} No Work Logged Today
                    </h2>
                    <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
                      Active or building sites with 0m logged on {todayStr}. Start a timer or open any property to log work.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('websites')}
                  className="text-xs font-medium text-amber-900 dark:text-amber-300 hover:underline whitespace-nowrap self-start sm:self-auto"
                >
                  Review all websites
                </button>
              </div>
              <div className="divide-y divide-amber-200/60 dark:divide-amber-900/40">
                {unworkedSites.slice(0, 6).map((site) => {
                  const att = attentionBySiteId.get(site.id);
                  const assignedNames = (site.assignedUserIds || [])
                    .map((uid) => memberNameByUid.get(uid))
                    .filter(Boolean)
                    .join(', ');
                  const idleLabel =
                    att?.daysSinceLastWork === null || att?.daysSinceLastWork === undefined
                      ? 'Never logged yet'
                      : att.daysSinceLastWork === 1
                        ? 'Last worked yesterday'
                        : `${att.daysSinceLastWork}d since last work`;
                  return (
                    <div
                      key={site.id}
                      className="px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-amber-100/40 dark:hover:bg-amber-950/40"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectWebsite(site.id)}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate hover:text-teal-700 dark:hover:text-teal-400">
                          {site.name}{' '}
                          <span className="text-xs font-normal text-slate-500">({site.domain})</span>
                        </div>
                        <div className="text-xs text-amber-900/80 dark:text-amber-300/80">
                          {idleLabel} · {assignedNames ? `Assigned: ${assignedNames}` : 'Unassigned'}
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            startTimer({ websiteId: site.id, websiteName: site.name });
                            onNavigate('time');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                        >
                          <Play className="w-3 h-3" />
                          Start Timer
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectWebsite(site.id)}
                          className="px-3 py-1.5 text-xs font-medium text-amber-950 dark:text-amber-200 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/40 rounded-lg"
                        >
                          Open
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {expiringSites.length > 0 && (
            <div className="bg-red-50/80 dark:bg-red-950/25 border border-red-200 dark:border-red-900/60 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-red-800 dark:text-red-300">
                <CalendarClock className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                <span>
                  <strong className="font-semibold">Domain Renewal Alert:</strong>{' '}
                  {expiringSites
                    .map((s) => {
                      const d = attentionBySiteId.get(s.id)?.renewalDaysLeft ?? 0;
                      return `${s.domain} (${d <= 0 ? 'Expired' : `${d}d left`})`;
                    })
                    .join(' · ')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSelectWebsite(expiringSites[0].id)}
                className="text-xs font-medium text-red-700 dark:text-red-300 hover:underline whitespace-nowrap"
              >
                Inspect domain
              </button>
            </div>
          )}
        </section>
      )}

      {/* Finance & Partnership Snapshot (only for Admin / Finance Manager) */}
      {hasFinance && (
        <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Monthly Revenue vs Expenses
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {khataSettings.title} ({khataSettings.currency})
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('khata')}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
              >
                Open Khata Ledger
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    formatter={(value: unknown) => formatPkr(Number(value || 0), khataSettings.currency)}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #334155',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="Income" fill="#0f766e" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Expenses" fill="#dc2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Partner Balances
                </h2>
                <Wallet className="w-4 h-4 text-slate-400" />
              </div>

              {[khata.partnerA, khata.partnerB, ...khata.subPartnerRows].map((p) => (
                <div
                  key={p.partnerKey}
                  className="py-3 border-b border-slate-100 dark:border-slate-800 last:border-b-0 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {p.name}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        ({p.sharePct}%{p.isCorePartner ? '' : ' · Site Partner'})
                      </span>
                    </span>
                    <span
                      className={`font-mono tabular-nums text-sm font-semibold shrink-0 ${
                        p.netBalancePkr > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : p.netBalancePkr < 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {formatPkr(p.netBalancePkr, khataSettings.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 gap-2">
                    <span className="truncate">{p.status}</span>
                    <span className="font-mono tabular-nums shrink-0">
                      Withdrawn: {formatPkr(p.totalWithdrawnPkr, khataSettings.currency)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">Shared Pool Cash</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {formatPkr(khata.remainingCashInPoolPkr, khataSettings.currency)}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Website Groups Combined Rollup */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Website Groups — Combined Performance
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aggregated earnings, 28-day Search Console traffic, and time invested per group
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('websites')}
            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
          >
            Manage Websites & Groups
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {groupRollups.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Globe className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-700" />
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
              No websites added yet
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Add your first website and organize sites into groups to track combined earnings, Search Console traffic, and team hours.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('websites')}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
            >
              Add First Website
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6">Group Name</th>
                  <th className="py-3 px-4 text-right">Sites</th>
                  <th className="py-3 px-4 text-right">GSC Clicks (28d)</th>
                  <th className="py-3 px-4 text-right">Time Logged</th>
                  {hasFinance && <th className="py-3 px-4 text-right">Combined Revenue</th>}
                  {hasFinance && <th className="py-3 px-6 text-right">Yield / Hr</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {groupRollups.map((g) => (
                  <tr
                    key={g.groupId}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="py-3 px-6 font-medium text-slate-900 dark:text-slate-100">
                      {g.groupName}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {g.websiteCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatCompactNumber(g.combinedClicks28d)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatDuration(g.combinedMinutes)}
                    </td>
                    {hasFinance && (
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {formatPkr(g.combinedRevenuePkr, khataSettings.currency)}
                      </td>
                    )}
                    {hasFinance && (
                      <td className="py-3 px-6 text-right font-mono tabular-nums text-teal-700 dark:text-teal-400">
                        {g.pkrPerHour > 0 ? formatPkr(g.pkrPerHour, khataSettings.currency) : '—'}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Bottom 2-Column Split: Active Websites Quick Launch + Recent Work Logs */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Websites Snapshot
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('websites')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
            >
              View all
            </button>
          </div>
          {websites.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No websites available in your workspace yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {websites.slice(0, 6).map((site) => {
                const att = attentionBySiteId.get(site.id);
                return (
                  <div
                    key={site.id}
                    className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectWebsite(site.id)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate hover:text-teal-700 dark:hover:text-teal-400">
                        {site.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {site.domain} · {site.monetizationNetwork} · {site.siteGmail || site.gscEmail || 'Gmail not set'}
                      </div>
                    </button>
                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right">
                        <div className="text-xs font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                          {formatCompactNumber(site.gscClicks28d)} clicks
                        </div>
                        {att && att.todayMinutes > 0 ? (
                          <div className="text-xs text-emerald-600 dark:text-emerald-400 font-mono tabular-nums inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            {formatDuration(att.todayMinutes)} today
                          </div>
                        ) : att?.needsAttentionToday ? (
                          <div className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                            No work today
                          </div>
                        ) : (
                          <div className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                            {site.status}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          startTimer({ websiteId: site.id, websiteName: site.name });
                          onNavigate('time');
                        }}
                        title={`Start timer on ${site.name}`}
                        className="p-2 text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                      >
                        <Play className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent Work Logs
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('time')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
            >
              Open Time Tracker
            </button>
          </div>
          {timeLogs.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Clock className="w-6 h-6 mx-auto text-slate-300 dark:text-slate-700" />
              <div className="text-xs text-slate-500">
                No time logs recorded yet. Start a timer on any website to track work sessions.
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {timeLogs.slice(0, 6).map((log) => (
                <div key={log.id} className="px-6 py-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {log.workSummary}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {log.websiteName} · {log.userName} · {log.workCategory} · {log.workDate}
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-xs font-semibold text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0">
                    {formatDuration(log.durationMinutes)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
