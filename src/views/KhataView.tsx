import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Settings,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useErpData } from '../context/ErpDataContext';
import {
  createExpenseEntry,
  createIncomeEntry,
  createSubPartner,
  createWithdrawalEntry,
  deleteExpenseEntry,
  deleteIncomeEntry,
  deleteSubPartner,
  deleteWithdrawalEntry,
  importKhataSheetBaseline,
  saveKhataSettings,
  updateSubPartner,
} from '../lib/erpService';
import {
  buildKhataCsvExport,
  computeKhataSummary,
  formatPkr,
} from '../lib/khataEngine';
import type { PaidByOption, PartnerKey, SubPartner } from '../types/erp';

interface KhataViewProps {
  openIncomeModalSignal: number;
}

const EXPENSE_CATEGORIES = [
  'Domain Renewal',
  'Hosting / Server',
  'SEO Tools',
  'Content / Writers',
  'Ad Spend',
  'Software / SaaS',
  'Other',
];

export function KhataView({ openIncomeModalSignal }: KhataViewProps) {
  const { websites, incomes, expenses, withdrawals, subPartners, khataSettings, refreshData } =
    useErpData();

  const [activeTab, setActiveTab] = useState<
    'summary' | 'partners' | 'income' | 'expenses' | 'withdrawals'
  >('summary');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [incomeModalOpen, setIncomeModalOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [withdrawalModalOpen, setWithdrawalModalOpen] = useState(false);
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [editingPartner, setEditingPartner] = useState<SubPartner | null>(null);
  const [busy, setBusy] = useState(false);
  const [partnerError, setPartnerError] = useState<string | null>(null);

  // Settings form
  const [settingsForm, setSettingsForm] = useState({
    title: khataSettings.title,
    currency: khataSettings.currency,
    partnerAName: khataSettings.partnerAName,
    partnerASharePct: khataSettings.partnerASharePct,
    partnerBName: khataSettings.partnerBName,
    partnerBSharePct: khataSettings.partnerBSharePct,
    defaultExchangeRate: khataSettings.defaultExchangeRate,
  });

  useEffect(() => {
    setSettingsForm({
      title: khataSettings.title,
      currency: khataSettings.currency,
      partnerAName: khataSettings.partnerAName,
      partnerASharePct: khataSettings.partnerASharePct,
      partnerBName: khataSettings.partnerBName,
      partnerBSharePct: khataSettings.partnerBSharePct,
      defaultExchangeRate: khataSettings.defaultExchangeRate,
    });
  }, [khataSettings]);

  useEffect(() => {
    if (openIncomeModalSignal > 0) {
      setIncomeModalOpen(true);
    }
  }, [openIncomeModalSignal]);

  // Income form (USD -> PKR auto-calculator)
  const [incForm, setIncForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    websiteId: '',
    source: 'QashAds',
    amountUsd: '',
    exchangeRate: String(khataSettings.defaultExchangeRate || 278),
    deductionPkr: '0',
    directPkr: '',
    notes: '',
  });

  const computedNetPkr = useMemo(() => {
    const usd = Number(incForm.amountUsd) || 0;
    const rate = Number(incForm.exchangeRate) || 0;
    const ded = Number(incForm.deductionPkr) || 0;
    if (usd > 0 && rate > 0) {
      return Math.max(0, Math.round(usd * rate - ded));
    }
    return Math.max(0, Math.round(Number(incForm.directPkr) || 0));
  }, [incForm]);

  // Expense form
  const [expForm, setExpForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    websiteId: '',
    category: 'Domain Renewal',
    description: '',
    amountPkr: '',
    paidBy: 'partner_b' as PaidByOption,
    notes: '',
  });

  // Withdrawal form
  const [wdrForm, setWdrForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    partner: 'partner_a' as PartnerKey,
    amountPkr: '',
    method: 'Bank Transfer',
    notes: '',
  });

  // Sub-Partner (Site Manager) form
  const [spForm, setSpForm] = useState({
    name: '',
    email: '',
    sharePct: '20',
    scope: 'specific_websites' as 'specific_websites' | 'all_websites',
    websiteIds: [] as string[],
    basis: 'net_profit' as 'net_profit' | 'gross_revenue',
    status: 'active' as 'active' | 'paused',
    notes: '',
  });

  const summary = useMemo(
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

  const cur = khataSettings.currency || 'PKR';

  const getPartnerLabel = (key: string) => {
    if (key === 'shared_pool') return 'Shared Pool';
    if (key === 'partner_a') return khataSettings.partnerAName;
    if (key === 'partner_b') return khataSettings.partnerBName;
    const found = subPartners.find((sp) => sp.id === key);
    return found ? `${found.name} (Site Partner)` : 'Partner';
  };

  const openAddSubPartner = () => {
    setEditingPartner(null);
    setPartnerError(null);
    setSpForm({
      name: '',
      email: '',
      sharePct: '20',
      scope: 'specific_websites',
      websiteIds: [],
      basis: 'net_profit',
      status: 'active',
      notes: '',
    });
    setPartnerModalOpen(true);
  };

  const openEditSubPartner = (sp: SubPartner) => {
    setEditingPartner(sp);
    setPartnerError(null);
    setSpForm({
      name: sp.name,
      email: sp.email,
      sharePct: String(sp.sharePct),
      scope: sp.scope,
      websiteIds: [...(sp.websiteIds || [])],
      basis: sp.basis,
      status: sp.status,
      notes: sp.notes || '',
    });
    setPartnerModalOpen(true);
  };

  const handleSaveSubPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    setPartnerError(null);
    const pct = Number(spForm.sharePct);
    if (!spForm.name.trim()) {
      setPartnerError('Partner name is required.');
      return;
    }
    if (!Number.isFinite(pct) || pct <= 0 || pct >= 100) {
      setPartnerError('Share percentage must be between 1% and 99%.');
      return;
    }
    if (spForm.scope === 'specific_websites' && spForm.websiteIds.length === 0) {
      setPartnerError('Select at least one website or choose "All Websites".');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name: spForm.name.trim(),
        email: spForm.email.trim(),
        sharePct: pct,
        scope: spForm.scope,
        websiteIds: spForm.scope === 'specific_websites' ? spForm.websiteIds : [],
        basis: spForm.basis,
        status: spForm.status,
        notes: spForm.notes.trim(),
      };
      if (editingPartner) {
        await updateSubPartner(editingPartner.id, payload);
      } else {
        await createSubPartner(payload);
      }
      await refreshData();
      setPartnerModalOpen(false);
    } catch (err) {
      setPartnerError(err instanceof Error ? err.message : 'Failed to save partner.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildKhataCsvExport(khataSettings, summary);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `partnership_khata_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (computedNetPkr <= 0) return;
    setBusy(true);
    try {
      const site = websites.find((w) => w.id === incForm.websiteId);
      await createIncomeEntry({
        date: incForm.date,
        websiteId: site?.id || '',
        websiteName: site?.name || 'General / QashAds Pool',
        source: incForm.source,
        amountUsd: Number(incForm.amountUsd) || 0,
        exchangeRate: Number(incForm.exchangeRate) || khataSettings.defaultExchangeRate || 278,
        deductionPkr: Number(incForm.deductionPkr) || 0,
        netAmountPkr: computedNetPkr,
        notes: incForm.notes,
      });
      await refreshData();
      setIncomeModalOpen(false);
      setIncForm((f) => ({ ...f, amountUsd: '', directPkr: '', deductionPkr: '0', notes: '' }));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round(Number(expForm.amountPkr) || 0);
    if (!expForm.description.trim() || amt <= 0) return;
    setBusy(true);
    try {
      const site = websites.find((w) => w.id === expForm.websiteId);
      await createExpenseEntry({
        date: expForm.date,
        websiteId: site?.id || '',
        websiteName: site?.name || 'Shared Operations',
        category: expForm.category,
        description: expForm.description,
        amountPkr: amt,
        paidBy: expForm.paidBy,
        notes: expForm.notes,
      });
      await refreshData();
      setExpenseModalOpen(false);
      setExpForm((f) => ({ ...f, description: '', amountPkr: '', notes: '' }));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round(Number(wdrForm.amountPkr) || 0);
    if (amt <= 0) return;
    setBusy(true);
    try {
      await createWithdrawalEntry({
        date: wdrForm.date,
        partner: wdrForm.partner,
        amountPkr: amt,
        method: wdrForm.method,
        notes: wdrForm.notes,
      });
      await refreshData();
      setWithdrawalModalOpen(false);
      setWdrForm((f) => ({ ...f, amountPkr: '', notes: '' }));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const shareA = Math.min(100, Math.max(0, Math.round(settingsForm.partnerASharePct)));
      await saveKhataSettings({
        ...settingsForm,
        partnerASharePct: shareA,
        partnerBSharePct: 100 - shareA,
      });
      await refreshData();
      setSettingsOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const isLedgerEmpty = incomes.length === 0 && expenses.length === 0 && withdrawals.length === 0;

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            {khataSettings.title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Automated Partner Equity & Profit Distribution Tracker · Currency: {cur} · Default Rate: 1 USD = {khataSettings.defaultExchangeRate} {cur}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setIncomeModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
          >
            <ArrowDownLeft className="w-3.5 h-3.5" />
            Record Income
          </button>
          <button
            type="button"
            onClick={() => setExpenseModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Log Expense
          </button>
          <button
            type="button"
            onClick={() => setWithdrawalModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            Partner Withdrawal
          </button>
          <button
            type="button"
            onClick={openAddSubPartner}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-900/50 rounded-lg whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add Site Partner
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Khata settings"
            className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Optional one-click starter banner when ledger is completely empty */}
      {isLedgerEmpty && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <FileSpreadsheet className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Import baseline entry from your QashAds Khata sheet
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Initialize Aoun & Sajjad (50/50) with the initial PKR 1,979 out-of-pocket expense paid by Sajjad, or record your own entries directly.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await importKhataSheetBaseline();
                await refreshData();
              } finally {
                setBusy(false);
              }
            }}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {busy ? 'Loading...' : 'Load Sheet Baseline (PKR 1,979)'}
          </button>
        </div>
      )}

      {/* Overall Partnership Summary 6-KPI Grid (Matches Sheet Layout) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Total QashAds & Website Revenue ({cur})</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {formatPkr(summary.totalRevenuePkr, cur)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Total Shared Expenses ({cur})</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {formatPkr(summary.totalExpensesPkr, cur)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Net Profit ({cur})</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              summary.netProfitPkr >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatPkr(summary.netProfitPkr, cur)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">
            {khataSettings.partnerAName} & {khataSettings.partnerBName} ({khataSettings.partnerASharePct}% / {khataSettings.partnerBSharePct}% Core Split)
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {formatPkr(summary.equalSharePerPartnerPkr, cur)}
            <span className="text-xs font-normal text-slate-500 ml-1.5">each</span>
          </div>
          {summary.subPartnerRows.length > 0 && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
              Site Partners: {formatPkr(summary.totalSubPartnerSharePkr, cur)} · Core Pool:{' '}
              {formatPkr(summary.corePoolNetProfitPkr, cur)}
            </div>
          )}
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Total Distributed to Partners ({cur})</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {formatPkr(summary.totalDistributedPkr, cur)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Remaining Cash in Shared Pool ({cur})</div>
          <div className="text-xl font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-1">
            {formatPkr(summary.remainingCashInPoolPkr, cur)}
          </div>
        </div>
      </section>

      {/* Ledger Sub-Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit overflow-x-auto max-w-full">
        {(
          [
            { id: 'summary', label: 'Khata & Monthly Summary' },
            { id: 'partners', label: `Site Partners (${subPartners.length})` },
            { id: 'income', label: `Income Ledger (${incomes.length})` },
            { id: 'expenses', label: `Expenses (${expenses.length})` },
            { id: 'withdrawals', label: `Withdrawals (${withdrawals.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Partner Balance Sheet & Monthly Breakdown */}
      {activeTab === 'summary' && (
        <div className="space-y-6">
          {/* Partner Khata & Balance Summary Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Partner Khata & Balance Summary
                </h3>
                {summary.subPartnerRows.length > 0 && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Site partners receive their fixed % first; the remaining profit splits{' '}
                    {khataSettings.partnerASharePct}% / {khataSettings.partnerBSharePct}% between{' '}
                    {khataSettings.partnerAName} & {khataSettings.partnerBName} (deducted proportionally from both founders).
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={openAddSubPartner}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap self-start sm:self-auto"
              >
                + Add Site Partner
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Partner & Scope</th>
                    <th className="py-3 px-4 text-right">Profit Share ({cur})</th>
                    <th className="py-3 px-4 text-right">Paid Out-of-Pocket</th>
                    <th className="py-3 px-4 text-right">Total Entitlement</th>
                    <th className="py-3 px-4 text-right">Total Withdrawn</th>
                    <th className="py-3 px-4 text-right">Net Balance</th>
                    <th className="py-3 px-6">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {[summary.partnerA, summary.partnerB, ...summary.subPartnerRows].map((p) => (
                    <tr key={p.partnerKey} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <td className="py-3.5 px-6">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {p.name}{' '}
                          <span className="text-xs font-mono font-normal text-slate-500">
                            ({p.sharePct}%)
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {p.roleLabel} · {p.scopeLabel}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        {Math.round(p.profitSharePkr).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        {Math.round(p.outOfPocketPkr).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium">
                        {Math.round(p.totalEntitlementPkr).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        {Math.round(p.totalWithdrawnPkr).toLocaleString()}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono tabular-nums font-bold ${
                          p.netBalancePkr > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : p.netBalancePkr < 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {Math.round(p.netBalancePkr).toLocaleString()}
                      </td>
                      <td
                        className={`py-3.5 px-6 text-xs font-medium ${
                          p.netBalancePkr > 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : p.netBalancePkr < 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-500'
                        }`}
                      >
                        {p.status}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-slate-800/60 font-semibold">
                    <td className="py-3.5 px-6 text-slate-900 dark:text-white">Total</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      {Math.round(summary.totalRow.profitSharePkr).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      {Math.round(summary.totalRow.outOfPocketPkr).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      {Math.round(summary.totalRow.totalEntitlementPkr).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      {Math.round(summary.totalRow.totalWithdrawnPkr).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      {Math.round(summary.totalRow.netBalancePkr).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-6 text-xs text-slate-600 dark:text-slate-300">
                      {summary.totalRow.status}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Per-Website Profit Distribution (shown when website-level earnings or site partners exist) */}
          {summary.websiteSplits.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Per-Website Profit Distribution
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Shows exact Site Partner deduction per property and the resulting {khataSettings.partnerASharePct}/{khataSettings.partnerBSharePct} Core Split for {khataSettings.partnerAName} & {khataSettings.partnerBName}.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500">
                      <th className="py-3 px-6">Website</th>
                      <th className="py-3 px-4 text-right">Revenue</th>
                      <th className="py-3 px-4 text-right">Expenses</th>
                      <th className="py-3 px-4 text-right">Net Profit</th>
                      <th className="py-3 px-4 text-right">Site Partner Cut</th>
                      <th className="py-3 px-4 text-right">Core Pool</th>
                      <th className="py-3 px-4 text-right">{khataSettings.partnerAName}</th>
                      <th className="py-3 px-6 text-right">{khataSettings.partnerBName}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {summary.websiteSplits.map((ws) => (
                      <tr key={ws.websiteId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-6 font-medium text-slate-900 dark:text-white">
                          <div>{ws.websiteName}</div>
                          {ws.subPartnerBreakdown.length > 0 && (
                            <div className="text-[11px] font-normal text-teal-700 dark:text-teal-400">
                              {ws.subPartnerBreakdown
                                .map((b) => `${b.name} (${b.sharePct}%)`)
                                .join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {Math.round(ws.revenuePkr).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {Math.round(ws.expensesPkr).toLocaleString()}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums font-medium ${
                            ws.netProfitPkr >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {Math.round(ws.netProfitPkr).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                          {ws.subPartnerCutPkr > 0
                            ? Math.round(ws.subPartnerCutPkr).toLocaleString()
                            : '0'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                          {Math.round(ws.corePoolPkr).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {Math.round(ws.partnerASharePkr).toLocaleString()}
                        </td>
                        <td className="py-3 px-6 text-right font-mono tabular-nums">
                          {Math.round(ws.partnerBSharePkr).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Monthly Breakdown Summary Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Monthly Breakdown Summary
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Month</th>
                    <th className="py-3 px-4 text-right">Income ({cur})</th>
                    <th className="py-3 px-4 text-right">Expenses ({cur})</th>
                    <th className="py-3 px-4 text-right">Net Profit</th>
                    {subPartners.length > 0 && (
                      <th className="py-3 px-4 text-right">Site Partners</th>
                    )}
                    <th className="py-3 px-4 text-right">{khataSettings.partnerAName} Share</th>
                    <th className="py-3 px-4 text-right">{khataSettings.partnerAName} Taken</th>
                    <th className="py-3 px-4 text-right">{khataSettings.partnerBName} Taken</th>
                    <th className="py-3 px-6 text-right">Variance ({khataSettings.partnerAName} − {khataSettings.partnerBName})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {summary.monthlyRows.map((m) => (
                    <tr key={m.monthKey} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-6 font-medium text-slate-900 dark:text-slate-100">
                        {m.label}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {Math.round(m.incomePkr).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {Math.round(m.expensesPkr).toLocaleString()}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums font-medium ${
                          m.netProfitPkr > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : m.netProfitPkr < 0
                              ? 'text-red-600 dark:text-red-400'
                              : ''
                        }`}
                      >
                        {Math.round(m.netProfitPkr).toLocaleString()}
                      </td>
                      {subPartners.length > 0 && (
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                          {Math.round(m.subPartnerSharePkr).toLocaleString()}
                        </td>
                      )}
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {Math.round(m.partnerASharePkr).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {Math.round(m.partnerATakenPkr).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {Math.round(m.partnerBTakenPkr).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-6 text-right font-mono tabular-nums">
                        {Math.round(m.variancePkr).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-slate-800/60 font-semibold text-xs">
                    <td className="py-3 px-6">Total</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {Math.round(summary.monthlyTotals.incomePkr).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {Math.round(summary.monthlyTotals.expensesPkr).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {Math.round(summary.monthlyTotals.netProfitPkr).toLocaleString()}
                    </td>
                    {subPartners.length > 0 && (
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                        {Math.round(summary.monthlyTotals.subPartnerSharePkr).toLocaleString()}
                      </td>
                    )}
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {Math.round(summary.monthlyTotals.partnerASharePkr).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {Math.round(summary.monthlyTotals.partnerATakenPkr).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {Math.round(summary.monthlyTotals.partnerBTakenPkr).toLocaleString()}
                    </td>
                    <td className="py-3 px-6 text-right font-mono tabular-nums">
                      {Math.round(summary.monthlyTotals.variancePkr).toLocaleString()}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Visual Monthly Chart + Guidelines */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <div className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Monthly Profit & Partner Withdrawals
              </h3>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={summary.monthlyRows.slice(-8).map((r) => ({
                      month: r.label,
                      Income: Math.round(r.incomePkr),
                      Expenses: Math.round(r.expensesPkr),
                      [khataSettings.partnerAName]: Math.round(r.partnerATakenPkr),
                      [khataSettings.partnerBName]: Math.round(r.partnerBTakenPkr),
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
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
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="Income" fill="#0f766e" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Expenses" fill="#dc2626" radius={[4, 4, 0, 0]} />
                    <Bar dataKey={khataSettings.partnerAName} fill="#2563eb" radius={[4, 4, 0, 0]} />
                    <Bar dataKey={khataSettings.partnerBName} fill="#d97706" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Partnership Khata Guidelines
              </h3>
              <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed list-decimal list-inside">
                <li>
                  <strong className="text-slate-800 dark:text-slate-200">Monthly Payouts:</strong> Record QashAds or per-website earnings in Income Ledger. Tag the specific website so site-partner shares calculate automatically.
                </li>
                <li>
                  <strong className="text-slate-800 dark:text-slate-200">Shared Expenses:</strong> Log domains, hosting, and SEO tools in Expenses. Select who paid (Shared Pool, {khataSettings.partnerAName}, {khataSettings.partnerBName}, or any Site Partner) for automatic credit.
                </li>
                <li>
                  <strong className="text-slate-800 dark:text-slate-200">Site Partners (Sub-Partners):</strong> Add website managers at a fixed %. Their share is paid first, and the remaining profit splits {khataSettings.partnerASharePct}/{khataSettings.partnerBSharePct} between {khataSettings.partnerAName} & {khataSettings.partnerBName} equally.
                </li>
                <li>
                  <strong className="text-slate-800 dark:text-slate-200">Partner Withdrawals:</strong> Record every payout or extra advance for any founder or site partner. Overdrawn and receivable balances carry forward automatically.
                </li>
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Site Partners (Multi-Partner Management) */}
      {activeTab === 'partners' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Multi-Partner Profit Sharing ({khataSettings.partnerAName} & {khataSettings.partnerBName} Core {khataSettings.partnerASharePct}/{khataSettings.partnerBSharePct})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add partners who manage specific websites (or the full portfolio) for a fixed percentage. Their cut comes equally out of {khataSettings.partnerAName} and {khataSettings.partnerBName}&apos;s combined share, keeping the core founders&apos; ratio intact.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddSubPartner}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Add Site Partner
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {subPartners.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <Users className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-700" />
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  No site partners added yet
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Currently 100% of net profit splits {khataSettings.partnerASharePct}/{khataSettings.partnerBSharePct} between {khataSettings.partnerAName} & {khataSettings.partnerBName}. Add a partner whenever someone manages a website for a fixed percentage.
                </p>
                <button
                  type="button"
                  onClick={openAddSubPartner}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  Add First Site Partner
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500">
                      <th className="py-3 px-6">Partner</th>
                      <th className="py-3 px-4">Managed Scope</th>
                      <th className="py-3 px-4 text-right">Fixed %</th>
                      <th className="py-3 px-4">Basis</th>
                      <th className="py-3 px-4 text-right">Earned Share</th>
                      <th className="py-3 px-4 text-right">Net Balance</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-6 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {subPartners.map((sp) => {
                      const row = summary.subPartnerRows.find((r) => r.partnerKey === sp.id);
                      return (
                        <tr key={sp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-3.5 px-6">
                            <div className="text-sm font-semibold text-slate-900 dark:text-white">
                              {sp.name}
                            </div>
                            <div className="text-slate-500">
                              {sp.email || 'No email'}
                              {sp.notes ? ` · ${sp.notes}` : ''}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300 max-w-xs">
                            {row?.scopeLabel || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                            {sp.sharePct}%
                          </td>
                          <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                            {sp.basis === 'gross_revenue' ? 'Gross Revenue' : 'Net Profit'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                            {formatPkr(row?.profitSharePkr || 0, cur)}
                          </td>
                          <td
                            className={`py-3.5 px-4 text-right font-mono tabular-nums font-semibold ${
                              (row?.netBalancePkr || 0) > 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : (row?.netBalancePkr || 0) < 0
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {formatPkr(row?.netBalancePkr || 0, cur)}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`text-xs font-medium capitalize ${
                                sp.status === 'active'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {sp.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-6 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditSubPartner(sp)}
                                title="Edit partner"
                                className="p-1.5 text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 rounded-md"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteSubPartner(sp.id);
                                  await refreshData();
                                }}
                                title="Remove partner"
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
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
        </div>
      )}

      {/* Tab 2: Income Ledger */}
      {activeTab === 'income' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {incomes.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                No income entries recorded yet
              </div>
              <button
                type="button"
                onClick={() => setIncomeModalOpen(true)}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Record First Income Entry
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Date</th>
                    <th className="py-3 px-4">Website / Source</th>
                    <th className="py-3 px-4 text-right">USD</th>
                    <th className="py-3 px-4 text-right">Rate</th>
                    <th className="py-3 px-4 text-right">Deduction</th>
                    <th className="py-3 px-4 text-right">Net ({cur})</th>
                    <th className="py-3 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {incomes.map((inc) => (
                    <tr key={inc.id}>
                      <td className="py-3 px-6 font-mono tabular-nums">{inc.date}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {inc.websiteName}
                        </div>
                        <div className="text-slate-500">
                          {inc.source}
                          {inc.notes ? ` · ${inc.notes}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {inc.amountUsd > 0 ? `$${inc.amountUsd.toLocaleString()}` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {inc.amountUsd > 0 ? inc.exchangeRate : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {inc.deductionPkr > 0 ? inc.deductionPkr.toLocaleString() : '0'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        {inc.netAmountPkr.toLocaleString()}
                      </td>
                      <td className="py-3 px-6 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteIncomeEntry(inc.id);
                            await refreshData();
                          }}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Expenses Ledger */}
      {activeTab === 'expenses' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {expenses.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                No expenses recorded yet
              </div>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(true)}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Log First Expense
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Date</th>
                    <th className="py-3 px-4">Description & Website</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Paid By</th>
                    <th className="py-3 px-4 text-right">Amount ({cur})</th>
                    <th className="py-3 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {expenses.map((exp) => (
                    <tr key={exp.id}>
                      <td className="py-3 px-6 font-mono tabular-nums">{exp.date}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {exp.description}
                        </div>
                        <div className="text-slate-500">
                          {exp.websiteName}
                          {exp.notes ? ` · ${exp.notes}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{exp.category}</td>
                      <td className="py-3 px-4 font-medium text-slate-700 dark:text-slate-200">
                        {exp.paidBy === 'shared_pool'
                          ? 'Shared Pool'
                          : `${getPartnerLabel(exp.paidBy)} (Out-of-Pocket)`}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-red-600 dark:text-red-400">
                        {exp.amountPkr.toLocaleString()}
                      </td>
                      <td className="py-3 px-6 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteExpenseEntry(exp.id);
                            await refreshData();
                          }}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Partner Withdrawals */}
      {activeTab === 'withdrawals' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {withdrawals.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                No partner withdrawals recorded yet
              </div>
              <button
                type="button"
                onClick={() => setWithdrawalModalOpen(true)}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Record Partner Withdrawal
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Date</th>
                    <th className="py-3 px-4">Partner</th>
                    <th className="py-3 px-4">Method & Notes</th>
                    <th className="py-3 px-4 text-right">Amount ({cur})</th>
                    <th className="py-3 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {withdrawals.map((w) => (
                    <tr key={w.id}>
                      <td className="py-3 px-6 font-mono tabular-nums">{w.date}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                        {getPartnerLabel(w.partner)}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {w.method}
                        {w.notes ? ` · ${w.notes}` : ''}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        {w.amountPkr.toLocaleString()}
                      </td>
                      <td className="py-3 px-6 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteWithdrawalEntry(w.id);
                            await refreshData();
                          }}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal: Record Income */}
      {incomeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Record Website / QashAds Income
              </h3>
              <button type="button" onClick={() => setIncomeModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveIncome} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Payout Date *</label>
                  <input
                    type="date"
                    required
                    value={incForm.date}
                    onChange={(e) => setIncForm((f) => ({ ...f, date: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Website (Optional)</label>
                  <select
                    value={incForm.websiteId}
                    onChange={(e) => setIncForm((f) => ({ ...f, websiteId: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="">General / QashAds Pool</option>
                    {websites.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Network / Source *</label>
                  <input
                    type="text"
                    required
                    value={incForm.source}
                    onChange={(e) => setIncForm((f) => ({ ...f, source: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">USD Amount</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="e.g. 450"
                    value={incForm.amountUsd}
                    onChange={(e) => setIncForm((f) => ({ ...f, amountUsd: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Exchange Rate ({cur}/USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    value={incForm.exchangeRate}
                    onChange={(e) => setIncForm((f) => ({ ...f, exchangeRate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Bank / Fee Deduction ({cur})</label>
                  <input
                    type="number"
                    min="0"
                    value={incForm.deductionPkr}
                    onChange={(e) => setIncForm((f) => ({ ...f, deductionPkr: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              {!(Number(incForm.amountUsd) > 0) && (
                <div className="space-y-1">
                  <label className="text-xs font-medium">Or Enter Direct Net Amount ({cur})</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Direct amount in PKR"
                    value={incForm.directPkr}
                    onChange={(e) => setIncForm((f) => ({ ...f, directPkr: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              )}

              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between text-sm">
                <span className="text-slate-600 dark:text-slate-300">Auto-Calculated Net Received</span>
                <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                  {formatPkr(computedNetPkr, cur)}
                </span>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Notes</label>
                <input
                  type="text"
                  value={incForm.notes}
                  onChange={(e) => setIncForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Monthly payout reference..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIncomeModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || computedNetPkr <= 0}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                >
                  {busy ? 'Saving...' : 'Save Income'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Log Expense */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Log Shared or Out-of-Pocket Expense
              </h3>
              <button type="button" onClick={() => setExpenseModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveExpense} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Date *</label>
                  <input
                    type="date"
                    required
                    value={expForm.date}
                    onChange={(e) => setExpForm((f) => ({ ...f, date: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Category *</label>
                  <select
                    value={expForm.category}
                    onChange={(e) => setExpForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Website (Optional)</label>
                  <select
                    value={expForm.websiteId}
                    onChange={(e) => setExpForm((f) => ({ ...f, websiteId: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="">Shared Operations</option>
                    {websites.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Paid By *</label>
                  <select
                    value={expForm.paidBy}
                    onChange={(e) => setExpForm((f) => ({ ...f, paidBy: e.target.value as PaidByOption }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="shared_pool">Shared Pool</option>
                    <option value="partner_a">{khataSettings.partnerAName} (Out-of-Pocket)</option>
                    <option value="partner_b">{khataSettings.partnerBName} (Out-of-Pocket)</option>
                    {subPartners.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.name} (Site Partner — Out-of-Pocket)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Description *</label>
                <input
                  type="text"
                  required
                  value={expForm.description}
                  onChange={(e) => setExpForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="e.g. Cloudways server renewal or Semrush shared tool"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Amount ({cur}) *</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={expForm.amountPkr}
                  onChange={(e) => setExpForm((f) => ({ ...f, amountPkr: e.target.value }))}
                  placeholder="1979"
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                >
                  {busy ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Partner Withdrawal */}
      {withdrawalModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Record Partner Withdrawal / Advance
              </h3>
              <button type="button" onClick={() => setWithdrawalModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveWithdrawal} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Date *</label>
                  <input
                    type="date"
                    required
                    value={wdrForm.date}
                    onChange={(e) => setWdrForm((f) => ({ ...f, date: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Partner *</label>
                  <select
                    value={wdrForm.partner}
                    onChange={(e) => setWdrForm((f) => ({ ...f, partner: e.target.value as PartnerKey }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="partner_a">{khataSettings.partnerAName} (Core Founder)</option>
                    <option value="partner_b">{khataSettings.partnerBName} (Core Founder)</option>
                    {subPartners.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.name} (Site Partner · {sp.sharePct}%)
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Amount ({cur}) *</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={wdrForm.amountPkr}
                  onChange={(e) => setWdrForm((f) => ({ ...f, amountPkr: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Transfer Method</label>
                <input
                  type="text"
                  value={wdrForm.method}
                  onChange={(e) => setWdrForm((f) => ({ ...f, method: e.target.value }))}
                  placeholder="Bank Transfer, JazzCash, Cash..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Notes</label>
                <input
                  type="text"
                  value={wdrForm.notes}
                  onChange={(e) => setWdrForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Monthly draw or advance note"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setWithdrawalModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                >
                  {busy ? 'Saving...' : 'Save Withdrawal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Khata Settings */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Partnership Khata Settings
              </h3>
              <button type="button" onClick={() => setSettingsOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveSettings} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium">Khata Title</label>
                <input
                  type="text"
                  required
                  value={settingsForm.title}
                  onChange={(e) => setSettingsForm((f) => ({ ...f, title: e.target.value }))}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Partner A Name</label>
                  <input
                    type="text"
                    required
                    value={settingsForm.partnerAName}
                    onChange={(e) => setSettingsForm((f) => ({ ...f, partnerAName: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Partner A Share (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={settingsForm.partnerASharePct}
                    onChange={(e) => {
                      const val = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                      setSettingsForm((f) => ({
                        ...f,
                        partnerASharePct: val,
                        partnerBSharePct: 100 - val,
                      }));
                    }}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Partner B Name</label>
                  <input
                    type="text"
                    required
                    value={settingsForm.partnerBName}
                    onChange={(e) => setSettingsForm((f) => ({ ...f, partnerBName: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Partner B Share (%)</label>
                  <input
                    type="number"
                    disabled
                    value={100 - settingsForm.partnerASharePct}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Currency</label>
                  <input
                    type="text"
                    required
                    value={settingsForm.currency}
                    onChange={(e) => setSettingsForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Default USD Rate</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={settingsForm.defaultExchangeRate}
                    onChange={(e) => setSettingsForm((f) => ({ ...f, defaultExchangeRate: Number(e.target.value) || 278 }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  Save Settings
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal: Add / Edit Site Partner */}
      {partnerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl my-8">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {editingPartner ? 'Edit Site Partner' : 'Add Site-Managing Partner'}
              </h3>
              <button type="button" onClick={() => setPartnerModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveSubPartner} className="p-6 space-y-4">
              {partnerError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                  {partnerError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Partner Name *</label>
                  <input
                    type="text"
                    required
                    value={spForm.name}
                    onChange={(e) => setSpForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="e.g. Bilal Khan"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Email (Optional)</label>
                  <input
                    type="email"
                    value={spForm.email}
                    onChange={(e) => setSpForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="partner@gmail.com"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Fixed Share Percentage (%) *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    max="99"
                    step="0.5"
                    value={spForm.sharePct}
                    onChange={(e) => setSpForm((f) => ({ ...f, sharePct: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Calculation Basis</label>
                  <select
                    value={spForm.basis}
                    onChange={(e) =>
                      setSpForm((f) => ({
                        ...f,
                        basis: e.target.value as 'net_profit' | 'gross_revenue',
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="net_profit">Net Profit (Revenue − Expenses)</option>
                    <option value="gross_revenue">Gross Revenue</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Partnership Scope</label>
                  <select
                    value={spForm.scope}
                    onChange={(e) =>
                      setSpForm((f) => ({
                        ...f,
                        scope: e.target.value as 'specific_websites' | 'all_websites',
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="specific_websites">Specific Website(s)</option>
                    <option value="all_websites">All Websites (Portfolio-Wide)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Status</label>
                  <select
                    value={spForm.status}
                    onChange={(e) =>
                      setSpForm((f) => ({
                        ...f,
                        status: e.target.value as 'active' | 'paused',
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="active">Active</option>
                    <option value="paused">Paused (0% share)</option>
                  </select>
                </div>
              </div>

              {spForm.scope === 'specific_websites' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Managed Website(s) *</label>
                  {websites.length === 0 ? (
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      No websites created yet. Add a website first or select &quot;All Websites&quot;.
                    </div>
                  ) : (
                    <div className="max-h-36 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                      {websites.map((site) => {
                        const checked = spForm.websiteIds.includes(site.id);
                        return (
                          <label
                            key={site.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const next = e.target.checked
                                    ? [...spForm.websiteIds, site.id]
                                    : spForm.websiteIds.filter((id) => id !== site.id);
                                  setSpForm((f) => ({ ...f, websiteIds: next }));
                                }}
                                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                              />
                              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                {site.name}
                              </span>
                            </span>
                            <span className="text-slate-400 font-mono text-[11px] shrink-0">
                              {site.domain}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Live Example Split Formula Preview */}
              {(() => {
                const pct = Math.min(99, Math.max(0, Number(spForm.sharePct) || 0));
                const partnerAmt = Math.round(100_000 * (pct / 100));
                const rem = 100_000 - partnerAmt;
                const aAmt = Math.round(rem * (khataSettings.partnerASharePct / 100));
                const bAmt = rem - aAmt;
                return (
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      Live Split Example (on {formatPkr(100_000, cur)} profit)
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                      {spForm.name.trim() || 'Partner'} ({pct}%): {formatPkr(partnerAmt, cur)} → Remaining {formatPkr(rem, cur)} splits:{' '}
                      {khataSettings.partnerAName} ({formatPkr(aAmt, cur)}) · {khataSettings.partnerBName} ({formatPkr(bAmt, cur)})
                    </div>
                  </div>
                );
              })()}

              <div className="space-y-1">
                <label className="text-xs font-medium">Notes</label>
                <input
                  type="text"
                  value={spForm.notes}
                  onChange={(e) => setSpForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Agreement terms, content/SEO responsibility..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPartnerModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                >
                  {busy ? 'Saving...' : editingPartner ? 'Update Partner' : 'Add Site Partner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
