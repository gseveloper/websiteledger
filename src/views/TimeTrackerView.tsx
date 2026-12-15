import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Clock,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useErpData } from '../context/ErpDataContext';
import { createTimeLog, deleteTimeLog } from '../lib/erpService';
import { formatDuration, formatPkr } from '../lib/khataEngine';
import { canAccessFinance, isAdminRole } from '../types/erp';

interface TimeTrackerViewProps {
  openManualLogSignal: number;
}

const WORK_CATEGORIES = [
  'Content Writing',
  'SEO & Link Building',
  'Technical Dev',
  'Design / UI',
  'Research / Audit',
  'Management',
];

function formatClock(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export function TimeTrackerView({ openManualLogSignal }: TimeTrackerViewProps) {
  const { account } = useAuth();
  const {
    websites,
    tasks,
    timeLogs,
    incomes,
    khataSettings,
    timer,
    elapsedSeconds,
    startTimer,
    pauseTimer,
    resumeTimer,
    updateTimerDraft,
    discardTimer,
    stopAndSaveTimer,
    refreshData,
  } = useErpData();

  const hasFinance = canAccessFinance(account?.role);
  const isAdmin = isAdminRole(account?.role);

  // Live timer selector state when timer is idle
  const [selectedSiteId, setSelectedSiteId] = useState(websites[0]?.id || '');
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [workCategory, setWorkCategory] = useState('SEO & Link Building');
  const [workSummary, setWorkSummary] = useState('');
  const [savingTimer, setSavingTimer] = useState(false);

  // Manual Time Log Modal
  const [manualOpen, setManualOpen] = useState(false);
  const [manualSaving, setManualSaving] = useState(false);
  const [manualForm, setManualForm] = useState({
    websiteId: '',
    taskId: '',
    workDate: new Date().toISOString().slice(0, 10),
    hours: '1',
    minutes: '0',
    workCategory: 'Content Writing',
    workSummary: '',
  });

  // Filter for log table
  const [filterWebsiteId, setFilterWebsiteId] = useState('all');

  useEffect(() => {
    if (!selectedSiteId && websites.length > 0) {
      setSelectedSiteId(websites[0].id);
    }
  }, [websites, selectedSiteId]);

  useEffect(() => {
    if (openManualLogSignal > 0) {
      setManualForm((f) => ({
        ...f,
        websiteId: f.websiteId || websites[0]?.id || '',
      }));
      setManualOpen(true);
    }
  }, [openManualLogSignal, websites]);

  const tasksForSelectedSite = useMemo(
    () => tasks.filter((t) => t.websiteId === (timer.isRunning ? timer.websiteId : selectedSiteId)),
    [tasks, timer.isRunning, timer.websiteId, selectedSiteId],
  );

  const tasksForManualSite = useMemo(
    () => tasks.filter((t) => t.websiteId === manualForm.websiteId),
    [tasks, manualForm.websiteId],
  );

  // Per-Website Time & ROI Analytics
  const websiteTimeBreakdown = useMemo(() => {
    return websites
      .map((site) => {
        const logs = timeLogs.filter((l) => l.websiteId === site.id);
        const mins = logs.reduce((s, l) => s + l.durationMinutes, 0);
        const rev = incomes
          .filter((i) => i.websiteId === site.id)
          .reduce((s, i) => s + i.netAmountPkr, 0);
        const hours = Number((mins / 60).toFixed(2));
        return {
          websiteId: site.id,
          name: site.name,
          domain: site.domain,
          sessions: logs.length,
          minutes: mins,
          hours,
          revenuePkr: rev,
          pkrPerHour: hours > 0 ? Math.round(rev / hours) : 0,
        };
      })
      .sort((a, b) => b.minutes - a.minutes);
  }, [websites, timeLogs, incomes]);

  // Per-User Time Breakdown
  const userTimeBreakdown = useMemo(() => {
    const map = new Map<string, { userId: string; userName: string; minutes: number; sessions: number }>();
    timeLogs.forEach((l) => {
      const existing = map.get(l.userId) || {
        userId: l.userId,
        userName: l.userName,
        minutes: 0,
        sessions: 0,
      };
      existing.minutes += l.durationMinutes;
      existing.sessions += 1;
      map.set(l.userId, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.minutes - a.minutes);
  }, [timeLogs]);

  const filteredLogs = useMemo(() => {
    if (filterWebsiteId === 'all') return timeLogs;
    return timeLogs.filter((l) => l.websiteId === filterWebsiteId);
  }, [timeLogs, filterWebsiteId]);

  const handleStartLive = () => {
    const site = websites.find((w) => w.id === selectedSiteId);
    if (!site) return;
    const task = tasks.find((t) => t.id === selectedTaskId);
    startTimer({
      websiteId: site.id,
      websiteName: site.name,
      taskId: task?.id || '',
      taskTitle: task?.title || '',
      workCategory,
      workSummary,
    });
  };

  const handleStopAndSave = async () => {
    setSavingTimer(true);
    try {
      await stopAndSaveTimer();
      setWorkSummary('');
      setSelectedTaskId('');
    } finally {
      setSavingTimer(false);
    }
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const site = websites.find((w) => w.id === manualForm.websiteId);
    if (!site || !account) return;
    const totalMins = Math.max(
      1,
      Math.round((Number(manualForm.hours) || 0) * 60 + (Number(manualForm.minutes) || 0)),
    );
    const task = tasks.find((t) => t.id === manualForm.taskId);

    setManualSaving(true);
    try {
      await createTimeLog({
        websiteId: site.id,
        websiteName: site.name,
        taskId: task?.id || '',
        taskTitle: task?.title || '',
        userName: account.displayName,
        workDate: manualForm.workDate,
        durationMinutes: totalMins,
        workCategory: manualForm.workCategory,
        workSummary: manualForm.workSummary.trim() || `Worked on ${site.name}`,
      });
      await refreshData();
      setManualOpen(false);
      setManualForm((f) => ({ ...f, workSummary: '', taskId: '' }));
    } finally {
      setManualSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Work Session Timer */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Live Website Work Timer
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Track exact minutes spent on each website and record what work was completed.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white tracking-tight">
              {formatClock(elapsedSeconds)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <select
            disabled={timer.isRunning}
            value={timer.isRunning ? timer.websiteId : selectedSiteId}
            onChange={(e) => {
              setSelectedSiteId(e.target.value);
              setSelectedTaskId('');
            }}
            className="px-3 py-2.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
          >
            <option value="">Select website...</option>
            {websites.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>

          <select
            value={timer.isRunning ? timer.taskId : selectedTaskId}
            onChange={(e) => {
              const id = e.target.value;
              const t = tasks.find((x) => x.id === id);
              if (timer.isRunning) {
                updateTimerDraft({ taskId: id, taskTitle: t?.title || '' });
              } else {
                setSelectedTaskId(id);
              }
            }}
            className="px-3 py-2.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
          >
            <option value="">Optional: Link to task</option>
            {tasksForSelectedSite.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>

          <select
            value={timer.isRunning ? timer.workCategory : workCategory}
            onChange={(e) => {
              if (timer.isRunning) {
                updateTimerDraft({ workCategory: e.target.value });
              } else {
                setWorkCategory(e.target.value);
              }
            }}
            className="px-3 py-2.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
          >
            {WORK_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <input
            type="text"
            placeholder="What are you working on? (Kiya kaam kia)"
            value={timer.isRunning ? timer.workSummary : workSummary}
            onChange={(e) => {
              if (timer.isRunning) {
                updateTimerDraft({ workSummary: e.target.value });
              } else {
                setWorkSummary(e.target.value);
              }
            }}
            className="px-3 py-2.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
          />
        </div>

        <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
          <div className="flex items-center gap-2">
            {!timer.isRunning ? (
              <button
                type="button"
                disabled={!selectedSiteId}
                onClick={handleStartLive}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                Start Timer
              </button>
            ) : (
              <>
                {timer.isPaused ? (
                  <button
                    type="button"
                    onClick={resumeTimer}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Resume
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={pauseTimer}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-amber-800 dark:text-amber-200 bg-amber-100 dark:bg-amber-950/60 hover:bg-amber-200 rounded-lg"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    Pause
                  </button>
                )}
                <button
                  type="button"
                  disabled={savingTimer}
                  onClick={() => void handleStopAndSave()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 rounded-lg disabled:opacity-60"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  {savingTimer ? 'Saving...' : 'Stop & Log Work'}
                </button>
                <button
                  type="button"
                  onClick={discardTimer}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-500 hover:text-red-600"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Discard
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setManualForm((f) => ({
                ...f,
                websiteId: f.websiteId || websites[0]?.id || '',
              }));
              setManualOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Manual Time Log
          </button>
        </div>
      </section>

      {/* Time Analytics: Hours per Website Chart + Team Breakdown */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Hours Invested by Website
            </h3>
            <p className="text-xs text-slate-500">
              See exactly how much time each website receives across your team
            </p>
          </div>
          {websiteTimeBreakdown.every((w) => w.minutes === 0) ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Start a timer or log a manual session to see hours per website here.
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={websiteTimeBreakdown.slice(0, 8)}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} unit="h" />
                  <Tooltip
                    formatter={(val: unknown) => [`${val} hrs`, 'Logged Time']}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #334155',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="hours" fill="#0f766e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Team Hours Breakdown
            </h3>
          </div>
          {userTimeBreakdown.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No team time logged yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {userTimeBreakdown.map((u) => (
                <div key={u.userId} className="px-6 py-3.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {u.userName}
                    </div>
                    <div className="text-slate-500">{u.sessions} sessions</div>
                  </div>
                  <div className="font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                    {formatDuration(u.minutes)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Per-Website Time & Yield Table */}
      {websiteTimeBreakdown.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Website Time Investment & Yield Summary
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Website</th>
                  <th className="py-3 px-4 text-right">Sessions</th>
                  <th className="py-3 px-4 text-right">Total Time</th>
                  {hasFinance && <th className="py-3 px-4 text-right">Revenue</th>}
                  {hasFinance && <th className="py-3 px-6 text-right">Effective Rate / Hr</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {websiteTimeBreakdown.map((w) => (
                  <tr key={w.websiteId}>
                    <td className="py-3 px-6">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{w.name}</div>
                      <div className="text-slate-500">{w.domain}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{w.sessions}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                      {formatDuration(w.minutes)}
                    </td>
                    {hasFinance && (
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatPkr(w.revenuePkr, khataSettings.currency)}
                      </td>
                    )}
                    {hasFinance && (
                      <td className="py-3 px-6 text-right font-mono tabular-nums text-teal-700 dark:text-teal-400 font-semibold">
                        {w.pkrPerHour > 0 ? formatPkr(w.pkrPerHour, khataSettings.currency) : '—'}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Work Log History */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Detailed Work Diary ({filteredLogs.length} entries)
          </h3>
          <select
            value={filterWebsiteId}
            onChange={(e) => setFilterWebsiteId(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            <option value="all">All Websites</option>
            {websites.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Clock className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-700" />
            <div className="text-xs text-slate-500">No time logs recorded yet.</div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Date</th>
                  <th className="py-3 px-4">Website & Category</th>
                  <th className="py-3 px-4">Work Done</th>
                  <th className="py-3 px-4">Team Member</th>
                  <th className="py-3 px-4 text-right">Duration</th>
                  <th className="py-3 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredLogs.map((log) => {
                  const canDelete = isAdmin || log.userId === account?.uid;
                  return (
                    <tr key={log.id}>
                      <td className="py-3 px-6 font-mono tabular-nums">{log.workDate}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {log.websiteName}
                        </div>
                        <div className="text-slate-500">{log.workCategory}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300 max-w-md">
                        <div>{log.workSummary}</div>
                        {log.taskTitle && (
                          <div className="text-slate-400">Task: {log.taskTitle}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {log.userName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                        {formatDuration(log.durationMinutes)}
                      </td>
                      <td className="py-3 px-6 text-right">
                        {canDelete && (
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteTimeLog(log.id);
                              await refreshData();
                            }}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                            title="Delete log"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Manual Time Log Modal */}
      {manualOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Add Manual Work Time Log
              </h3>
              <button type="button" onClick={() => setManualOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveManual} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Website *</label>
                  <select
                    required
                    value={manualForm.websiteId}
                    onChange={(e) => setManualForm((f) => ({ ...f, websiteId: e.target.value, taskId: '' }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="">Select website...</option>
                    {websites.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Work Date *</label>
                  <input
                    type="date"
                    required
                    value={manualForm.workDate}
                    onChange={(e) => setManualForm((f) => ({ ...f, workDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Hours</label>
                  <input
                    type="number"
                    min="0"
                    max="24"
                    value={manualForm.hours}
                    onChange={(e) => setManualForm((f) => ({ ...f, hours: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Minutes</label>
                  <input
                    type="number"
                    min="0"
                    max="59"
                    value={manualForm.minutes}
                    onChange={(e) => setManualForm((f) => ({ ...f, minutes: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Work Category</label>
                  <select
                    value={manualForm.workCategory}
                    onChange={(e) => setManualForm((f) => ({ ...f, workCategory: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {WORK_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Linked Task (Optional)</label>
                  <select
                    value={manualForm.taskId}
                    onChange={(e) => setManualForm((f) => ({ ...f, taskId: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="">None</option>
                    {tasksForManualSite.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">What work was done on this website? *</label>
                <textarea
                  rows={3}
                  required
                  value={manualForm.workSummary}
                  onChange={(e) => setManualForm((f) => ({ ...f, workSummary: e.target.value }))}
                  placeholder="e.g. Published 2 SEO guides, fixed Core Web Vitals, updated QashAds placements"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={manualSaving}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                >
                  {manualSaving ? 'Saving...' : 'Save Time Log'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
