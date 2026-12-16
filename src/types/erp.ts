export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'finance_manager'
  | 'editor'
  | 'website_editor';

export type UserStatus = 'active' | 'suspended';
export type WebsiteStatus = 'active' | 'building' | 'paused' | 'sold';
export type PaidByOption = 'shared_pool' | 'partner_a' | 'partner_b' | (string & {});
export type PartnerKey = 'partner_a' | 'partner_b' | (string & {});
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'todo' | 'in_progress' | 'review' | 'done';

export interface UserAccount {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  assignedWebsiteIds: string[];
  status: UserStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface MemberProfile {
  id: string;
  uid: string;
  displayName: string;
  role: UserRole;
  assignedWebsiteIds: string[];
  status: UserStatus;
  updatedAt?: string;
}

export interface WebsiteGroup {
  id: string;
  name: string;
  description: string;
  accentColor: string;
  ownerId: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface GscDailyMetric {
  date: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface GscTopQuery {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface PpiDailyRow {
  date: string; // YYYY-MM-DD
  impressions: number;
  uniqueWins: number;
  validWindows: number;
  validMac: number;
  conversions: number;
}

export interface PpiCountryRow {
  code: string; // e.g. 'FR', 'US'
  name: string;
  clicks: number;
  sharePct: number;
}

export interface PpiAnalyticsSnapshot {
  publisherTag: string; // e.g. '#max10'
  publisherId: string; // e.g. 'QjUmtuCm'
  lastSyncedAt: string;
  windowsClicks: number;
  macClicks: number;
  lifetimeImpressions: number;
  lifetimeConversions: number;
  dailyRows: PpiDailyRow[];
  topCountries: PpiCountryRow[];
}

export interface Website {
  id: string;
  name: string;
  domain: string;
  groupId: string;
  category: string;
  monetizationNetwork: string;
  status: WebsiteStatus;
  gscEmail: string;
  gscPropertyUrl: string;
  hostingProvider: string;
  domainRegistrar: string;
  renewalDate: string;
  monthlyTargetPkr: number;
  notes: string;
  wpAdminUrl: string;
  wpUsername: string;
  wpPassword: string;
  siteGmail: string;
  siteGmailPassword: string;
  adTrackingUrl: string;
  ppiScript: string;
  ppiStatsUrl: string;
  ppiAnalytics?: PpiAnalyticsSnapshot;
  assignedUserIds: string[];
  gscClicks28d: number;
  gscImpressions28d: number;
  gscCtr28d: number;
  gscAvgPosition28d: number;
  gscLastSyncedAt: string;
  gscDailyMetrics: GscDailyMetric[];
  gscTopQueries: GscTopQuery[];
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface WebsiteCredential {
  id: string;
  websiteId: string;
  label: string;
  loginUrl: string;
  username: string;
  secretValue: string;
  notes: string;
  updatedBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface KhataSettings {
  id: string;
  title: string;
  currency: string;
  partnerAName: string;
  partnerASharePct: number;
  partnerBName: string;
  partnerBSharePct: number;
  defaultExchangeRate: number;
  updatedBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SubPartner {
  id: string;
  name: string;
  email: string;
  sharePct: number;
  scope: 'specific_websites' | 'all_websites';
  websiteIds: string[];
  basis: 'net_profit' | 'gross_revenue';
  status: 'active' | 'paused';
  notes: string;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface IncomeEntry {
  id: string;
  date: string;
  monthKey: string;
  websiteId: string;
  websiteName: string;
  source: string;
  amountUsd: number;
  exchangeRate: number;
  deductionPkr: number;
  netAmountPkr: number;
  notes: string;
  recordedBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExpenseEntry {
  id: string;
  date: string;
  monthKey: string;
  websiteId: string;
  websiteName: string;
  category: string;
  description: string;
  amountPkr: number;
  paidBy: PaidByOption;
  notes: string;
  recordedBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface WithdrawalEntry {
  id: string;
  date: string;
  monthKey: string;
  partner: PartnerKey;
  amountPkr: number;
  method: string;
  notes: string;
  recordedBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface WebsiteTask {
  id: string;
  websiteId: string;
  websiteName: string;
  title: string;
  description: string;
  category: string;
  priority: TaskPriority;
  status: TaskStatus;
  assigneeUid: string;
  assigneeName: string;
  dueDate: string;
  estimatedMinutes: number;
  loggedMinutes: number;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TimeLog {
  id: string;
  websiteId: string;
  websiteName: string;
  taskId: string;
  taskTitle: string;
  userId: string;
  userName: string;
  workDate: string;
  durationMinutes: number;
  workCategory: string;
  workSummary: string;
  startedAt: string;
  endedAt: string;
  createdAt?: string;
  updatedAt?: string;
}

export type ActiveNavSection =
  | 'dashboard'
  | 'websites'
  | 'khata'
  | 'tasks'
  | 'time'
  | 'team';

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  finance_manager: 'Finance Manager',
  editor: 'Editor',
  website_editor: 'Website Editor',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  super_admin: 'Full system control including team accounts, credential vault, Khata ledger, websites, tasks, and time logs.',
  admin: 'Manage websites, groups, credential vault, Khata ledger, tasks, time logs, and team members.',
  finance_manager: 'Full access to Partnership Khata, website earnings, expenses, withdrawals, and portfolio read access.',
  editor: 'Manage tasks, log work time, and update Search Console traffic across all websites.',
  website_editor: 'Scoped access strictly to specifically assigned websites, their tasks, traffic, and time logs.',
};

export function isSuperAdminRole(role?: UserRole): boolean {
  return role === 'super_admin';
}

export function isAdminRole(role?: UserRole): boolean {
  return role === 'super_admin' || role === 'admin';
}

export function canAccessFinance(role?: UserRole): boolean {
  return role === 'super_admin' || role === 'admin' || role === 'finance_manager';
}

export function canAccessVault(role?: UserRole): boolean {
  return role === 'super_admin' || role === 'admin';
}

export function canManageTeam(role?: UserRole): boolean {
  return role === 'super_admin' || role === 'admin';
}

export function canManageWebsites(role?: UserRole): boolean {
  return role === 'super_admin' || role === 'admin';
}

export function canEditTasks(role?: UserRole): boolean {
  return (
    role === 'super_admin' ||
    role === 'admin' ||
    role === 'editor' ||
    role === 'website_editor'
  );
}

export const DEFAULT_KHATA_SETTINGS: Omit<KhataSettings, 'id' | 'updatedBy' | 'createdAt' | 'updatedAt'> = {
  title: 'Aoun & Sajjad — QashAds Partnership Khata',
  currency: 'PKR',
  partnerAName: 'Aoun',
  partnerASharePct: 50,
  partnerBName: 'Sajjad',
  partnerBSharePct: 50,
  defaultExchangeRate: 278,
};
