import { apiRequest } from './apiClient';
import type {
  ExpenseEntry,
  GscDailyMetric,
  GscTopQuery,
  IncomeEntry,
  KhataSettings,
  MemberProfile,
  PaidByOption,
  PartnerKey,
  PpiAnalyticsSnapshot,
  SubPartner,
  TaskPriority,
  TaskStatus,
  TimeLog,
  UserAccount,
  UserRole,
  UserStatus,
  Website,
  WebsiteCredential,
  WebsiteGroup,
  WebsiteStatus,
  WebsiteTask,
  WithdrawalEntry,
} from '../types/erp';

export interface BootstrapPayload {
  user: UserAccount;
  websiteGroups: WebsiteGroup[];
  websites: Website[];
  tasks: WebsiteTask[];
  timeLogs: TimeLog[];
  khataSettings: KhataSettings;
  subPartners: SubPartner[];
  incomes: IncomeEntry[];
  expenses: ExpenseEntry[];
  withdrawals: WithdrawalEntry[];
  members: MemberProfile[];
  allUsers: UserAccount[];
}

export async function fetchBootstrapData(): Promise<BootstrapPayload> {
  return apiRequest<BootstrapPayload>('/api/bootstrap');
}

// Team & Users
export async function createTeamMember(input: {
  email: string;
  displayName: string;
  password: string;
  role: Exclude<UserRole, 'super_admin'>;
  assignedWebsiteIds: string[];
}): Promise<UserAccount> {
  return apiRequest<UserAccount>('/api/users', { method: 'POST', body: input });
}

export async function updateUserAccess(
  targetUid: string,
  updates: {
    displayName: string;
    role: UserRole;
    assignedWebsiteIds: string[];
    status: UserStatus;
    newPassword?: string;
  },
): Promise<UserAccount> {
  return apiRequest<UserAccount>(`/api/users/${encodeURIComponent(targetUid)}`, {
    method: 'PATCH',
    body: updates,
  });
}

export async function deleteTeamMember(targetUid: string): Promise<void> {
  await apiRequest(`/api/users/${encodeURIComponent(targetUid)}`, { method: 'DELETE' });
}

// Website Groups
export async function createWebsiteGroup(input: {
  name: string;
  description: string;
  accentColor: string;
}): Promise<WebsiteGroup> {
  return apiRequest<WebsiteGroup>('/api/groups', { method: 'POST', body: input });
}

export async function updateWebsiteGroup(
  groupId: string,
  input: { name: string; description: string; accentColor: string },
): Promise<WebsiteGroup> {
  return apiRequest<WebsiteGroup>(`/api/groups/${encodeURIComponent(groupId)}`, {
    method: 'PATCH',
    body: input,
  });
}

export async function deleteWebsiteGroup(groupId: string): Promise<void> {
  await apiRequest(`/api/groups/${encodeURIComponent(groupId)}`, { method: 'DELETE' });
}

// Websites & GSC
export interface WebsiteFormPayload {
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
  assignedUserIds: string[];
}

export async function createWebsite(input: WebsiteFormPayload): Promise<Website> {
  return apiRequest<Website>('/api/websites', { method: 'POST', body: input });
}

export async function updateWebsite(
  websiteId: string,
  input: WebsiteFormPayload,
): Promise<Website> {
  return apiRequest<Website>(`/api/websites/${encodeURIComponent(websiteId)}`, {
    method: 'PATCH',
    body: input,
  });
}

export async function saveWebsitePpiAnalytics(
  websiteId: string,
  payload: {
    ppiScript?: string;
    ppiStatsUrl?: string;
    ppiAnalytics?: PpiAnalyticsSnapshot;
  },
): Promise<Website> {
  return apiRequest<Website>(`/api/websites/${encodeURIComponent(websiteId)}/ppi-analytics`, {
    method: 'PATCH',
    body: payload,
  });
}

export async function saveWebsiteGscSnapshot(
  websiteId: string,
  snapshot: {
    gscEmail: string;
    gscPropertyUrl: string;
    gscClicks28d: number;
    gscImpressions28d: number;
    gscCtr28d: number;
    gscAvgPosition28d: number;
    gscLastSyncedAt: string;
    gscDailyMetrics: GscDailyMetric[];
    gscTopQueries: GscTopQuery[];
  },
): Promise<Website> {
  return apiRequest<Website>(`/api/websites/${encodeURIComponent(websiteId)}/gsc`, {
    method: 'PATCH',
    body: snapshot,
  });
}

export async function deleteWebsite(websiteId: string): Promise<void> {
  await apiRequest(`/api/websites/${encodeURIComponent(websiteId)}`, { method: 'DELETE' });
}

// Credential Vault (Admin Only)
export async function listWebsiteCredentials(websiteId: string): Promise<WebsiteCredential[]> {
  return apiRequest<WebsiteCredential[]>(`/api/websites/${encodeURIComponent(websiteId)}/credentials`);
}

export async function createWebsiteCredential(
  websiteId: string,
  input: {
    label: string;
    loginUrl: string;
    username: string;
    secretValue: string;
    notes: string;
  },
): Promise<WebsiteCredential> {
  return apiRequest<WebsiteCredential>(
    `/api/websites/${encodeURIComponent(websiteId)}/credentials`,
    { method: 'POST', body: input },
  );
}

export async function deleteWebsiteCredential(websiteId: string, credId: string): Promise<void> {
  await apiRequest(
    `/api/websites/${encodeURIComponent(websiteId)}/credentials/${encodeURIComponent(credId)}`,
    { method: 'DELETE' },
  );
}

// Partnership Khata
export async function saveKhataSettings(input: {
  title: string;
  currency: string;
  partnerAName: string;
  partnerASharePct: number;
  partnerBName: string;
  partnerBSharePct: number;
  defaultExchangeRate: number;
}): Promise<KhataSettings> {
  return apiRequest<KhataSettings>('/api/khata/settings', { method: 'PUT', body: input });
}

export async function importKhataSheetBaseline(): Promise<void> {
  await apiRequest('/api/khata/baseline', { method: 'POST' });
}

export async function createIncomeEntry(input: {
  date: string;
  websiteId: string;
  websiteName: string;
  source: string;
  amountUsd: number;
  exchangeRate: number;
  deductionPkr: number;
  netAmountPkr: number;
  notes: string;
}): Promise<IncomeEntry> {
  return apiRequest<IncomeEntry>('/api/incomes', { method: 'POST', body: input });
}

export async function deleteIncomeEntry(entryId: string): Promise<void> {
  await apiRequest(`/api/incomes/${encodeURIComponent(entryId)}`, { method: 'DELETE' });
}

export async function createExpenseEntry(input: {
  date: string;
  websiteId: string;
  websiteName: string;
  category: string;
  description: string;
  amountPkr: number;
  paidBy: PaidByOption;
  notes: string;
}): Promise<ExpenseEntry> {
  return apiRequest<ExpenseEntry>('/api/expenses', { method: 'POST', body: input });
}

export async function deleteExpenseEntry(entryId: string): Promise<void> {
  await apiRequest(`/api/expenses/${encodeURIComponent(entryId)}`, { method: 'DELETE' });
}

export async function createWithdrawalEntry(input: {
  date: string;
  partner: PartnerKey;
  amountPkr: number;
  method: string;
  notes: string;
}): Promise<WithdrawalEntry> {
  return apiRequest<WithdrawalEntry>('/api/withdrawals', { method: 'POST', body: input });
}

export async function deleteWithdrawalEntry(entryId: string): Promise<void> {
  await apiRequest(`/api/withdrawals/${encodeURIComponent(entryId)}`, { method: 'DELETE' });
}

// Khata Sub-Partners (Site-Managing Partners)
export async function createSubPartner(input: {
  name: string;
  email: string;
  sharePct: number;
  scope: 'specific_websites' | 'all_websites';
  websiteIds: string[];
  basis: 'net_profit' | 'gross_revenue';
  status: 'active' | 'paused';
  notes: string;
}): Promise<SubPartner> {
  return apiRequest<SubPartner>('/api/khata/sub-partners', { method: 'POST', body: input });
}

export async function updateSubPartner(
  partnerId: string,
  input: Partial<{
    name: string;
    email: string;
    sharePct: number;
    scope: 'specific_websites' | 'all_websites';
    websiteIds: string[];
    basis: 'net_profit' | 'gross_revenue';
    status: 'active' | 'paused';
    notes: string;
  }>,
): Promise<SubPartner> {
  return apiRequest<SubPartner>(`/api/khata/sub-partners/${encodeURIComponent(partnerId)}`, {
    method: 'PATCH',
    body: input,
  });
}

export async function deleteSubPartner(partnerId: string): Promise<void> {
  await apiRequest(`/api/khata/sub-partners/${encodeURIComponent(partnerId)}`, {
    method: 'DELETE',
  });
}

// Tasks
export async function createWebsiteTask(input: {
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
}): Promise<WebsiteTask> {
  return apiRequest<WebsiteTask>('/api/tasks', { method: 'POST', body: input });
}

export async function updateWebsiteTask(
  taskId: string,
  updates: Partial<{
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
  }>,
): Promise<WebsiteTask> {
  return apiRequest<WebsiteTask>(`/api/tasks/${encodeURIComponent(taskId)}`, {
    method: 'PATCH',
    body: updates,
  });
}

export async function deleteWebsiteTask(taskId: string): Promise<void> {
  await apiRequest(`/api/tasks/${encodeURIComponent(taskId)}`, { method: 'DELETE' });
}

// Time Logs
export async function createTimeLog(input: {
  websiteId: string;
  websiteName: string;
  taskId: string;
  taskTitle: string;
  userName: string;
  workDate: string;
  durationMinutes: number;
  workCategory: string;
  workSummary: string;
  startedAt?: string;
  endedAt?: string;
}): Promise<TimeLog> {
  return apiRequest<TimeLog>('/api/time-logs', { method: 'POST', body: input });
}

export async function deleteTimeLog(logId: string): Promise<void> {
  await apiRequest(`/api/time-logs/${encodeURIComponent(logId)}`, { method: 'DELETE' });
}

// System Backup & Browser-to-Server Migration (Admin Only)
export async function exportSystemBackup(): Promise<Record<string, unknown>> {
  return apiRequest<Record<string, unknown>>('/api/system/export');
}

export async function importSystemBackup(
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; imported?: Record<string, number> }> {
  return apiRequest<{ ok: boolean; imported?: Record<string, number> }>('/api/system/import', {
    method: 'POST',
    body: payload,
  });
}
