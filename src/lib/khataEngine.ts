import type {
  ExpenseEntry,
  IncomeEntry,
  KhataSettings,
  SubPartner,
  TimeLog,
  Website,
  WebsiteGroup,
  WithdrawalEntry,
} from '../types/erp';

export interface PartnerBalanceRow {
  partnerKey: string;
  name: string;
  roleLabel: string;
  isCorePartner: boolean;
  sharePct: number;
  scopeLabel: string;
  profitSharePkr: number;
  outOfPocketPkr: number;
  totalEntitlementPkr: number;
  totalWithdrawnPkr: number;
  netBalancePkr: number;
  status: 'To Receive (Baqi Lena Hai)' | 'Overdrawn (Extra Liya Hua)' | 'Balanced (Nett Zero)';
}

export interface WebsiteProfitSplitRow {
  websiteId: string;
  websiteName: string;
  revenuePkr: number;
  expensesPkr: number;
  netProfitPkr: number;
  subPartnerCutPkr: number;
  subPartnerBreakdown: { id: string; name: string; sharePct: number; amountPkr: number }[];
  corePoolPkr: number;
  partnerASharePkr: number;
  partnerBSharePkr: number;
}

export interface MonthlyBreakdownRow {
  monthKey: string;
  label: string;
  incomePkr: number;
  expensesPkr: number;
  netProfitPkr: number;
  subPartnerSharePkr: number;
  corePoolPkr: number;
  partnerASharePkr: number;
  partnerBSharePkr: number;
  partnerATakenPkr: number;
  partnerBTakenPkr: number;
  subPartnerTakenPkr: number;
  variancePkr: number;
}

export interface KhataSummary {
  totalRevenuePkr: number;
  totalExpensesPkr: number;
  sharedPoolExpensesPkr: number;
  netProfitPkr: number;
  totalSubPartnerSharePkr: number;
  corePoolNetProfitPkr: number;
  equalSharePerPartnerPkr: number;
  totalDistributedPkr: number;
  remainingCashInPoolPkr: number;
  partnerA: PartnerBalanceRow;
  partnerB: PartnerBalanceRow;
  subPartnerRows: PartnerBalanceRow[];
  websiteSplits: WebsiteProfitSplitRow[];
  totalRow: {
    profitSharePkr: number;
    outOfPocketPkr: number;
    totalEntitlementPkr: number;
    totalWithdrawnPkr: number;
    netBalancePkr: number;
    status: string;
  };
  monthlyRows: MonthlyBreakdownRow[];
  monthlyTotals: Omit<MonthlyBreakdownRow, 'monthKey' | 'label'>;
}

export interface WebsiteDailyActivity {
  date: string;
  label: string;
  minutes: number;
  hours: number;
}

export interface WebsiteAttentionStatus {
  todayMinutes: number;
  last7dMinutes: number;
  totalMinutes: number;
  lastWorkDate: string | null;
  daysSinceLastWork: number | null;
  needsAttentionToday: boolean;
  renewalDaysLeft: number | null;
  dailySeries14d: WebsiteDailyActivity[];
}

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const m = Number(monthStr);
  if (!yearStr || !m || m < 1 || m > 12) return monthKey;
  return `${MONTH_NAMES[m - 1]} ${yearStr}`;
}

export function formatPkr(amount: number, currency = 'PKR'): string {
  const rounded = Math.round(amount);
  const absFormatted = Math.abs(rounded).toLocaleString('en-US');
  if (rounded < 0) return `-${currency} ${absFormatted}`;
  return `${currency} ${absFormatted}`;
}

export function formatCompactNumber(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return Math.round(num).toLocaleString('en-US');
}

export function formatDuration(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs === 0) return `${rem}m`;
  if (rem === 0) return `${hrs}h`;
  return `${hrs}h ${rem}m`;
}

function getPartnerStatus(
  netBalance: number,
): 'To Receive (Baqi Lena Hai)' | 'Overdrawn (Extra Liya Hua)' | 'Balanced (Nett Zero)' {
  if (Math.round(netBalance) > 0) return 'To Receive (Baqi Lena Hai)';
  if (Math.round(netBalance) < 0) return 'Overdrawn (Extra Liya Hua)';
  return 'Balanced (Nett Zero)';
}

function calcSubPartnerShareForSet(
  sp: SubPartner,
  incomes: IncomeEntry[],
  expenses: ExpenseEntry[],
): number {
  if (sp.status !== 'active') return 0;
  if (sp.scope === 'all_websites') {
    const rev = incomes.reduce((s, i) => s + i.netAmountPkr, 0);
    const exp = expenses.reduce((s, e) => s + e.amountPkr, 0);
    const base = sp.basis === 'gross_revenue' ? rev : Math.max(0, rev - exp);
    return base * (sp.sharePct / 100);
  }
  const siteSet = new Set(sp.websiteIds || []);
  if (siteSet.size === 0) return 0;
  const rev = incomes
    .filter((i) => siteSet.has(i.websiteId))
    .reduce((s, i) => s + i.netAmountPkr, 0);
  const exp = expenses
    .filter((e) => siteSet.has(e.websiteId))
    .reduce((s, e) => s + e.amountPkr, 0);
  const base = sp.basis === 'gross_revenue' ? rev : Math.max(0, rev - exp);
  return base * (sp.sharePct / 100);
}

/**
 * Multi-partner accounting engine matching the Aoun & Sajjad — QashAds Partnership Khata sheet.
 *
 * Core rule:
 * - Site-managing Sub-Partners receive their configured % from their assigned website(s)
 *   (or global pool if set to All Websites).
 * - Their share is deducted from the Core Pool FIRST, and the remaining Core Pool is split
 *   50/50 (or configured ratio) between Aoun and Sajjad — meaning every sub-partner's cut comes
 *   proportionally out of both founders' shares equally.
 */
export function computeKhataSummary(
  settings: Pick<
    KhataSettings,
    'partnerAName' | 'partnerASharePct' | 'partnerBName' | 'partnerBSharePct'
  >,
  incomes: IncomeEntry[],
  expenses: ExpenseEntry[],
  withdrawals: WithdrawalEntry[],
  subPartners: SubPartner[] = [],
  websites: Website[] = [],
): KhataSummary {
  const totalRevenuePkr = incomes.reduce((sum, i) => sum + i.netAmountPkr, 0);
  const totalExpensesPkr = expenses.reduce((sum, e) => sum + e.amountPkr, 0);

  const sharedPoolExpensesPkr = expenses
    .filter((e) => e.paidBy === 'shared_pool')
    .reduce((sum, e) => sum + e.amountPkr, 0);
  const partnerAOutOfPocketPkr = expenses
    .filter((e) => e.paidBy === 'partner_a')
    .reduce((sum, e) => sum + e.amountPkr, 0);
  const partnerBOutOfPocketPkr = expenses
    .filter((e) => e.paidBy === 'partner_b')
    .reduce((sum, e) => sum + e.amountPkr, 0);

  const netProfitPkr = totalRevenuePkr - totalExpensesPkr;
  const siteNameMap = new Map(websites.map((w) => [w.id, w.name]));

  // 1. Sub-Partner rows
  const subPartnerRows: PartnerBalanceRow[] = subPartners.map((sp) => {
    const profitShare = calcSubPartnerShareForSet(sp, incomes, expenses);
    const outOfPocket = expenses
      .filter((e) => e.paidBy === sp.id)
      .reduce((sum, e) => sum + e.amountPkr, 0);
    const withdrawn = withdrawals
      .filter((w) => w.partner === sp.id)
      .reduce((sum, w) => sum + w.amountPkr, 0);
    const entitlement = profitShare + outOfPocket;
    const netBalance = entitlement - withdrawn;

    const managedNames = (sp.websiteIds || [])
      .map((id) => siteNameMap.get(id) || 'Site')
      .join(', ');
    const scopeLabel =
      sp.scope === 'all_websites'
        ? `All Websites (${sp.basis === 'gross_revenue' ? 'Gross' : 'Net'})`
        : managedNames
          ? `${managedNames} (${sp.basis === 'gross_revenue' ? 'Gross' : 'Net'})`
          : 'No website assigned';

    return {
      partnerKey: sp.id,
      name: sp.name,
      roleLabel: sp.status === 'active' ? 'Site Partner' : 'Site Partner (Paused)',
      isCorePartner: false,
      sharePct: sp.sharePct,
      scopeLabel,
      profitSharePkr: profitShare,
      outOfPocketPkr: outOfPocket,
      totalEntitlementPkr: entitlement,
      totalWithdrawnPkr: withdrawn,
      netBalancePkr: netBalance,
      status: getPartnerStatus(netBalance),
    };
  });

  const totalSubPartnerSharePkr = subPartnerRows.reduce((s, r) => s + r.profitSharePkr, 0);
  const corePoolNetProfitPkr = netProfitPkr - totalSubPartnerSharePkr;

  // 2. Core Founders (Aoun & Sajjad — 50/50 of remaining core pool)
  const partnerAProfitShare = corePoolNetProfitPkr * (settings.partnerASharePct / 100);
  const partnerBProfitShare = corePoolNetProfitPkr * (settings.partnerBSharePct / 100);

  const partnerAWithdrawn = withdrawals
    .filter((w) => w.partner === 'partner_a')
    .reduce((sum, w) => sum + w.amountPkr, 0);
  const partnerBWithdrawn = withdrawals
    .filter((w) => w.partner === 'partner_b')
    .reduce((sum, w) => sum + w.amountPkr, 0);
  const subPartnersWithdrawn = subPartnerRows.reduce((s, r) => s + r.totalWithdrawnPkr, 0);

  const totalDistributedPkr = partnerAWithdrawn + partnerBWithdrawn + subPartnersWithdrawn;
  const remainingCashInPoolPkr =
    totalRevenuePkr - sharedPoolExpensesPkr - totalDistributedPkr;

  const partnerAEntitlement = partnerAProfitShare + partnerAOutOfPocketPkr;
  const partnerBEntitlement = partnerBProfitShare + partnerBOutOfPocketPkr;

  const partnerANetBalance = partnerAEntitlement - partnerAWithdrawn;
  const partnerBNetBalance = partnerBEntitlement - partnerBWithdrawn;

  const partnerA: PartnerBalanceRow = {
    partnerKey: 'partner_a',
    name: settings.partnerAName,
    roleLabel: 'Core Founder',
    isCorePartner: true,
    sharePct: settings.partnerASharePct,
    scopeLabel:
      subPartnerRows.length > 0 ? 'Core Pool (after site partners)' : 'Full Partnership Pool',
    profitSharePkr: partnerAProfitShare,
    outOfPocketPkr: partnerAOutOfPocketPkr,
    totalEntitlementPkr: partnerAEntitlement,
    totalWithdrawnPkr: partnerAWithdrawn,
    netBalancePkr: partnerANetBalance,
    status: getPartnerStatus(partnerANetBalance),
  };

  const partnerB: PartnerBalanceRow = {
    partnerKey: 'partner_b',
    name: settings.partnerBName,
    roleLabel: 'Core Founder',
    isCorePartner: true,
    sharePct: settings.partnerBSharePct,
    scopeLabel:
      subPartnerRows.length > 0 ? 'Core Pool (after site partners)' : 'Full Partnership Pool',
    profitSharePkr: partnerBProfitShare,
    outOfPocketPkr: partnerBOutOfPocketPkr,
    totalEntitlementPkr: partnerBEntitlement,
    totalWithdrawnPkr: partnerBWithdrawn,
    netBalancePkr: partnerBNetBalance,
    status: getPartnerStatus(partnerBNetBalance),
  };

  const allPartnerRows = [partnerA, partnerB, ...subPartnerRows];
  const totalOutOfPocket = allPartnerRows.reduce((s, r) => s + r.outOfPocketPkr, 0);
  const totalProfitShares = allPartnerRows.reduce((s, r) => s + r.profitSharePkr, 0);
  const totalEntitlements = allPartnerRows.reduce((s, r) => s + r.totalEntitlementPkr, 0);
  const totalNetBalance = allPartnerRows.reduce((s, r) => s + r.netBalancePkr, 0);

  const totalRow = {
    profitSharePkr: totalProfitShares,
    outOfPocketPkr: totalOutOfPocket,
    totalEntitlementPkr: totalEntitlements,
    totalWithdrawnPkr: totalDistributedPkr,
    netBalancePkr: totalNetBalance,
    status:
      Math.round(totalNetBalance) === 0
        ? 'Balanced (Nett Zero)'
        : Math.round(totalNetBalance) > 0
          ? 'Cash Held in Pool'
          : 'Pool Overdrawn',
  };

  // 3. Per-Website Profit Split Breakdown
  const siteIdsInvolved = new Set<string>();
  websites.forEach((w) => siteIdsInvolved.add(w.id));
  incomes.forEach((i) => {
    if (i.websiteId) siteIdsInvolved.add(i.websiteId);
  });
  expenses.forEach((e) => {
    if (e.websiteId) siteIdsInvolved.add(e.websiteId);
  });

  const activeSitePartners = subPartners.filter((sp) => sp.status === 'active');
  const websiteSplits: WebsiteProfitSplitRow[] = Array.from(siteIdsInvolved)
    .map((siteId) => {
      const rev = incomes
        .filter((i) => i.websiteId === siteId)
        .reduce((s, i) => s + i.netAmountPkr, 0);
      const exp = expenses
        .filter((e) => e.websiteId === siteId)
        .reduce((s, e) => s + e.amountPkr, 0);
      const net = rev - exp;

      const matchedPartners = activeSitePartners.filter(
        (sp) => sp.scope === 'specific_websites' && sp.websiteIds.includes(siteId),
      );

      const subPartnerBreakdown = matchedPartners.map((sp) => {
        const base = sp.basis === 'gross_revenue' ? rev : Math.max(0, net);
        return {
          id: sp.id,
          name: sp.name,
          sharePct: sp.sharePct,
          amountPkr: base * (sp.sharePct / 100),
        };
      });

      const subCut = subPartnerBreakdown.reduce((s, b) => s + b.amountPkr, 0);
      const corePool = net - subCut;

      return {
        websiteId: siteId,
        websiteName:
          siteNameMap.get(siteId) ||
          incomes.find((i) => i.websiteId === siteId)?.websiteName ||
          expenses.find((e) => e.websiteId === siteId)?.websiteName ||
          'Website',
        revenuePkr: rev,
        expensesPkr: exp,
        netProfitPkr: net,
        subPartnerCutPkr: subCut,
        subPartnerBreakdown,
        corePoolPkr: corePool,
        partnerASharePkr: corePool * (settings.partnerASharePct / 100),
        partnerBSharePkr: corePool * (settings.partnerBSharePct / 100),
      };
    })
    .filter((row) => row.revenuePkr > 0 || row.expensesPkr > 0 || row.subPartnerBreakdown.length > 0)
    .sort((a, b) => b.netProfitPkr - a.netProfitPkr);

  // 4. Monthly breakdown across all recorded months + default sheet horizon
  const monthSet = new Set<string>([
    '2026-11',
    '2026-12',
    '2027-01',
    '2027-02',
    '2027-03',
    '2027-04',
    '2027-05',
    '2027-06',
  ]);
  incomes.forEach((i) => monthSet.add(i.monthKey));
  expenses.forEach((e) => monthSet.add(e.monthKey));
  withdrawals.forEach((w) => monthSet.add(w.monthKey));

  const sortedMonths = Array.from(monthSet).sort();
  const monthlyRows: MonthlyBreakdownRow[] = sortedMonths.map((monthKey) => {
    const mIncomes = incomes.filter((i) => i.monthKey === monthKey);
    const mExpensesList = expenses.filter((e) => e.monthKey === monthKey);
    const mIncome = mIncomes.reduce((s, i) => s + i.netAmountPkr, 0);
    const mExpenses = mExpensesList.reduce((s, e) => s + e.amountPkr, 0);
    const mNetProfit = mIncome - mExpenses;
    const mSubShare = subPartners.reduce(
      (s, sp) => s + calcSubPartnerShareForSet(sp, mIncomes, mExpensesList),
      0,
    );
    const mCorePool = mNetProfit - mSubShare;
    const mShareA = mCorePool * (settings.partnerASharePct / 100);
    const mShareB = mCorePool * (settings.partnerBSharePct / 100);
    const mATaken = withdrawals
      .filter((w) => w.monthKey === monthKey && w.partner === 'partner_a')
      .reduce((s, w) => s + w.amountPkr, 0);
    const mBTaken = withdrawals
      .filter((w) => w.monthKey === monthKey && w.partner === 'partner_b')
      .reduce((s, w) => s + w.amountPkr, 0);
    const mSubTaken = withdrawals
      .filter(
        (w) => w.monthKey === monthKey && w.partner !== 'partner_a' && w.partner !== 'partner_b',
      )
      .reduce((s, w) => s + w.amountPkr, 0);

    return {
      monthKey,
      label: formatMonthLabel(monthKey),
      incomePkr: mIncome,
      expensesPkr: mExpenses,
      netProfitPkr: mNetProfit,
      subPartnerSharePkr: mSubShare,
      corePoolPkr: mCorePool,
      partnerASharePkr: mShareA,
      partnerBSharePkr: mShareB,
      partnerATakenPkr: mATaken,
      partnerBTakenPkr: mBTaken,
      subPartnerTakenPkr: mSubTaken,
      variancePkr: mATaken - mBTaken,
    };
  });

  const monthlyTotals = monthlyRows.reduce(
    (acc, r) => ({
      incomePkr: acc.incomePkr + r.incomePkr,
      expensesPkr: acc.expensesPkr + r.expensesPkr,
      netProfitPkr: acc.netProfitPkr + r.netProfitPkr,
      subPartnerSharePkr: acc.subPartnerSharePkr + r.subPartnerSharePkr,
      corePoolPkr: acc.corePoolPkr + r.corePoolPkr,
      partnerASharePkr: acc.partnerASharePkr + r.partnerASharePkr,
      partnerBSharePkr: acc.partnerBSharePkr + r.partnerBSharePkr,
      partnerATakenPkr: acc.partnerATakenPkr + r.partnerATakenPkr,
      partnerBTakenPkr: acc.partnerBTakenPkr + r.partnerBTakenPkr,
      subPartnerTakenPkr: acc.subPartnerTakenPkr + r.subPartnerTakenPkr,
      variancePkr: acc.variancePkr + r.variancePkr,
    }),
    {
      incomePkr: 0,
      expensesPkr: 0,
      netProfitPkr: 0,
      subPartnerSharePkr: 0,
      corePoolPkr: 0,
      partnerASharePkr: 0,
      partnerBSharePkr: 0,
      partnerATakenPkr: 0,
      partnerBTakenPkr: 0,
      subPartnerTakenPkr: 0,
      variancePkr: 0,
    },
  );

  return {
    totalRevenuePkr,
    totalExpensesPkr,
    sharedPoolExpensesPkr,
    netProfitPkr,
    totalSubPartnerSharePkr,
    corePoolNetProfitPkr,
    equalSharePerPartnerPkr: corePoolNetProfitPkr * (settings.partnerASharePct / 100),
    totalDistributedPkr,
    remainingCashInPoolPkr,
    partnerA,
    partnerB,
    subPartnerRows,
    websiteSplits,
    totalRow,
    monthlyRows,
    monthlyTotals,
  };
}

/**
 * Computes daily time stats, "No Work Today" attention status, 14-day daily chart series,
 * and upcoming domain renewal countdown for a website.
 */
export function computeWebsiteAttention(
  website: Website,
  timeLogs: TimeLog[],
  todayStr = getTodayDateStr(),
): WebsiteAttentionStatus {
  const siteLogs = timeLogs.filter((l) => l.websiteId === website.id);
  const byDate = new Map<string, number>();
  let totalMinutes = 0;
  let lastWorkDate: string | null = null;

  for (const log of siteLogs) {
    totalMinutes += log.durationMinutes;
    byDate.set(log.workDate, (byDate.get(log.workDate) || 0) + log.durationMinutes);
    if (!lastWorkDate || log.workDate > lastWorkDate) {
      lastWorkDate = log.workDate;
    }
  }

  const todayMinutes = byDate.get(todayStr) || 0;

  // Build last 14 calendar days ending today
  const baseDate = new Date(`${todayStr}T12:00:00`);
  const dailySeries14d: WebsiteDailyActivity[] = [];
  let last7dMinutes = 0;

  for (let offset = 13; offset >= 0; offset--) {
    const d = new Date(baseDate);
    d.setDate(baseDate.getDate() - offset);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${day}`;
    const mins = byDate.get(iso) || 0;
    if (offset < 7) last7dMinutes += mins;
    dailySeries14d.push({
      date: iso,
      label: offset === 0 ? 'Today' : `${MONTH_NAMES[d.getMonth()]} ${d.getDate()}`,
      minutes: mins,
      hours: Number((mins / 60).toFixed(2)),
    });
  }

  let daysSinceLastWork: number | null = null;
  if (lastWorkDate) {
    const lastMs = new Date(`${lastWorkDate}T12:00:00`).getTime();
    const todayMs = baseDate.getTime();
    daysSinceLastWork = Math.max(0, Math.round((todayMs - lastMs) / (24 * 60 * 60 * 1000)));
  }

  let renewalDaysLeft: number | null = null;
  if (website.renewalDate && /^\d{4}-\d{2}-\d{2}$/.test(website.renewalDate)) {
    const renewMs = new Date(`${website.renewalDate}T12:00:00`).getTime();
    renewalDaysLeft = Math.round((renewMs - baseDate.getTime()) / (24 * 60 * 60 * 1000));
  }

  const isWorkExpected = website.status === 'active' || website.status === 'building';
  const needsAttentionToday = isWorkExpected && todayMinutes === 0;

  return {
    todayMinutes,
    last7dMinutes,
    totalMinutes,
    lastWorkDate,
    daysSinceLastWork,
    needsAttentionToday,
    renewalDaysLeft,
    dailySeries14d,
  };
}

export interface GroupRollup {
  groupId: string;
  groupName: string;
  accentColor: string;
  websiteCount: number;
  combinedRevenuePkr: number;
  combinedExpensesPkr: number;
  combinedNetProfitPkr: number;
  combinedClicks28d: number;
  combinedImpressions28d: number;
  combinedMinutes: number;
  pkrPerHour: number;
}

export function computeGroupRollups(
  groups: WebsiteGroup[],
  websites: Website[],
  incomes: IncomeEntry[],
  expenses: ExpenseEntry[],
  timeLogs: TimeLog[],
): GroupRollup[] {
  const rollups: GroupRollup[] = groups.map((g) => {
    const groupSites = websites.filter((w) => w.groupId === g.id);
    const siteIds = new Set(groupSites.map((s) => s.id));
    const rev = incomes
      .filter((i) => siteIds.has(i.websiteId))
      .reduce((s, i) => s + i.netAmountPkr, 0);
    const exp = expenses
      .filter((e) => siteIds.has(e.websiteId))
      .reduce((s, e) => s + e.amountPkr, 0);
    const clicks = groupSites.reduce((s, w) => s + w.gscClicks28d, 0);
    const impressions = groupSites.reduce((s, w) => s + w.gscImpressions28d, 0);
    const mins = timeLogs
      .filter((t) => siteIds.has(t.websiteId))
      .reduce((s, t) => s + t.durationMinutes, 0);
    const hours = mins / 60;

    return {
      groupId: g.id,
      groupName: g.name,
      accentColor: g.accentColor,
      websiteCount: groupSites.length,
      combinedRevenuePkr: rev,
      combinedExpensesPkr: exp,
      combinedNetProfitPkr: rev - exp,
      combinedClicks28d: clicks,
      combinedImpressions28d: impressions,
      combinedMinutes: mins,
      pkrPerHour: hours > 0 ? Math.round(rev / hours) : 0,
    };
  });

  const ungroupedSites = websites.filter((w) => !w.groupId || !groups.some((g) => g.id === w.groupId));
  if (ungroupedSites.length > 0) {
    const siteIds = new Set(ungroupedSites.map((s) => s.id));
    const rev = incomes
      .filter((i) => siteIds.has(i.websiteId))
      .reduce((s, i) => s + i.netAmountPkr, 0);
    const exp = expenses
      .filter((e) => siteIds.has(e.websiteId))
      .reduce((s, e) => s + e.amountPkr, 0);
    const mins = timeLogs
      .filter((t) => siteIds.has(t.websiteId))
      .reduce((s, t) => s + t.durationMinutes, 0);
    const hours = mins / 60;

    rollups.push({
      groupId: 'ungrouped',
      groupName: 'Ungrouped Websites',
      accentColor: '#64748b',
      websiteCount: ungroupedSites.length,
      combinedRevenuePkr: rev,
      combinedExpensesPkr: exp,
      combinedNetProfitPkr: rev - exp,
      combinedClicks28d: ungroupedSites.reduce((s, w) => s + w.gscClicks28d, 0),
      combinedImpressions28d: ungroupedSites.reduce((s, w) => s + w.gscImpressions28d, 0),
      combinedMinutes: mins,
      pkrPerHour: hours > 0 ? Math.round(rev / hours) : 0,
    });
  }

  return rollups;
}

export function buildKhataCsvExport(
  settings: Pick<
    KhataSettings,
    'title' | 'currency' | 'partnerAName' | 'partnerASharePct' | 'partnerBName' | 'partnerBSharePct'
  >,
  summary: KhataSummary,
): string {
  const esc = (v: string | number) => {
    const str = String(v);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const partnerRowsCsv = [summary.partnerA, summary.partnerB, ...summary.subPartnerRows].map(
    (p) => [
      `${p.name} (${p.roleLabel} · ${p.sharePct}%)`,
      Math.round(p.profitSharePkr),
      Math.round(p.outOfPocketPkr),
      Math.round(p.totalEntitlementPkr),
      Math.round(p.totalWithdrawnPkr),
      Math.round(p.netBalancePkr),
      p.status,
    ],
  );

  const rows: (string | number)[][] = [
    [settings.title.toUpperCase()],
    [`Automated Partner Equity & Profit Distribution Tracker | Currency: ${settings.currency}`],
    ['OVERALL PARTNERSHIP SUMMARY'],
    [
      `Total Revenue (${settings.currency})`,
      `Total Shared Expenses (${settings.currency})`,
      `Net Profit (${settings.currency})`,
      `Site Partners Share (${settings.currency})`,
      `Core Pool (${settings.partnerAName} & ${settings.partnerBName})`,
      `Total Distributed (${settings.currency})`,
      `Remaining Cash in Pool (${settings.currency})`,
    ],
    [
      Math.round(summary.totalRevenuePkr),
      Math.round(summary.totalExpensesPkr),
      Math.round(summary.netProfitPkr),
      Math.round(summary.totalSubPartnerSharePkr),
      Math.round(summary.corePoolNetProfitPkr),
      Math.round(summary.totalDistributedPkr),
      Math.round(summary.remainingCashInPoolPkr),
    ],
    [],
    ['PARTNER KHATA & BALANCE SUMMARY'],
    [
      'Partner',
      `Profit Share (${settings.currency})`,
      `Expenses Paid Out-of-Pocket (${settings.currency})`,
      `Total Entitlement (${settings.currency})`,
      `Total Withdrawn (${settings.currency})`,
      'Net Balance (+ Receivable / - Overdrawn)',
      'Status',
    ],
    ...partnerRowsCsv,
    [
      'Total',
      Math.round(summary.totalRow.profitSharePkr),
      Math.round(summary.totalRow.outOfPocketPkr),
      Math.round(summary.totalRow.totalEntitlementPkr),
      Math.round(summary.totalRow.totalWithdrawnPkr),
      Math.round(summary.totalRow.netBalancePkr),
      summary.totalRow.status,
    ],
    [],
    ['MONTHLY BREAKDOWN SUMMARY'],
    [
      'Month',
      `Income (${settings.currency})`,
      `Expenses (${settings.currency})`,
      `Net Profit (${settings.currency})`,
      `Site Partners Cut (${settings.currency})`,
      `${settings.partnerAName} Share (${settings.partnerASharePct}% of Core)`,
      `${settings.partnerAName} Taken (${settings.currency})`,
      `${settings.partnerBName} Taken (${settings.currency})`,
      `Monthly Variance (${settings.partnerAName} - ${settings.partnerBName})`,
    ],
    ...summary.monthlyRows.map((m) => [
      m.label,
      Math.round(m.incomePkr),
      Math.round(m.expensesPkr),
      Math.round(m.netProfitPkr),
      Math.round(m.subPartnerSharePkr),
      Math.round(m.partnerASharePkr),
      Math.round(m.partnerATakenPkr),
      Math.round(m.partnerBTakenPkr),
      Math.round(m.variancePkr),
    ]),
    [
      'Total',
      Math.round(summary.monthlyTotals.incomePkr),
      Math.round(summary.monthlyTotals.expensesPkr),
      Math.round(summary.monthlyTotals.netProfitPkr),
      Math.round(summary.monthlyTotals.subPartnerSharePkr),
      Math.round(summary.monthlyTotals.partnerASharePkr),
      Math.round(summary.monthlyTotals.partnerATakenPkr),
      Math.round(summary.monthlyTotals.partnerBTakenPkr),
      Math.round(summary.monthlyTotals.variancePkr),
    ],
  ];

  return rows.map((row) => row.map(esc).join(',')).join('\n');
}
