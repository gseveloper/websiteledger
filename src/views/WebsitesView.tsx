import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Check,
  Clock,
  Code2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FolderPlus,
  Globe,
  KeyRound,
  Layers,
  Mail,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useErpData } from '../context/ErpDataContext';
import {
  createTimeLog,
  createWebsite,
  createWebsiteCredential,
  createWebsiteGroup,
  deleteWebsite,
  deleteWebsiteCredential,
  deleteWebsiteGroup,
  listWebsiteCredentials,
  saveWebsiteGscSnapshot,
  updateWebsite,
  updateWebsiteGroup,
  type WebsiteFormPayload,
} from '../lib/erpService';
import {
  connectGscGmailAccount,
  fetchGscAnalytics,
  fetchGscSites,
  getCachedGscToken,
  parseGscCsv,
  type GscSiteEntry,
} from '../lib/gscService';
import {
  computeGroupRollups,
  computeWebsiteAttention,
  formatCompactNumber,
  formatDuration,
  formatPkr,
  getTodayDateStr,
  type WebsiteAttentionStatus,
} from '../lib/khataEngine';
import {
  canAccessFinance,
  canAccessVault,
  canEditTasks,
  canManageWebsites,
  type Website,
  type WebsiteCredential,
  type WebsiteGroup,
  type WebsiteStatus,
} from '../types/erp';
import { WebsitePpiAnalyticsTab } from '../components/WebsitePpiAnalyticsTab';

interface WebsitesViewProps {
  selectedWebsiteId: string | null;
  onSelectWebsite: (id: string | null) => void;
  openCreateModalSignal: number;
}

const EMPTY_SITE_FORM: WebsiteFormPayload = {
  name: '',
  domain: '',
  groupId: '',
  category: 'Content / Niche',
  monetizationNetwork: 'QashAds',
  status: 'active',
  gscEmail: '',
  gscPropertyUrl: '',
  hostingProvider: '',
  domainRegistrar: '',
  renewalDate: '',
  monthlyTargetPkr: 0,
  notes: '',
  wpAdminUrl: '',
  wpUsername: '',
  wpPassword: '',
  siteGmail: '',
  siteGmailPassword: '',
  adTrackingUrl: '',
  ppiScript: '',
  ppiStatsUrl: '',
  assignedUserIds: [],
};

const QUICK_WORK_CATEGORIES = [
  'Content Writing',
  'SEO & Link Building',
  'Technical Dev',
  'Design / UI',
  'Research / Audit',
  'Management',
];

export function WebsitesView({
  selectedWebsiteId,
  onSelectWebsite,
  openCreateModalSignal,
}: WebsitesViewProps) {
  const { account } = useAuth();
  const {
    websites,
    groups,
    incomes,
    expenses,
    tasks,
    timeLogs,
    members,
    khataSettings,
    startTimer,
    refreshData,
  } = useErpData();

  const canManage = canManageWebsites(account?.role);
  const canVault = canAccessVault(account?.role);
  const hasFinance = canAccessFinance(account?.role);
  const canSyncGsc = canEditTasks(account?.role);

  const [viewTab, setViewTab] = useState<'sites' | 'groups'>('sites');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterGroupId, setFilterGroupId] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [onlyNeedsAttention, setOnlyNeedsAttention] = useState(false);

  // Create / Edit Website Modal
  const [siteModalOpen, setSiteModalOpen] = useState(false);
  const [editingSiteId, setEditingSiteId] = useState<string | null>(null);
  const [siteForm, setSiteForm] = useState<WebsiteFormPayload>(EMPTY_SITE_FORM);
  const [savingSite, setSavingSite] = useState(false);
  const [siteError, setSiteError] = useState<string | null>(null);

  // Quick Log Today's Work Modal (from website detail)
  const [quickLogOpen, setQuickLogOpen] = useState(false);
  const [quickLogSaving, setQuickLogSaving] = useState(false);
  const [quickLogForm, setQuickLogForm] = useState({
    hours: '0',
    minutes: '30',
    workCategory: 'SEO & Link Building',
    workSummary: '',
  });

  // Create / Edit Group Modal
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<WebsiteGroup | null>(null);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupColor, setGroupColor] = useState('#0f766e');
  const [savingGroup, setSavingGroup] = useState(false);

  // Website Detail Workspace Sub-tab
  const [detailTab, setDetailTab] = useState<'overview' | 'ppi' | 'gsc' | 'vault' | 'activity'>('overview');

  // GSC Multi-Gmail State
  const [gscBusy, setGscBusy] = useState(false);
  const [gscError, setGscError] = useState<string | null>(null);
  const [gscSuccess, setGscSuccess] = useState<string | null>(null);
  const [gscSitesList, setGscSitesList] = useState<GscSiteEntry[]>([]);
  const [gscConnectedEmail, setGscConnectedEmail] = useState<string>('');
  const [selectedPropertyUrl, setSelectedPropertyUrl] = useState<string>('');
  const [gscDaysWindow, setGscDaysWindow] = useState<number>(28);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [csvInput, setCsvInput] = useState('');
  const [manualGscOpen, setManualGscOpen] = useState(false);
  const [manualGscForm, setManualGscForm] = useState({
    gscEmail: '',
    clicks: '0',
    impressions: '0',
    ctr: '0',
    avgPosition: '0',
  });

  // Vault State (Admin Only)
  const [credentials, setCredentials] = useState<WebsiteCredential[]>([]);
  const [loadingVault, setLoadingVault] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [credForm, setCredForm] = useState({
    label: '',
    loginUrl: '',
    username: '',
    secretValue: '',
    notes: '',
  });
  const [addingCred, setAddingCred] = useState(false);

  useEffect(() => {
    if (openCreateModalSignal > 0 && canManage) {
      setEditingSiteId(null);
      setSiteForm(EMPTY_SITE_FORM);
      setSiteError(null);
      setSiteModalOpen(true);
    }
  }, [openCreateModalSignal, canManage]);

  const selectedWebsite = useMemo(
    () => websites.find((w) => w.id === selectedWebsiteId) || null,
    [websites, selectedWebsiteId],
  );

  // Load credentials when opening vault tab on a website
  useEffect(() => {
    if (!selectedWebsite || detailTab !== 'vault' || !canVault) return;
    let cancelled = false;
    setLoadingVault(true);
    listWebsiteCredentials(selectedWebsite.id)
      .then((rows) => {
        if (!cancelled) setCredentials(rows);
      })
      .catch((err) => {
        console.error('Vault fetch failed:', err);
      })
      .finally(() => {
        if (!cancelled) setLoadingVault(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedWebsite, detailTab, canVault]);

  // Reset GSC picker state when switching selected website
  useEffect(() => {
    setGscError(null);
    setGscSuccess(null);
    setGscSitesList([]);
    setSelectedPropertyUrl(selectedWebsite?.gscPropertyUrl || '');
    setGscConnectedEmail(selectedWebsite?.gscEmail || '');
    setManualGscForm({
      gscEmail: selectedWebsite?.gscEmail || '',
      clicks: String(selectedWebsite?.gscClicks28d ?? 0),
      impressions: String(selectedWebsite?.gscImpressions28d ?? 0),
      ctr: String(selectedWebsite?.gscCtr28d ?? 0),
      avgPosition: String(selectedWebsite?.gscAvgPosition28d ?? 0),
    });
  }, [
    selectedWebsite?.id,
    selectedWebsite?.gscPropertyUrl,
    selectedWebsite?.gscEmail,
    selectedWebsite?.gscClicks28d,
    selectedWebsite?.gscImpressions28d,
    selectedWebsite?.gscCtr28d,
    selectedWebsite?.gscAvgPosition28d,
  ]);

  const groupMap = useMemo(() => {
    const m = new Map<string, WebsiteGroup>();
    groups.forEach((g) => m.set(g.id, g));
    return m;
  }, [groups]);

  const siteStatsMap = useMemo(() => {
    const map = new Map<
      string,
      { revenuePkr: number; expensePkr: number; minutes: number; openTasks: number }
    >();
    websites.forEach((w) => {
      const rev = incomes
        .filter((i) => i.websiteId === w.id)
        .reduce((s, i) => s + i.netAmountPkr, 0);
      const exp = expenses
        .filter((e) => e.websiteId === w.id)
        .reduce((s, e) => s + e.amountPkr, 0);
      const mins = timeLogs
        .filter((t) => t.websiteId === w.id)
        .reduce((s, t) => s + t.durationMinutes, 0);
      const openTasks = tasks.filter((t) => t.websiteId === w.id && t.status !== 'done').length;
      map.set(w.id, { revenuePkr: rev, expensePkr: exp, minutes: mins, openTasks });
    });
    return map;
  }, [websites, incomes, expenses, timeLogs, tasks]);

  const groupRollups = useMemo(
    () => computeGroupRollups(groups, websites, incomes, expenses, timeLogs),
    [groups, websites, incomes, expenses, timeLogs],
  );

  const todayStr = getTodayDateStr();

  const attentionMap = useMemo(() => {
    const map = new Map<string, WebsiteAttentionStatus>();
    websites.forEach((w) => {
      map.set(w.id, computeWebsiteAttention(w, timeLogs, todayStr));
    });
    return map;
  }, [websites, timeLogs, todayStr]);

  const memberNameMap = useMemo(() => {
    const map = new Map<string, string>();
    members.forEach((m) => map.set(m.uid, m.displayName));
    return map;
  }, [members]);

  const attentionCount = useMemo(
    () =>
      websites.filter((w) => attentionMap.get(w.id)?.needsAttentionToday).length,
    [websites, attentionMap],
  );

  const filteredWebsites = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return websites.filter((w) => {
      if (onlyNeedsAttention && !attentionMap.get(w.id)?.needsAttentionToday) return false;
      if (filterGroupId !== 'all') {
        if (filterGroupId === 'ungrouped' && w.groupId) return false;
        if (filterGroupId !== 'ungrouped' && w.groupId !== filterGroupId) return false;
      }
      if (filterStatus !== 'all' && w.status !== filterStatus) return false;
      if (q) {
        const assignedNames = (w.assignedUserIds || [])
          .map((id) => memberNameMap.get(id) || '')
          .join(' ');
        const hay = `${w.name} ${w.domain} ${w.gscEmail} ${w.siteGmail || ''} ${w.monetizationNetwork} ${w.category} ${assignedNames}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    websites,
    onlyNeedsAttention,
    attentionMap,
    filterGroupId,
    filterStatus,
    searchQuery,
    memberNameMap,
  ]);

  const openEditSite = (site: Website) => {
    setEditingSiteId(site.id);
    setSiteForm({
      name: site.name,
      domain: site.domain,
      groupId: site.groupId,
      category: site.category,
      monetizationNetwork: site.monetizationNetwork,
      status: site.status,
      gscEmail: site.gscEmail,
      gscPropertyUrl: site.gscPropertyUrl,
      hostingProvider: site.hostingProvider,
      domainRegistrar: site.domainRegistrar,
      renewalDate: site.renewalDate,
      monthlyTargetPkr: site.monthlyTargetPkr,
      notes: site.notes,
      wpAdminUrl: site.wpAdminUrl || '',
      wpUsername: site.wpUsername || '',
      wpPassword: site.wpPassword || '',
      siteGmail: site.siteGmail || site.gscEmail || '',
      siteGmailPassword: site.siteGmailPassword || '',
      adTrackingUrl: site.adTrackingUrl || '',
      ppiScript: site.ppiScript || '',
      ppiStatsUrl: site.ppiStatsUrl || '',
      assignedUserIds: site.assignedUserIds || [],
    });
    setSiteError(null);
    setSiteModalOpen(true);
  };

  const handleQuickLogWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWebsite || !account) return;
    const totalMins = Math.max(
      1,
      Math.round((Number(quickLogForm.hours) || 0) * 60 + (Number(quickLogForm.minutes) || 0)),
    );
    setQuickLogSaving(true);
    try {
      await createTimeLog({
        websiteId: selectedWebsite.id,
        websiteName: selectedWebsite.name,
        taskId: '',
        taskTitle: '',
        userName: account.displayName || account.email,
        workDate: getTodayDateStr(),
        durationMinutes: totalMins,
        workCategory: quickLogForm.workCategory,
        workSummary: quickLogForm.workSummary.trim() || `Daily work on ${selectedWebsite.name}`,
      });
      await refreshData();
      setQuickLogOpen(false);
      setQuickLogForm({
        hours: '0',
        minutes: '30',
        workCategory: 'SEO & Link Building',
        workSummary: '',
      });
    } finally {
      setQuickLogSaving(false);
    }
  };

  const handleSaveSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siteForm.name.trim() || !siteForm.domain.trim()) return;
    setSavingSite(true);
    setSiteError(null);
    try {
      if (editingSiteId) {
        await updateWebsite(editingSiteId, siteForm);
        await refreshData();
      } else {
        const created = await createWebsite(siteForm);
        await refreshData();
        onSelectWebsite(created.id);
      }
      setSiteModalOpen(false);
    } catch (err) {
      setSiteError(err instanceof Error ? err.message : 'Failed to save website.');
    } finally {
      setSavingSite(false);
    }
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    setSavingGroup(true);
    try {
      if (editingGroup) {
        await updateWebsiteGroup(editingGroup.id, {
          name: groupName,
          description: groupDesc,
          accentColor: groupColor,
        });
      } else {
        await createWebsiteGroup({
          name: groupName,
          description: groupDesc,
          accentColor: groupColor,
        });
      }
      await refreshData();
      setGroupModalOpen(false);
      setEditingGroup(null);
      setGroupName('');
      setGroupDesc('');
    } finally {
      setSavingGroup(false);
    }
  };

  // Multi-Gmail Google Search Console Connect & Sync
  const handleConnectGscGmail = async (hintEmail?: string) => {
    if (!selectedWebsite) return;
    setGscBusy(true);
    setGscError(null);
    setGscSuccess(null);
    try {
      const session = await connectGscGmailAccount(hintEmail || selectedWebsite.gscEmail);
      setGscConnectedEmail(session.email);
      const sites = await fetchGscSites(session.accessToken);
      setGscSitesList(sites);

      if (sites.length === 0) {
        setGscError(
          `Connected ${session.email}, but no verified Google Search Console properties were found on this Gmail account.`,
        );
        return;
      }

      // Auto-match by domain if possible
      const cleanDomain = selectedWebsite.domain.toLowerCase().replace(/^www\./, '');
      const matched =
        sites.find((s) => s.siteUrl === selectedWebsite.gscPropertyUrl) ||
        sites.find((s) => s.siteUrl.toLowerCase().includes(cleanDomain)) ||
        sites[0];
      setSelectedPropertyUrl(matched.siteUrl);

      // Immediately sync the matched property
      const analytics = await fetchGscAnalytics(session.accessToken, matched.siteUrl, gscDaysWindow);
      await saveWebsiteGscSnapshot(selectedWebsite.id, {
        gscEmail: session.email,
        gscPropertyUrl: matched.siteUrl,
        gscClicks28d: analytics.clicks,
        gscImpressions28d: analytics.impressions,
        gscCtr28d: analytics.ctr,
        gscAvgPosition28d: analytics.avgPosition,
        gscLastSyncedAt: analytics.syncedAt,
        gscDailyMetrics: analytics.dailyMetrics,
        gscTopQueries: analytics.topQueries,
      });
      await refreshData();
      setGscSuccess(`Synced ${matched.siteUrl} via ${session.email} (${analytics.clicks.toLocaleString()} clicks).`);
    } catch (err) {
      setGscError(err instanceof Error ? err.message : 'Google Search Console sync failed.');
    } finally {
      setGscBusy(false);
    }
  };

  const handleSyncSelectedProperty = async () => {
    if (!selectedWebsite || !selectedPropertyUrl) return;
    setGscBusy(true);
    setGscError(null);
    setGscSuccess(null);
    try {
      const targetEmail = gscConnectedEmail || selectedWebsite.gscEmail;
      let session = targetEmail ? getCachedGscToken(targetEmail) : null;
      if (!session) {
        session = await connectGscGmailAccount(targetEmail);
        setGscConnectedEmail(session.email);
      }
      const analytics = await fetchGscAnalytics(session.accessToken, selectedPropertyUrl, gscDaysWindow);
      await saveWebsiteGscSnapshot(selectedWebsite.id, {
        gscEmail: session.email,
        gscPropertyUrl: selectedPropertyUrl,
        gscClicks28d: analytics.clicks,
        gscImpressions28d: analytics.impressions,
        gscCtr28d: analytics.ctr,
        gscAvgPosition28d: analytics.avgPosition,
        gscLastSyncedAt: analytics.syncedAt,
        gscDailyMetrics: analytics.dailyMetrics,
        gscTopQueries: analytics.topQueries,
      });
      await refreshData();
      setGscSuccess(`Updated traffic snapshot for ${selectedPropertyUrl} from ${session.email}.`);
    } catch (err) {
      setGscError(err instanceof Error ? err.message : 'Failed to refresh Search Console metrics.');
    } finally {
      setGscBusy(false);
    }
  };

  const handleImportGscCsv = async () => {
    if (!selectedWebsite || !csvInput.trim()) return;
    setGscBusy(true);
    setGscError(null);
    setGscSuccess(null);
    try {
      const parsed = parseGscCsv(csvInput);
      await saveWebsiteGscSnapshot(selectedWebsite.id, {
        gscEmail: selectedWebsite.gscEmail || gscConnectedEmail || 'csv-import',
        gscPropertyUrl: selectedWebsite.gscPropertyUrl || `https://${selectedWebsite.domain}/`,
        gscClicks28d: parsed.clicks,
        gscImpressions28d: parsed.impressions,
        gscCtr28d: parsed.ctr,
        gscAvgPosition28d: parsed.avgPosition,
        gscLastSyncedAt: new Date().toISOString(),
        gscDailyMetrics:
          parsed.mode === 'dates' ? parsed.dailyMetrics : selectedWebsite.gscDailyMetrics,
        gscTopQueries:
          parsed.mode === 'queries' ? parsed.topQueries : selectedWebsite.gscTopQueries,
      });
      await refreshData();
      setCsvImportOpen(false);
      setCsvInput('');
      setGscSuccess(`Imported Search Console ${parsed.mode} CSV (${parsed.clicks.toLocaleString()} clicks).`);
    } catch (err) {
      setGscError(err instanceof Error ? err.message : 'Failed to parse CSV.');
    } finally {
      setGscBusy(false);
    }
  };

  const handleSaveManualGsc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWebsite) return;
    setGscBusy(true);
    setGscError(null);
    setGscSuccess(null);
    try {
      const clicks = Math.max(0, Math.round(Number(manualGscForm.clicks) || 0));
      const impressions = Math.max(0, Math.round(Number(manualGscForm.impressions) || 0));
      const computedCtr =
        Number(manualGscForm.ctr) > 0
          ? Number(manualGscForm.ctr)
          : impressions > 0
            ? Number(((clicks / impressions) * 100).toFixed(2))
            : 0;
      const avgPosition = Math.max(0, Number(manualGscForm.avgPosition) || 0);

      await saveWebsiteGscSnapshot(selectedWebsite.id, {
        gscEmail: manualGscForm.gscEmail.trim() || selectedWebsite.gscEmail || 'manual-entry',
        gscPropertyUrl: selectedWebsite.gscPropertyUrl || `https://${selectedWebsite.domain}/`,
        gscClicks28d: clicks,
        gscImpressions28d: impressions,
        gscCtr28d: computedCtr,
        gscAvgPosition28d: avgPosition,
        gscLastSyncedAt: new Date().toISOString(),
        gscDailyMetrics: selectedWebsite.gscDailyMetrics,
        gscTopQueries: selectedWebsite.gscTopQueries,
      });
      await refreshData();
      setManualGscOpen(false);
      setGscSuccess(`Saved traffic snapshot (${clicks.toLocaleString()} clicks, ${impressions.toLocaleString()} impressions).`);
    } catch (err) {
      setGscError(err instanceof Error ? err.message : 'Failed to update traffic metrics.');
    } finally {
      setGscBusy(false);
    }
  };

  // Credential Vault Actions
  const handleAddCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWebsite || !credForm.label.trim() || !credForm.username.trim() || !credForm.secretValue.trim()) return;
    setAddingCred(true);
    try {
      await createWebsiteCredential(selectedWebsite.id, credForm);
      const updated = await listWebsiteCredentials(selectedWebsite.id);
      setCredentials(updated);
      setCredForm({ label: '', loginUrl: '', username: '', secretValue: '', notes: '' });
    } finally {
      setAddingCred(false);
    }
  };

  const handleCopy = (id: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1600);
  };

  // ---------------------------------------------------------------------------
  // Detail View for a Selected Website
  // ---------------------------------------------------------------------------
  const detailView = (() => {
    if (!selectedWebsite) return null;
    const stats = siteStatsMap.get(selectedWebsite.id) || {
      revenuePkr: 0,
      expensePkr: 0,
      minutes: 0,
      openTasks: 0,
    };
    const attention = attentionMap.get(selectedWebsite.id) || computeWebsiteAttention(selectedWebsite, timeLogs, todayStr);
    const siteGroup = groupMap.get(selectedWebsite.groupId);
    const siteTasks = tasks.filter((t) => t.websiteId === selectedWebsite.id);
    const siteLogs = timeLogs.filter((t) => t.websiteId === selectedWebsite.id);
    const pkrPerHr = stats.minutes > 0 ? Math.round(stats.revenuePkr / (stats.minutes / 60)) : 0;
    const assignedNames = (selectedWebsite.assignedUserIds || [])
      .map((id) => memberNameMap.get(id))
      .filter(Boolean) as string[];

    return (
      <div className="space-y-6">
        {/* Daily Attention Banner when active/building site has 0m work today */}
        {attention.needsAttentionToday && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                  Needs Attention — No work logged today
                </div>
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  {attention.lastWorkDate
                    ? `Last worked on ${attention.lastWorkDate} (${attention.daysSinceLastWork === 1 ? '1 day ago' : `${attention.daysSinceLastWork} days ago`}).`
                    : 'No work session has been logged for this website yet.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => startTimer({ websiteId: selectedWebsite.id, websiteName: selectedWebsite.name })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                Start Timer
              </button>
              <button
                type="button"
                onClick={() => setQuickLogOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-950 dark:text-amber-100 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 hover:bg-amber-100/60 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                <Clock className="w-3.5 h-3.5" />
                Quick Log Today
              </button>
            </div>
          </div>
        )}

        {/* Back & Website Header */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => onSelectWebsite(null)}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
              >
                ← Back to all websites
              </button>
              <div className="flex items-center gap-3 flex-wrap">
                <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  {selectedWebsite.name}
                </h2>
                <a
                  href={`https://${selectedWebsite.domain}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-teal-700 dark:hover:text-teal-400"
                >
                  {selectedWebsite.domain}
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                {selectedWebsite.adTrackingUrl && /^https?:\/\//i.test(selectedWebsite.adTrackingUrl) && (
                  <a
                    href={selectedWebsite.adTrackingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    Ad Tracking Dashboard
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {siteGroup ? siteGroup.name : 'Ungrouped'} · {selectedWebsite.monetizationNetwork} ·{' '}
                {selectedWebsite.category} · Status: <span className="capitalize font-medium">{selectedWebsite.status}</span>
                {assignedNames.length > 0 && ` · Assigned: ${assignedNames.join(', ')}`}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => startTimer({ websiteId: selectedWebsite.id, websiteName: selectedWebsite.name })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                Start Timer
              </button>
              <button
                type="button"
                onClick={() => setQuickLogOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Clock className="w-3.5 h-3.5" />
                Log Work
              </button>
              {canManage && (
                <button
                  type="button"
                  onClick={() => openEditSite(selectedWebsite)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Details
                </button>
              )}
            </div>
          </div>

          {/* Segmented Detail Tabs */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit overflow-x-auto max-w-full">
            {(
              [
                { id: 'overview', label: 'Overview & Daily Stats' },
                { id: 'ppi', label: 'PPI & Script Analytics' },
                { id: 'gsc', label: 'Search Console Traffic' },
                ...(canVault ? [{ id: 'vault' as const, label: 'Login Vault (Admin)' }] : []),
                { id: 'activity', label: `Tasks (${siteTasks.length}) & Time` },
              ] as { id: 'overview' | 'ppi' | 'gsc' | 'vault' | 'activity'; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDetailTab(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  detailTab === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sub-tab 1: Overview & Daily Stats */}
        {detailTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
                <div className="text-xs text-slate-500">Today&apos;s Work Time</div>
                <div
                  className={`text-xl font-bold font-mono tabular-nums ${
                    attention.todayMinutes > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : attention.needsAttentionToday
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {attention.todayMinutes > 0 ? formatDuration(attention.todayMinutes) : '0m'}
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums">
                  7d: {formatDuration(attention.last7dMinutes)} · Total: {formatDuration(stats.minutes)}
                </div>
              </div>

              {hasFinance && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
                  <div className="text-xs text-slate-500">Total Recorded Earnings</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatPkr(stats.revenuePkr, khataSettings.currency)}
                  </div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    {pkrPerHr > 0
                      ? `${formatPkr(pkrPerHr, khataSettings.currency)} / hr`
                      : `Target: ${formatPkr(selectedWebsite.monthlyTargetPkr, khataSettings.currency)}/mo`}
                  </div>
                </div>
              )}

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
                <div className="text-xs text-slate-500">Search Console Clicks (28d)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {selectedWebsite.gscClicks28d.toLocaleString()}
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums">
                  CTR {selectedWebsite.gscCtr28d}% · Pos {selectedWebsite.gscAvgPosition28d || '—'}
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
                <div className="text-xs text-slate-500">Open Tasks &amp; Sessions</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {stats.openTasks} open
                </div>
                <div className="text-xs text-slate-500">
                  {siteTasks.filter((t) => t.status === 'done').length} completed · {siteLogs.length} logs
                </div>
              </div>
            </div>

            {/* Daily Time Spent Bar Chart (Last 14 Days) */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Daily Time Invested — Last 14 Days
                  </h3>
                  <p className="text-xs text-slate-500">
                    Day-by-day minutes logged on {selectedWebsite.name} (spot gaps at a glance)
                  </p>
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  Last worked: {attention.lastWorkDate || 'Never'}
                </div>
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={attention.dailySeries14d} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} unit="m" />
                    <Tooltip
                      formatter={(val: unknown) => [formatDuration(Number(val || 0)), 'Time Logged']}
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid #334155',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="minutes" fill="#0f766e" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Quick Access Credentials & Links (WordPress + Site Gmail + Ad Tracking + Assigned Team) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {canVault && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                      WordPress &amp; Website Gmail (Admin Only)
                    </h3>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openEditSite(selectedWebsite)}
                        className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
                      >
                        Edit logins
                      </button>
                    )}
                  </div>

                  {/* WordPress Login Block */}
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900 dark:text-white">WordPress Admin</span>
                      {selectedWebsite.wpAdminUrl && /^https?:\/\//i.test(selectedWebsite.wpAdminUrl) && (
                        <a
                          href={selectedWebsite.wpAdminUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline"
                        >
                          Open WP Admin <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Username</span>
                      <div className="flex items-center gap-1.5 font-mono text-slate-800 dark:text-slate-200">
                        <span>{selectedWebsite.wpUsername || 'Not set'}</span>
                        {selectedWebsite.wpUsername && (
                          <button
                            type="button"
                            onClick={() => handleCopy('wp_u', selectedWebsite.wpUsername)}
                            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            title="Copy WP username"
                          >
                            {copiedId === 'wp_u' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Password</span>
                      <div className="flex items-center gap-1.5 font-mono text-slate-800 dark:text-slate-200">
                        <span>
                          {selectedWebsite.wpPassword
                            ? revealedIds.wp_pass
                              ? selectedWebsite.wpPassword
                              : '••••••••••••'
                            : 'Not set'}
                        </span>
                        {selectedWebsite.wpPassword && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedIds((p) => ({ ...p, wp_pass: !p.wp_pass }))
                              }
                              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                              {revealedIds.wp_pass ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy('wp_p', selectedWebsite.wpPassword)}
                              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              title="Copy WP password"
                            >
                              {copiedId === 'wp_p' ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Website Gmail Block */}
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-slate-400" />
                        Website Gmail Account
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Gmail</span>
                      <div className="flex items-center gap-1.5 font-mono text-slate-800 dark:text-slate-200">
                        <span>{selectedWebsite.siteGmail || selectedWebsite.gscEmail || 'Not set'}</span>
                        {(selectedWebsite.siteGmail || selectedWebsite.gscEmail) && (
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy('gm_u', selectedWebsite.siteGmail || selectedWebsite.gscEmail)
                            }
                            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            title="Copy Gmail"
                          >
                            {copiedId === 'gm_u' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Gmail Password</span>
                      <div className="flex items-center gap-1.5 font-mono text-slate-800 dark:text-slate-200">
                        <span>
                          {selectedWebsite.siteGmailPassword
                            ? revealedIds.gm_pass
                              ? selectedWebsite.siteGmailPassword
                              : '••••••••••••'
                            : 'Not set'}
                        </span>
                        {selectedWebsite.siteGmailPassword && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedIds((p) => ({ ...p, gm_pass: !p.gm_pass }))
                              }
                              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                              {revealedIds.gm_pass ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy('gm_p', selectedWebsite.siteGmailPassword)}
                              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              title="Copy Gmail password"
                            >
                              {copiedId === 'gm_p' ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Infrastructure, Ad Tracking & Assigned Team */}
              <div
                className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 ${
                  !canVault ? 'lg:col-span-2' : ''
                }`}
              >
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Infrastructure, Ad Tracking &amp; Assigned Team
                </h3>
                <dl className="space-y-2.5 text-xs">
                  <div className="flex justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-2">
                    <dt className="text-slate-500">Ad Tracking URL</dt>
                    <dd className="font-medium text-right truncate max-w-[260px]">
                      {selectedWebsite.adTrackingUrl && /^https?:\/\//i.test(selectedWebsite.adTrackingUrl) ? (
                        <a
                          href={selectedWebsite.adTrackingUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline"
                        >
                          Open Ad Tracking <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-slate-400">Not set</span>
                      )}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-2">
                    <dt className="text-slate-500 inline-flex items-center gap-1">
                      <Code2 className="w-3.5 h-3.5" /> Download / PPI Script
                    </dt>
                    <dd className="font-medium text-right">
                      <button
                        type="button"
                        onClick={() => setDetailTab('ppi')}
                        className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline"
                      >
                        {selectedWebsite.ppiScript?.trim()
                          ? 'Saved · Open PPI Analytics'
                          : 'Add script & view analytics'}
                      </button>
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-2">
                    <dt className="text-slate-500 inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> Assigned User(s)
                    </dt>
                    <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">
                      {assignedNames.length > 0 ? assignedNames.join(', ') : 'Unassigned'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-2">
                    <dt className="text-slate-500">Search Console Gmail</dt>
                    <dd className="font-medium text-slate-900 dark:text-slate-100">
                      {selectedWebsite.gscEmail || 'Not configured'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-2">
                    <dt className="text-slate-500">Hosting Provider</dt>
                    <dd className="font-medium text-slate-900 dark:text-slate-100">
                      {selectedWebsite.hostingProvider || '—'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-2">
                    <dt className="text-slate-500">Domain Registrar</dt>
                    <dd className="font-medium text-slate-900 dark:text-slate-100">
                      {selectedWebsite.domainRegistrar || '—'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Domain Renewal Date</dt>
                    <dd
                      className={`font-mono tabular-nums ${
                        attention.renewalDaysLeft !== null && attention.renewalDaysLeft <= 30
                          ? 'text-red-600 dark:text-red-400 font-semibold'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {selectedWebsite.renewalDate || '—'}
                      {attention.renewalDaysLeft !== null && attention.renewalDaysLeft <= 30 && (
                        <span className="ml-1.5">
                          ({attention.renewalDaysLeft < 0 ? 'Overdue' : `${attention.renewalDaysLeft}d left`})
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>

                {selectedWebsite.notes && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Operational Notes
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-wrap">
                      {selectedWebsite.notes}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Sub-tab 2: PPI Script & Download Analytics */}
        {detailTab === 'ppi' && (
          <WebsitePpiAnalyticsTab
            website={selectedWebsite}
            canManage={canManage}
            canEditStats={canSyncGsc}
            onRefresh={refreshData}
          />
        )}

        {/* Sub-tab 3: Multi-Gmail Google Search Console */}
        {detailTab === 'gsc' && (
          <div className="space-y-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    Multi-Gmail Google Search Console Connection
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Each website can connect to its own Gmail account. Connecting a Gmail pulls live Search Console traffic without signing you out of SiteLedger ERP.
                  </p>
                  <div className="text-xs text-slate-600 dark:text-slate-300 pt-1">
                    Linked Gmail:{' '}
                    <span className="font-medium text-slate-900 dark:text-white">
                      {selectedWebsite.gscEmail || 'None assigned'}
                    </span>
                    {selectedWebsite.gscLastSyncedAt && (
                      <span>
                        {' '}
                        · Last synced {new Date(selectedWebsite.gscLastSyncedAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>

                {canSyncGsc && (
                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <select
                      value={gscDaysWindow}
                      onChange={(e) => setGscDaysWindow(Number(e.target.value))}
                      className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                    >
                      <option value={28}>Last 28 days</option>
                      <option value={60}>Last 60 days</option>
                      <option value={89}>Last 90 days</option>
                    </select>
                    <button
                      type="button"
                      disabled={gscBusy}
                      onClick={() => void handleConnectGscGmail()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${gscBusy ? 'animate-spin' : ''}`} />
                      {selectedWebsite.gscEmail ? 'Connect / Switch Gmail & Sync' : 'Connect Gmail & Sync GSC'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setManualGscOpen(false);
                        setCsvImportOpen((v) => !v);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Import GSC CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCsvImportOpen(false);
                        setManualGscOpen((v) => !v);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Manual Update
                    </button>
                  </div>
                )}
              </div>

              {/* Property selector if multiple sites exist on connected Gmail */}
              {gscSitesList.length > 0 && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    Properties on {gscConnectedEmail}:
                  </div>
                  <select
                    value={selectedPropertyUrl}
                    onChange={(e) => setSelectedPropertyUrl(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {gscSitesList.map((s) => (
                      <option key={s.siteUrl} value={s.siteUrl}>
                        {s.siteUrl} ({s.permissionLevel})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={gscBusy}
                    onClick={() => void handleSyncSelectedProperty()}
                    className="px-4 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                  >
                    Pull Selected Property
                  </button>
                </div>
              )}

              {gscError && (
                <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {gscError}
                </div>
              )}
              {gscSuccess && (
                <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
                  {gscSuccess}
                </div>
              )}

              {csvImportOpen && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Paste exported Search Console CSV (`Dates.csv` or `Queries.csv` — columns: Date/Query, Clicks, Impressions, CTR, Position)
                  </div>
                  <textarea
                    rows={5}
                    value={csvInput}
                    onChange={(e) => setCsvInput(e.target.value)}
                    placeholder={`Date,Clicks,Impressions,CTR,Position\n2026-12-01,142,3900,3.64%,11.2\n2026-12-02,165,4120,4.00%,10.8`}
                    className="w-full p-3 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={gscBusy}
                      onClick={() => void handleImportGscCsv()}
                      className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                    >
                      Save Imported Data
                    </button>
                    <button
                      type="button"
                      onClick={() => setCsvImportOpen(false)}
                      className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {manualGscOpen && (
                <form
                  onSubmit={handleSaveManualGsc}
                  className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Update 28-Day Search Console Traffic Snapshot Manually
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-500">GSC Gmail Account</label>
                      <input
                        type="email"
                        value={manualGscForm.gscEmail}
                        onChange={(e) =>
                          setManualGscForm((f) => ({ ...f, gscEmail: e.target.value }))
                        }
                        placeholder="site-owner@gmail.com"
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-500">Clicks (28d)</label>
                      <input
                        type="number"
                        min="0"
                        value={manualGscForm.clicks}
                        onChange={(e) =>
                          setManualGscForm((f) => ({ ...f, clicks: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-500">Impressions (28d)</label>
                      <input
                        type="number"
                        min="0"
                        value={manualGscForm.impressions}
                        onChange={(e) =>
                          setManualGscForm((f) => ({ ...f, impressions: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-500">CTR % (auto if 0)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={manualGscForm.ctr}
                        onChange={(e) => setManualGscForm((f) => ({ ...f, ctr: e.target.value }))}
                        className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-500">Avg Position</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={manualGscForm.avgPosition}
                        onChange={(e) =>
                          setManualGscForm((f) => ({ ...f, avgPosition: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={gscBusy}
                      className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                    >
                      Save Metrics
                    </button>
                    <button
                      type="button"
                      onClick={() => setManualGscOpen(false)}
                      className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* GSC 4-Metric Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                <div className="text-xs text-slate-500">Total Clicks</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {selectedWebsite.gscClicks28d.toLocaleString()}
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                <div className="text-xs text-slate-500">Total Impressions</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {selectedWebsite.gscImpressions28d.toLocaleString()}
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                <div className="text-xs text-slate-500">Average CTR</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {selectedWebsite.gscCtr28d}%
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                <div className="text-xs text-slate-500">Average Position</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {selectedWebsite.gscAvgPosition28d || '—'}
                </div>
              </div>
            </div>

            {/* Daily Traffic Chart */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Daily Clicks & Impressions Trend
              </h3>
              {selectedWebsite.gscDailyMetrics.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  No daily Search Console trend synced yet. Connect the website&apos;s Gmail account or import a GSC Dates CSV above.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={selectedWebsite.gscDailyMetrics}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: '1px solid #334155',
                          borderRadius: '8px',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="clicks"
                        name="Clicks"
                        stroke="#0f766e"
                        fill="#0f766e"
                        fillOpacity={0.18}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Top Search Queries */}
            {selectedWebsite.gscTopQueries.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Top Search Queries
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500">
                        <th className="py-3 px-6">Query</th>
                        <th className="py-3 px-4 text-right">Clicks</th>
                        <th className="py-3 px-4 text-right">Impressions</th>
                        <th className="py-3 px-4 text-right">CTR</th>
                        <th className="py-3 px-6 text-right">Position</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {selectedWebsite.gscTopQueries.map((q, idx) => (
                        <tr key={`${q.query}_${idx}`}>
                          <td className="py-2.5 px-6 font-medium text-slate-900 dark:text-slate-100">
                            {q.query}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {q.clicks.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {q.impressions.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {q.ctr}%
                          </td>
                          <td className="py-2.5 px-6 text-right font-mono tabular-nums">
                            {q.position}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Sub-tab 3: Admin-Only Credential Vault */}
        {detailTab === 'vault' && canVault && (
          <div className="space-y-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Website Login & Credential Vault
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Restricted strictly to Super Admin &amp; Admin roles via server-side access controls. Editors and Website Editors cannot read this vault.
                </p>
              </div>

              <form onSubmit={handleAddCredential} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Label (e.g. WP Admin)"
                  value={credForm.label}
                  onChange={(e) => setCredForm((f) => ({ ...f, label: e.target.value }))}
                  className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="url"
                  placeholder="Login URL (https://...)"
                  value={credForm.loginUrl}
                  onChange={(e) => setCredForm((f) => ({ ...f, loginUrl: e.target.value }))}
                  className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="text"
                  required
                  placeholder="Username / Email"
                  value={credForm.username}
                  onChange={(e) => setCredForm((f) => ({ ...f, username: e.target.value }))}
                  className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <input
                  type="password"
                  required
                  placeholder="Password / API Key"
                  value={credForm.secretValue}
                  onChange={(e) => setCredForm((f) => ({ ...f, secretValue: e.target.value }))}
                  className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={addingCred}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60 whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {addingCred ? 'Saving...' : 'Save Login'}
                </button>
              </form>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {loadingVault ? (
                <div className="p-8 text-center text-xs text-slate-500">Loading credentials...</div>
              ) : credentials.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No logins saved for {selectedWebsite.name} yet. Add WordPress, Hosting, Cloudflare, or QashAds credentials above.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500">
                        <th className="py-3 px-6">Service / Label</th>
                        <th className="py-3 px-4">Username / Email</th>
                        <th className="py-3 px-4">Password / Secret</th>
                        <th className="py-3 px-6 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {credentials.map((cred) => {
                        const isRevealed = Boolean(revealedIds[cred.id]);
                        return (
                          <tr key={cred.id}>
                            <td className="py-3 px-6">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                {cred.label}
                              </div>
                              {cred.loginUrl && /^https?:\/\//i.test(cred.loginUrl) && (
                                <a
                                  href={cred.loginUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1"
                                >
                                  Open portal
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </td>
                            <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300">
                              <div className="flex items-center gap-2">
                                <span>{cred.username}</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(`u_${cred.id}`, cred.username)}
                                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                  title="Copy username"
                                >
                                  {copiedId === `u_${cred.id}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300">
                              <div className="flex items-center gap-2">
                                <span>{isRevealed ? cred.secretValue : '••••••••••••'}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedIds((prev) => ({ ...prev, [cred.id]: !prev[cred.id] }))
                                  }
                                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                  title={isRevealed ? 'Hide' : 'Reveal'}
                                >
                                  {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(`s_${cred.id}`, cred.secretValue)}
                                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                  title="Copy secret"
                                >
                                  {copiedId === `s_${cred.id}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            </td>
                            <td className="py-3 px-6 text-right">
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteWebsiteCredential(selectedWebsite.id, cred.id);
                                  setCredentials((prev) => prev.filter((c) => c.id !== cred.id));
                                }}
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                                title="Delete credential"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Sub-tab 4: Website Tasks & Time Logs */}
        {detailTab === 'activity' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Website Tasks ({siteTasks.length})
                </h3>
              </div>
              {siteTasks.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No tasks created for this website yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {siteTasks.map((t) => (
                    <div key={t.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {t.title}
                        </div>
                        <div className="text-xs text-slate-500">
                          {t.category} · {t.priority} · {t.assigneeName} · {t.status.replace('_', ' ')}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs text-slate-500 shrink-0">
                        {formatDuration(t.loggedMinutes)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Time Logs ({formatDuration(stats.minutes)} total)
                </h3>
              </div>
              {siteLogs.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No work hours logged on this website yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {siteLogs.map((l) => (
                    <div key={l.id} className="px-6 py-3.5 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {l.workSummary}
                        </div>
                        <div className="text-xs text-slate-500">
                          {l.userName} · {l.workCategory} · {l.workDate}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs font-semibold text-teal-700 dark:text-teal-400 shrink-0">
                        {formatDuration(l.durationMinutes)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  })();

  // ---------------------------------------------------------------------------
  // Render Detail OR List View + Shared Modals
  // ---------------------------------------------------------------------------
  return (
    <div className="space-y-6">
      {selectedWebsite ? (
        detailView
      ) : (
        <>
          {/* Toolbar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setViewTab('sites')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewTab === 'sites'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                All Websites ({websites.length})
              </button>
              <button
                type="button"
                onClick={() => setViewTab('groups')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewTab === 'groups'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Website Groups ({groups.length})
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {viewTab === 'sites' && (
                <>
                  <button
                    type="button"
                    onClick={() => setOnlyNeedsAttention((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      onlyNeedsAttention
                        ? 'bg-amber-600 text-white border-amber-600'
                        : attentionCount > 0
                          ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    No Work Today ({attentionCount})
                  </button>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search domain, user, Gmail..."
                      className="pl-8 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg w-48 focus:outline-none focus:border-teal-600"
                    />
                  </div>
                  <select
                    value={filterGroupId}
                    onChange={(e) => setFilterGroupId(e.target.value)}
                    className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="all">All Groups</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                    <option value="ungrouped">Ungrouped</option>
                  </select>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="all">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="building">Building</option>
                    <option value="paused">Paused</option>
                    <option value="sold">Sold</option>
                  </select>
                </>
              )}

              {canManage && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingGroup(null);
                    setGroupName('');
                    setGroupDesc('');
                    setGroupColor('#0f766e');
                    setGroupModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  New Group
                </button>
              )}
            </div>
          </div>

      {/* Websites Table */}
      {viewTab === 'sites' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {filteredWebsites.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Globe className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-700" />
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                {websites.length === 0 ? 'No websites added yet' : 'No websites match your filters'}
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Add your websites to connect individual Gmail Search Console accounts, store login credentials safely, assign tasks, and track combined earnings.
              </p>
              {canManage && websites.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSiteId(null);
                    setSiteForm(EMPTY_SITE_FORM);
                    setSiteModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  <Plus className="w-4 h-4" />
                  Add First Website
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-6">Website &amp; Domain</th>
                    <th className="py-3 px-4">Assigned / Group</th>
                    <th className="py-3 px-4">Today&apos;s Work</th>
                    <th className="py-3 px-4 text-right">Clicks (28d)</th>
                    {hasFinance && <th className="py-3 px-4 text-right">Earnings</th>}
                    <th className="py-3 px-4 text-right">Total Time</th>
                    <th className="py-3 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredWebsites.map((site) => {
                    const stats = siteStatsMap.get(site.id) || {
                      revenuePkr: 0,
                      expensePkr: 0,
                      minutes: 0,
                      openTasks: 0,
                    };
                    const att = attentionMap.get(site.id);
                    const grp = groupMap.get(site.groupId);
                    const assignedNames = (site.assignedUserIds || [])
                      .map((id) => memberNameMap.get(id))
                      .filter(Boolean) as string[];

                    return (
                      <tr
                        key={site.id}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                          att?.needsAttentionToday ? 'bg-amber-50/40 dark:bg-amber-950/15' : ''
                        }`}
                      >
                        <td className="py-3.5 px-6">
                          <button
                            type="button"
                            onClick={() => {
                              setDetailTab('overview');
                              onSelectWebsite(site.id);
                            }}
                            className="text-left group"
                          >
                            <div className="font-semibold text-slate-900 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-400 flex items-center gap-1.5">
                              <span>{site.name}</span>
                              {att?.renewalDaysLeft !== null &&
                                att?.renewalDaysLeft !== undefined &&
                                att.renewalDaysLeft <= 30 && (
                                  <span className="text-[11px] font-medium text-red-600 dark:text-red-400">
                                    · Renew {att.renewalDaysLeft < 0 ? 'overdue' : `in ${att.renewalDaysLeft}d`}
                                  </span>
                                )}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {site.domain} · {site.siteGmail || site.gscEmail || 'No Gmail'}
                            </div>
                          </button>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {assignedNames.length > 0 ? assignedNames.join(', ') : 'Unassigned'}
                          </div>
                          <div className="text-slate-400">
                            {grp ? grp.name : 'Ungrouped'} · {site.monetizationNetwork}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          {att && att.todayMinutes > 0 ? (
                            <div className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                              {formatDuration(att.todayMinutes)} today
                            </div>
                          ) : att?.needsAttentionToday ? (
                            <div className="text-amber-700 dark:text-amber-400 font-medium inline-flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                No work today
                                {att.daysSinceLastWork !== null ? ` · ${att.daysSinceLastWork}d idle` : ''}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-400 capitalize">{site.status}</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {formatCompactNumber(site.gscClicks28d)}
                          </div>
                          <div className="text-slate-400">
                            {formatCompactNumber(site.gscImpressions28d)} imp
                          </div>
                        </td>
                        {hasFinance && (
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {formatPkr(stats.revenuePkr, khataSettings.currency)}
                          </td>
                        )}
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                          {formatDuration(stats.minutes)}
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startTimer({ websiteId: site.id, websiteName: site.name })}
                              title="Start live timer"
                              className="p-1.5 text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 rounded-md"
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                            {site.adTrackingUrl && /^https?:\/\//i.test(site.adTrackingUrl) && (
                              <a
                                href={site.adTrackingUrl}
                                target="_blank"
                                rel="noreferrer"
                                title="Open Ad Tracking URL"
                                className="p-1.5 text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 rounded-md"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setDetailTab('overview');
                                onSelectWebsite(site.id);
                              }}
                              className="px-2.5 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 rounded-md whitespace-nowrap"
                            >
                              Open
                            </button>
                            {canManage && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteWebsite(site.id);
                                  await refreshData();
                                }}
                                title="Delete website"
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Website Groups View */}
      {viewTab === 'groups' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {groupRollups.length === 0 ? (
            <div className="md:col-span-2 xl:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
              <Layers className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-700" />
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                No website groups created yet
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Group related websites (for example, QashAds Niche Sites or AdSense Blogs) to see their combined earnings, combined Search Console traffic, and total hours invested.
              </p>
            </div>
          ) : (
            groupRollups.map((rollup) => {
              const groupDoc = groups.find((g) => g.id === rollup.groupId);
              return (
                <div
                  key={rollup.groupId}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                        {rollup.groupName}
                      </h3>
                      {canManage && groupDoc && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingGroup(groupDoc);
                              setGroupName(groupDoc.name);
                              setGroupDesc(groupDoc.description);
                              setGroupColor(groupDoc.accentColor);
                              setGroupModalOpen(true);
                            }}
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteWebsiteGroup(groupDoc.id);
                              await refreshData();
                            }}
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {groupDoc?.description || `${rollup.websiteCount} websites`}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div>
                      <div className="text-slate-500">Websites</div>
                      <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
                        {rollup.websiteCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">GSC Clicks (28d)</div>
                      <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
                        {formatCompactNumber(rollup.combinedClicks28d)}
                      </div>
                    </div>
                    {hasFinance && (
                      <div>
                        <div className="text-slate-500">Combined Earnings</div>
                        <div className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                          {formatPkr(rollup.combinedRevenuePkr, khataSettings.currency)}
                        </div>
                      </div>
                    )}
                    <div>
                      <div className="text-slate-500">Combined Time</div>
                      <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
                        {formatDuration(rollup.combinedMinutes)}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setFilterGroupId(rollup.groupId);
                      setViewTab('sites');
                    }}
                    className="w-full py-2 text-xs font-medium text-teal-700 dark:text-teal-400 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                  >
                    Filter Websites in Group
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
        </>
      )}

      {/* Quick Log Today's Work Modal */}
      {quickLogOpen && selectedWebsite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Log Today&apos;s Work — {selectedWebsite.name}
              </h3>
              <button type="button" onClick={() => setQuickLogOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleQuickLogWork} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Hours</label>
                  <input
                    type="number"
                    min="0"
                    max="24"
                    value={quickLogForm.hours}
                    onChange={(e) => setQuickLogForm((f) => ({ ...f, hours: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Minutes</label>
                  <input
                    type="number"
                    min="0"
                    max="59"
                    value={quickLogForm.minutes}
                    onChange={(e) => setQuickLogForm((f) => ({ ...f, minutes: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Work Category</label>
                <select
                  value={quickLogForm.workCategory}
                  onChange={(e) => setQuickLogForm((f) => ({ ...f, workCategory: e.target.value }))}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  {QUICK_WORK_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">What work was done today? *</label>
                <textarea
                  rows={3}
                  required
                  value={quickLogForm.workSummary}
                  onChange={(e) => setQuickLogForm((f) => ({ ...f, workSummary: e.target.value }))}
                  placeholder="e.g. Published 2 articles, checked QashAds RPM, updated internal links..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setQuickLogOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={quickLogSaving}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
                >
                  {quickLogSaving ? 'Saving...' : 'Save Today Log'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Website Modal */}
      {siteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {editingSiteId ? 'Edit Website Details & Logins' : 'Add Website'}
              </h3>
              <button
                type="button"
                onClick={() => setSiteModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSite} className="p-6 space-y-5">
              {siteError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                  {siteError}
                </div>
              )}

              {/* Section 1: Core Info & Ad Tracking */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Website Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={siteForm.name}
                    onChange={(e) => setSiteForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="e.g. TechReviews PK"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Domain *
                  </label>
                  <input
                    type="text"
                    required
                    value={siteForm.domain}
                    onChange={(e) => {
                      const domainVal = e.target.value;
                      setSiteForm((f) => ({
                        ...f,
                        domain: domainVal,
                        wpAdminUrl:
                          !f.wpAdminUrl && domainVal.includes('.')
                            ? `https://${domainVal.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}/wp-admin`
                            : f.wpAdminUrl,
                      }));
                    }}
                    placeholder="e.g. techreviewspk.com"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Ad Tracking URL (QashAds / AdSense / Analytics Dashboard Link)
                  </label>
                  <input
                    type="url"
                    value={siteForm.adTrackingUrl}
                    onChange={(e) => setSiteForm((f) => ({ ...f, adTrackingUrl: e.target.value }))}
                    placeholder="https://dashboard.qashads.com/site/..."
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Public PPI Stats URL (Optional — e.g. Download / PPI Stats Page Link)
                  </label>
                  <input
                    type="url"
                    value={siteForm.ppiStatsUrl}
                    onChange={(e) => setSiteForm((f) => ({ ...f, ppiStatsUrl: e.target.value }))}
                    placeholder="https://stats.example.com/public/..."
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Download / PPI Script (Stored as Plain Text for Easy Copy &amp; Download)
                  </label>
                  <textarea
                    rows={4}
                    value={siteForm.ppiScript}
                    onChange={(e) => setSiteForm((f) => ({ ...f, ppiScript: e.target.value }))}
                    placeholder={'<script src="https://..."></script>'}
                    spellCheck={false}
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Saved safely without executing inside SiteLedger. Manage scripts, combine with live ERP tracking, and view OS/country/daily analytics in the PPI &amp; Script Analytics tab.
                  </p>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Website Group
                  </label>
                  <select
                    value={siteForm.groupId}
                    onChange={(e) => setSiteForm((f) => ({ ...f, groupId: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="">Ungrouped</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Monetization Network
                  </label>
                  <input
                    type="text"
                    value={siteForm.monetizationNetwork}
                    onChange={(e) => setSiteForm((f) => ({ ...f, monetizationNetwork: e.target.value }))}
                    placeholder="QashAds, AdSense, Ezoic..."
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Status
                  </label>
                  <select
                    value={siteForm.status}
                    onChange={(e) => setSiteForm((f) => ({ ...f, status: e.target.value as WebsiteStatus }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="active">Active</option>
                    <option value="building">Building</option>
                    <option value="paused">Paused</option>
                    <option value="sold">Sold</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Monthly Target ({khataSettings.currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={siteForm.monthlyTargetPkr}
                    onChange={(e) => setSiteForm((f) => ({ ...f, monthlyTargetPkr: Number(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              {/* Section 2: WordPress Login Details (Admin-only protected) */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  WordPress Login Details (Stored privately for Admins)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-500">WP Admin URL</label>
                    <input
                      type="url"
                      value={siteForm.wpAdminUrl}
                      onChange={(e) => setSiteForm((f) => ({ ...f, wpAdminUrl: e.target.value }))}
                      placeholder="https://domain.com/wp-admin"
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-500">WP Username</label>
                    <input
                      type="text"
                      value={siteForm.wpUsername}
                      onChange={(e) => setSiteForm((f) => ({ ...f, wpUsername: e.target.value }))}
                      placeholder="admin"
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-500">WP Password</label>
                    <input
                      type="password"
                      value={siteForm.wpPassword}
                      onChange={(e) => setSiteForm((f) => ({ ...f, wpPassword: e.target.value }))}
                      placeholder="••••••••"
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Website Gmail & Password (Admin-only protected) */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  Website Gmail &amp; Search Console Account
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-500">Website / GSC Gmail</label>
                    <input
                      type="email"
                      value={siteForm.siteGmail}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSiteForm((f) => ({
                          ...f,
                          siteGmail: val,
                          gscEmail: val,
                        }));
                      }}
                      placeholder="site-owner@gmail.com"
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-500">Gmail Password (Admin Only)</label>
                    <input
                      type="password"
                      value={siteForm.siteGmailPassword}
                      onChange={(e) => setSiteForm((f) => ({ ...f, siteGmailPassword: e.target.value }))}
                      placeholder="••••••••"
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Section 4: Assign Team Member(s) */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  Assigned User(s) ({siteForm.assignedUserIds.length} selected)
                </div>
                <p className="text-[11px] text-slate-500">
                  Assigning a Website Editor here automatically grants them access to this site and its tasks.
                </p>
                {members.length === 0 ? (
                  <div className="text-xs text-slate-400">No team members available yet.</div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto p-2 border border-slate-200 dark:border-slate-700 rounded-lg">
                    {members
                      .filter((m) => m.status === 'active')
                      .map((m) => {
                        const checked = siteForm.assignedUserIds.includes(m.uid);
                        return (
                          <label
                            key={m.uid}
                            className="flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer text-xs"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSiteForm((f) => ({
                                  ...f,
                                  assignedUserIds: checked
                                    ? f.assignedUserIds.filter((id) => id !== m.uid)
                                    : [...f.assignedUserIds, m.uid],
                                }))
                              }
                              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                            />
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                              {m.displayName}
                            </span>
                            <span className="text-[11px] text-slate-400 capitalize">
                              ({m.role.replace('_', ' ')})
                            </span>
                          </label>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Section 5: Hosting, Registrar & Notes */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-500">Hosting Provider</label>
                  <input
                    type="text"
                    value={siteForm.hostingProvider}
                    onChange={(e) => setSiteForm((f) => ({ ...f, hostingProvider: e.target.value }))}
                    placeholder="Hostinger, Cloudways..."
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-500">Domain Registrar</label>
                  <input
                    type="text"
                    value={siteForm.domainRegistrar}
                    onChange={(e) => setSiteForm((f) => ({ ...f, domainRegistrar: e.target.value }))}
                    placeholder="Namecheap, GoDaddy..."
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-500">Renewal Date</label>
                  <input
                    type="date"
                    value={siteForm.renewalDate}
                    onChange={(e) => setSiteForm((f) => ({ ...f, renewalDate: e.target.value }))}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={siteForm.notes}
                  onChange={(e) => setSiteForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Content strategy, ad placement notes, renewal reminders..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSiteModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSite}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
                >
                  {savingSite ? 'Saving...' : editingSiteId ? 'Update Website' : 'Save Website'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Group Modal */}
      {groupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {editingGroup ? 'Edit Website Group' : 'Create Website Group'}
              </h3>
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveGroup} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Group Name *
                </label>
                <input
                  type="text"
                  required
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="e.g. QashAds Niche Network"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  placeholder="Websites grouped for combined earnings and traffic tracking"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setGroupModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingGroup}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
                >
                  {savingGroup ? 'Saving...' : editingGroup ? 'Update Group' : 'Create Group'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
