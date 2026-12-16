import type {
  ExpenseEntry,
  IncomeEntry,
  KhataSettings,
  SubPartner,
  TimeLog,
  UserAccount,
  UserRole,
  UserStatus,
  Website,
  WebsiteCredential,
  WebsiteGroup,
  WebsiteTask,
  WithdrawalEntry,
} from '../types/erp';

interface StoredLocalUser extends UserAccount {
  passwordHash: string;
}

interface StaticLocalDb {
  users: StoredLocalUser[];
  websiteGroups: WebsiteGroup[];
  websites: Website[];
  credentials: WebsiteCredential[];
  khataSettings: KhataSettings;
  subPartners: SubPartner[];
  incomes: IncomeEntry[];
  expenses: ExpenseEntry[];
  withdrawals: WithdrawalEntry[];
  tasks: WebsiteTask[];
  timeLogs: TimeLog[];
}

const STORAGE_KEY = 'siteledger_erp_static_db_v1';
const DEFAULT_ADMIN_EMAIL = 'gseveloper@gmail.com';
const inMemorySessions = new Map<string, string>(); // token -> uid

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function safeHttpUrl(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(s)) return `https://${s}`;
  return '';
}

function createEmptyDb(): StaticLocalDb {
  const ts = nowIso();
  return {
    users: [],
    websiteGroups: [],
    websites: [],
    credentials: [],
    khataSettings: {
      id: 'default',
      title: 'Aoun & Sajjad — QashAds Partnership Khata',
      currency: 'PKR',
      partnerAName: 'Aoun',
      partnerASharePct: 50,
      partnerBName: 'Sajjad',
      partnerBSharePct: 50,
      defaultExchangeRate: 278,
      updatedBy: '',
      createdAt: ts,
      updatedAt: ts,
    },
    subPartners: [],
    incomes: [],
    expenses: [],
    withdrawals: [],
    tasks: [],
    timeLogs: [],
  };
}

function hydrateWebsite(raw: Partial<Website>): Website {
  return {
    id: String(raw.id || makeId('site')),
    name: String(raw.name || ''),
    domain: String(raw.domain || ''),
    groupId: String(raw.groupId || ''),
    category: String(raw.category || 'Content / Niche'),
    monetizationNetwork: String(raw.monetizationNetwork || 'QashAds'),
    status:
      raw.status && ['active', 'building', 'paused', 'sold'].includes(raw.status)
        ? raw.status
        : 'active',
    gscEmail: String(raw.gscEmail || ''),
    gscPropertyUrl: String(raw.gscPropertyUrl || ''),
    hostingProvider: String(raw.hostingProvider || ''),
    domainRegistrar: String(raw.domainRegistrar || ''),
    renewalDate: String(raw.renewalDate || ''),
    monthlyTargetPkr: Number(raw.monthlyTargetPkr || 0),
    notes: String(raw.notes || ''),
    wpAdminUrl: String(raw.wpAdminUrl || ''),
    wpUsername: String(raw.wpUsername || ''),
    wpPassword: String(raw.wpPassword || ''),
    siteGmail: String(raw.siteGmail || raw.gscEmail || ''),
    siteGmailPassword: String(raw.siteGmailPassword || ''),
    adTrackingUrl: String(raw.adTrackingUrl || ''),
    ppiScript: String(raw.ppiScript || ''),
    ppiStatsUrl: String(raw.ppiStatsUrl || ''),
    ppiAnalytics: raw.ppiAnalytics,
    assignedUserIds: Array.isArray(raw.assignedUserIds)
      ? raw.assignedUserIds.map((id) => String(id)).filter(Boolean)
      : [],
    gscClicks28d: Number(raw.gscClicks28d || 0),
    gscImpressions28d: Number(raw.gscImpressions28d || 0),
    gscCtr28d: Number(raw.gscCtr28d || 0),
    gscAvgPosition28d: Number(raw.gscAvgPosition28d || 0),
    gscLastSyncedAt: String(raw.gscLastSyncedAt || ''),
    gscDailyMetrics: Array.isArray(raw.gscDailyMetrics) ? raw.gscDailyMetrics : [],
    gscTopQueries: Array.isArray(raw.gscTopQueries) ? raw.gscTopQueries : [],
    createdBy: String(raw.createdBy || ''),
    createdAt: String(raw.createdAt || nowIso()),
    updatedAt: String(raw.updatedAt || nowIso()),
  };
}

function loadDb(): StaticLocalDb {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyDb();
    const parsed = JSON.parse(raw) as Partial<StaticLocalDb>;
    const empty = createEmptyDb();
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      websiteGroups: Array.isArray(parsed.websiteGroups) ? parsed.websiteGroups : [],
      websites: Array.isArray(parsed.websites) ? parsed.websites.map(hydrateWebsite) : [],
      credentials: Array.isArray(parsed.credentials) ? parsed.credentials : [],
      khataSettings: parsed.khataSettings
        ? { ...empty.khataSettings, ...parsed.khataSettings }
        : empty.khataSettings,
      subPartners: Array.isArray(parsed.subPartners) ? parsed.subPartners : [],
      incomes: Array.isArray(parsed.incomes) ? parsed.incomes : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      withdrawals: Array.isArray(parsed.withdrawals) ? parsed.withdrawals : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      timeLogs: Array.isArray(parsed.timeLogs) ? parsed.timeLogs : [],
    };
  } catch {
    return createEmptyDb();
  }
}

function saveDb(db: StaticLocalDb): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

export function getBrowserLocalBackupPayload(): Record<string, unknown> | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StaticLocalDb>;
    const count =
      (Array.isArray(parsed.websites) ? parsed.websites.length : 0) +
      (Array.isArray(parsed.websiteGroups) ? parsed.websiteGroups.length : 0) +
      (Array.isArray(parsed.incomes) ? parsed.incomes.length : 0) +
      (Array.isArray(parsed.expenses) ? parsed.expenses.length : 0) +
      (Array.isArray(parsed.tasks) ? parsed.tasks.length : 0) +
      (Array.isArray(parsed.timeLogs) ? parsed.timeLogs.length : 0) +
      (Array.isArray(parsed.users) ? parsed.users.filter((u) => u.role !== 'super_admin').length : 0);
    if (count === 0) return null;
    return parsed as unknown as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function clearBrowserLocalBackupPayload(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage restriction
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function hashPassword(password: string): Promise<string> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return `pbkdf2:${bytesToHex(saltBytes)}:${bytesToHex(new Uint8Array(bits))}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const saltBytes = hexToBytes(parts[1]);
  const expectedHex = parts[2];
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  const actualHex = bytesToHex(new Uint8Array(bits));
  if (actualHex.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < actualHex.length; i++) {
    diff |= actualHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  }
  return diff === 0;
}

function toPublicUser(u: StoredLocalUser): UserAccount {
  const { passwordHash: _ignored, ...rest } = u;
  return rest;
}

function isAdminRole(role?: UserRole): boolean {
  return role === 'super_admin' || role === 'admin';
}

function isFinanceRole(role?: UserRole): boolean {
  return role === 'super_admin' || role === 'admin' || role === 'finance_manager';
}

function canEditWebsitesRole(role?: UserRole): boolean {
  return role === 'super_admin' || role === 'admin' || role === 'editor';
}

function canViewWebsite(user: StoredLocalUser, websiteId: string): boolean {
  if (user.role !== 'website_editor') return true;
  return user.assignedWebsiteIds.includes(websiteId);
}

function sanitizeWebsiteForUser(site: Website, user: StoredLocalUser): Website {
  if (isAdminRole(user.role)) return site;
  return {
    ...site,
    wpUsername: '',
    wpPassword: '',
    siteGmailPassword: '',
  };
}

function syncWebsiteEditorAssignments(
  db: StaticLocalDb,
  websiteId: string,
  assignedUserIds: string[],
): void {
  const assignedSet = new Set(assignedUserIds);
  for (const u of db.users) {
    if (u.role !== 'website_editor') continue;
    const hasSite = u.assignedWebsiteIds.includes(websiteId);
    if (assignedSet.has(u.uid) && !hasSite) {
      u.assignedWebsiteIds = [...u.assignedWebsiteIds, websiteId];
      u.updatedAt = nowIso();
    } else if (!assignedSet.has(u.uid) && hasSite) {
      u.assignedWebsiteIds = u.assignedWebsiteIds.filter((id) => id !== websiteId);
      u.updatedAt = nowIso();
    }
  }
}

function requireUser(db: StaticLocalDb, token: string | null): StoredLocalUser {
  if (!token) throw new Error('Unauthorized. Please sign in.');
  const uid = inMemorySessions.get(token);
  if (!uid) throw new Error('Session expired. Please sign in again.');
  const user = db.users.find((u) => u.uid === uid);
  if (!user || user.status !== 'active') throw new Error('Account inactive or not found.');
  return user;
}

export async function handleLocalFallbackRequest<T>(
  path: string,
  method: string,
  body: unknown,
  token: string | null,
): Promise<T> {
  const db = loadDb();
  const payload = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const cleanPath = path.split('?')[0];

  // --- Auth Status ---
  if (cleanPath === '/api/auth/status' && method === 'GET') {
    const hasAdmin = db.users.some((u) => u.role === 'super_admin');
    return {
      needsSetup: !hasAdmin,
      adminEmail: DEFAULT_ADMIN_EMAIL,
      backend: 'browser',
    } as T;
  }

  // --- First-time Super Admin Setup ---
  if (cleanPath === '/api/auth/setup-admin' && method === 'POST') {
    if (db.users.some((u) => u.role === 'super_admin')) {
      throw new Error('Super Admin is already configured. Please sign in.');
    }
    const email = String(payload.email || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
    const displayName = String(payload.displayName || 'Super Admin').trim() || 'Super Admin';
    const password = String(payload.password || '');
    if (password.length < 6) throw new Error('Password must be at least 6 characters.');

    const ts = nowIso();
    const uid = makeId('usr');
    const admin: StoredLocalUser = {
      id: uid,
      uid,
      email,
      displayName,
      role: 'super_admin',
      assignedWebsiteIds: [],
      status: 'active',
      passwordHash: await hashPassword(password),
      createdAt: ts,
      updatedAt: ts,
    };
    db.users.push(admin);
    saveDb(db);
    const sessionToken = makeId('sess');
    inMemorySessions.set(sessionToken, uid);
    return { token: sessionToken, user: toPublicUser(admin) } as T;
  }

  // --- Login ---
  if (cleanPath === '/api/auth/login' && method === 'POST') {
    const email = String(payload.email || '').trim().toLowerCase();
    const password = String(payload.password || '');
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      throw new Error('Invalid email or password.');
    }
    if (user.status !== 'active') {
      throw new Error('This account has been suspended by an Admin.');
    }
    const sessionToken = makeId('sess');
    inMemorySessions.set(sessionToken, user.uid);
    return { token: sessionToken, user: toPublicUser(user) } as T;
  }

  // Authenticated routes below
  const user = requireUser(db, token);

  // --- Bootstrap ---
  if (cleanPath === '/api/bootstrap' && method === 'GET') {
    const visibleWebsites = db.websites
      .filter((w) => canViewWebsite(user, w.id))
      .map((w) => sanitizeWebsiteForUser(w, user));
    const visibleSiteIds = new Set(visibleWebsites.map((w) => w.id));
    const visibleTasks =
      user.role === 'website_editor'
        ? db.tasks.filter((t) => visibleSiteIds.has(t.websiteId))
        : db.tasks;
    const visibleTimeLogs =
      user.role === 'website_editor'
        ? db.timeLogs.filter((l) => visibleSiteIds.has(l.websiteId))
        : db.timeLogs;
    const fin = isFinanceRole(user.role);

    return {
      user: toPublicUser(user),
      websiteGroups: db.websiteGroups,
      websites: visibleWebsites,
      tasks: visibleTasks,
      timeLogs: visibleTimeLogs,
      khataSettings: db.khataSettings,
      subPartners: fin ? db.subPartners : [],
      incomes: fin ? db.incomes : [],
      expenses: fin ? db.expenses : [],
      withdrawals: fin ? db.withdrawals : [],
      members: db.users.map((u) => ({
        uid: u.uid,
        email: u.email,
        displayName: u.displayName,
        role: u.role,
        status: u.status,
      })),
      allUsers: isAdminRole(user.role) ? db.users.map(toPublicUser) : [],
    } as T;
  }

  // --- System Export / Import ---
  if (cleanPath === '/api/system/export' && method === 'GET') {
    if (!isAdminRole(user.role)) throw new Error('Admin access required.');
    return {
      exportedAt: nowIso(),
      websiteGroups: db.websiteGroups,
      websites: db.websites,
      credentials: db.credentials,
      khataSettings: db.khataSettings,
      subPartners: db.subPartners,
      incomes: db.incomes,
      expenses: db.expenses,
      withdrawals: db.withdrawals,
      tasks: db.tasks,
      timeLogs: db.timeLogs,
    } as T;
  }

  if (cleanPath === '/api/system/import' && method === 'POST') {
    if (!isAdminRole(user.role)) throw new Error('Admin access required.');
    const incoming = payload as Partial<StaticLocalDb>;
    const existingWebsites = new Set(db.websites.map((w) => w.id));
    if (Array.isArray(incoming.websites)) {
      for (const w of incoming.websites) {
        if (w?.id && !existingWebsites.has(w.id)) {
          db.websites.push(hydrateWebsite(w));
          existingWebsites.add(w.id);
        }
      }
    }
    const existingGroups = new Set(db.websiteGroups.map((g) => g.id));
    if (Array.isArray(incoming.websiteGroups)) {
      for (const g of incoming.websiteGroups) {
        if (g?.id && !existingGroups.has(g.id)) {
          db.websiteGroups.push(g);
          existingGroups.add(g.id);
        }
      }
    }
    const existingIncomes = new Set(db.incomes.map((i) => i.id));
    if (Array.isArray(incoming.incomes)) {
      for (const i of incoming.incomes) {
        if (i?.id && !existingIncomes.has(i.id)) {
          db.incomes.push(i);
          existingIncomes.add(i.id);
        }
      }
    }
    const existingExpenses = new Set(db.expenses.map((e) => e.id));
    if (Array.isArray(incoming.expenses)) {
      for (const e of incoming.expenses) {
        if (e?.id && !existingExpenses.has(e.id)) {
          db.expenses.push(e);
          existingExpenses.add(e.id);
        }
      }
    }
    const existingTasks = new Set(db.tasks.map((t) => t.id));
    if (Array.isArray(incoming.tasks)) {
      for (const t of incoming.tasks) {
        if (t?.id && !existingTasks.has(t.id)) {
          db.tasks.push(t);
          existingTasks.add(t.id);
        }
      }
    }
    const existingLogs = new Set(db.timeLogs.map((l) => l.id));
    if (Array.isArray(incoming.timeLogs)) {
      for (const l of incoming.timeLogs) {
        if (l?.id && !existingLogs.has(l.id)) {
          db.timeLogs.push(l);
          existingLogs.add(l.id);
        }
      }
    }
    saveDb(db);
    return { ok: true } as T;
  }

  // --- Users ---
  if (cleanPath === '/api/users' && method === 'POST') {
    if (!isAdminRole(user.role)) throw new Error('Admin access required.');
    const email = String(payload.email || '').trim().toLowerCase();
    const displayName = String(payload.displayName || '').trim();
    const password = String(payload.password || '');
    const role = String(payload.role || 'editor') as UserRole;
    if (!email || !displayName || password.length < 6) {
      throw new Error('Name, email, and password (6+ chars) are required.');
    }
    if (role === 'super_admin') throw new Error('Cannot create another Super Admin.');
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      throw new Error('A user with this email already exists.');
    }
    const ts = nowIso();
    const newUid = makeId('usr');
    const newUser: StoredLocalUser = {
      id: newUid,
      uid: newUid,
      email,
      displayName,
      role,
      assignedWebsiteIds: Array.isArray(payload.assignedWebsiteIds)
        ? payload.assignedWebsiteIds.map(String)
        : [],
      status: 'active',
      passwordHash: await hashPassword(password),
      createdAt: ts,
      updatedAt: ts,
    };
    db.users.push(newUser);
    saveDb(db);
    return toPublicUser(newUser) as T;
  }

  const userMatch = cleanPath.match(/^\/api\/users\/([^/]+)$/);
  if (userMatch) {
    if (!isAdminRole(user.role)) throw new Error('Admin access required.');
    const targetUid = decodeURIComponent(userMatch[1]);
    const idx = db.users.findIndex((u) => u.uid === targetUid);
    if (idx === -1) throw new Error('User not found.');
    const target = db.users[idx];

    if (method === 'PATCH') {
      if (target.role === 'super_admin' && payload.role && payload.role !== 'super_admin') {
        throw new Error('Super Admin role cannot be downgraded.');
      }
      target.displayName = String(payload.displayName ?? target.displayName).trim();
      if (payload.role && target.role !== 'super_admin') {
        target.role = String(payload.role) as UserRole;
      }
      if (Array.isArray(payload.assignedWebsiteIds)) {
        target.assignedWebsiteIds = payload.assignedWebsiteIds.map(String);
      }
      if (payload.status && target.role !== 'super_admin') {
        target.status = String(payload.status) as UserStatus;
      }
      if (payload.newPassword && String(payload.newPassword).length >= 6) {
        target.passwordHash = await hashPassword(String(payload.newPassword));
      }
      target.updatedAt = nowIso();
      saveDb(db);
      return toPublicUser(target) as T;
    }

    if (method === 'DELETE') {
      if (target.role === 'super_admin') throw new Error('Cannot delete Super Admin.');
      db.users.splice(idx, 1);
      saveDb(db);
      return { ok: true } as T;
    }
  }

  // --- Website Groups ---
  if (cleanPath === '/api/groups' && method === 'POST') {
    if (!canEditWebsitesRole(user.role)) throw new Error('Permission denied.');
    const ts = nowIso();
    const group: WebsiteGroup = {
      id: makeId('grp'),
      name: String(payload.name || '').trim(),
      description: String(payload.description || '').trim(),
      accentColor: String(payload.accentColor || '#0f766e'),
      ownerId: user.uid,
      createdAt: ts,
      updatedAt: ts,
    };
    db.websiteGroups.push(group);
    saveDb(db);
    return group as T;
  }

  const groupMatch = cleanPath.match(/^\/api\/groups\/([^/]+)$/);
  if (groupMatch) {
    if (!canEditWebsitesRole(user.role)) throw new Error('Permission denied.');
    const gid = decodeURIComponent(groupMatch[1]);
    const idx = db.websiteGroups.findIndex((g) => g.id === gid);
    if (idx === -1) throw new Error('Group not found.');
    if (method === 'PATCH') {
      db.websiteGroups[idx] = {
        ...db.websiteGroups[idx],
        name: String(payload.name ?? db.websiteGroups[idx].name).trim(),
        description: String(payload.description ?? db.websiteGroups[idx].description).trim(),
        accentColor: String(payload.accentColor ?? db.websiteGroups[idx].accentColor),
        updatedAt: nowIso(),
      };
      saveDb(db);
      return db.websiteGroups[idx] as T;
    }
    if (method === 'DELETE') {
      db.websiteGroups.splice(idx, 1);
      db.websites.forEach((w) => {
        if (w.groupId === gid) w.groupId = '';
      });
      saveDb(db);
      return { ok: true } as T;
    }
  }

  // --- Websites ---
  if (cleanPath === '/api/websites' && method === 'POST') {
    if (!canEditWebsitesRole(user.role)) throw new Error('Permission denied.');
    const name = String(payload.name || '').trim();
    const domain = String(payload.domain || '').trim();
    if (!name || !domain) throw new Error('Website name and domain are required.');
    const ts = nowIso();
    const assignedUserIds = Array.isArray(payload.assignedUserIds)
      ? payload.assignedUserIds.map(String).filter(Boolean)
      : [];
    const site: Website = hydrateWebsite({
      id: makeId('site'),
      name,
      domain,
      groupId: String(payload.groupId || ''),
      category: String(payload.category || 'Content / Niche'),
      monetizationNetwork: String(payload.monetizationNetwork || 'QashAds'),
      status: (payload.status as Website['status']) || 'active',
      gscEmail: String(payload.gscEmail || payload.siteGmail || ''),
      gscPropertyUrl: String(payload.gscPropertyUrl || ''),
      hostingProvider: String(payload.hostingProvider || ''),
      domainRegistrar: String(payload.domainRegistrar || ''),
      renewalDate: String(payload.renewalDate || ''),
      monthlyTargetPkr: Number(payload.monthlyTargetPkr || 0),
      notes: String(payload.notes || ''),
      wpAdminUrl: safeHttpUrl(payload.wpAdminUrl),
      wpUsername: isAdminRole(user.role) ? String(payload.wpUsername || '') : '',
      wpPassword: isAdminRole(user.role) ? String(payload.wpPassword || '') : '',
      siteGmail: String(payload.siteGmail || payload.gscEmail || ''),
      siteGmailPassword: isAdminRole(user.role) ? String(payload.siteGmailPassword || '') : '',
      adTrackingUrl: safeHttpUrl(payload.adTrackingUrl),
      ppiScript: String(payload.ppiScript || ''),
      ppiStatsUrl: safeHttpUrl(payload.ppiStatsUrl),
      assignedUserIds,
      createdBy: user.uid,
      createdAt: ts,
      updatedAt: ts,
    });
    db.websites.unshift(site);
    syncWebsiteEditorAssignments(db, site.id, assignedUserIds);
    saveDb(db);
    return sanitizeWebsiteForUser(site, user) as T;
  }

  const ppiMatch = cleanPath.match(/^\/api\/websites\/([^/]+)\/ppi-analytics$/);
  if (ppiMatch && method === 'PATCH') {
    const siteId = decodeURIComponent(ppiMatch[1]);
    const site = db.websites.find((w) => w.id === siteId);
    if (!site || !canViewWebsite(user, siteId)) throw new Error('Website not found.');
    if (payload.ppiScript !== undefined && isAdminRole(user.role)) {
      site.ppiScript = String(payload.ppiScript || '');
    }
    if (payload.ppiStatsUrl !== undefined) {
      site.ppiStatsUrl = safeHttpUrl(payload.ppiStatsUrl);
    }
    if (payload.ppiAnalytics && typeof payload.ppiAnalytics === 'object') {
      site.ppiAnalytics = payload.ppiAnalytics as Website['ppiAnalytics'];
    }
    site.updatedAt = nowIso();
    saveDb(db);
    return sanitizeWebsiteForUser(site, user) as T;
  }

  const gscMatch = cleanPath.match(/^\/api\/websites\/([^/]+)\/gsc$/);
  if (gscMatch && method === 'PATCH') {
    const siteId = decodeURIComponent(gscMatch[1]);
    const site = db.websites.find((w) => w.id === siteId);
    if (!site || !canViewWebsite(user, siteId)) throw new Error('Website not found.');
    Object.assign(site, {
      gscEmail: String(payload.gscEmail ?? site.gscEmail),
      gscPropertyUrl: String(payload.gscPropertyUrl ?? site.gscPropertyUrl),
      gscClicks28d: Number(payload.gscClicks28d ?? site.gscClicks28d),
      gscImpressions28d: Number(payload.gscImpressions28d ?? site.gscImpressions28d),
      gscCtr28d: Number(payload.gscCtr28d ?? site.gscCtr28d),
      gscAvgPosition28d: Number(payload.gscAvgPosition28d ?? site.gscAvgPosition28d),
      gscLastSyncedAt: String(payload.gscLastSyncedAt || nowIso()),
      gscDailyMetrics: Array.isArray(payload.gscDailyMetrics)
        ? payload.gscDailyMetrics
        : site.gscDailyMetrics,
      gscTopQueries: Array.isArray(payload.gscTopQueries)
        ? payload.gscTopQueries
        : site.gscTopQueries,
      updatedAt: nowIso(),
    });
    saveDb(db);
    return sanitizeWebsiteForUser(site, user) as T;
  }

  const credDelMatch = cleanPath.match(/^\/api\/websites\/([^/]+)\/credentials\/([^/]+)$/);
  if (credDelMatch && method === 'DELETE') {
    if (!isAdminRole(user.role)) throw new Error('Admin access required.');
    const credId = decodeURIComponent(credDelMatch[2]);
    db.credentials = db.credentials.filter((c) => c.id !== credId);
    saveDb(db);
    return { ok: true } as T;
  }

  const credListMatch = cleanPath.match(/^\/api\/websites\/([^/]+)\/credentials$/);
  if (credListMatch) {
    if (!isAdminRole(user.role)) throw new Error('Admin access required.');
    const siteId = decodeURIComponent(credListMatch[1]);
    if (method === 'GET') {
      return db.credentials.filter((c) => c.websiteId === siteId) as T;
    }
    if (method === 'POST') {
      const ts = nowIso();
      const cred: WebsiteCredential = {
        id: makeId('cred'),
        websiteId: siteId,
        label: String(payload.label || '').trim(),
        loginUrl: safeHttpUrl(payload.loginUrl),
        username: String(payload.username || ''),
        secretValue: String(payload.secretValue || ''),
        notes: String(payload.notes || ''),
        updatedBy: user.uid,
        createdAt: ts,
        updatedAt: ts,
      };
      db.credentials.push(cred);
      saveDb(db);
      return cred as T;
    }
  }

  const siteMatch = cleanPath.match(/^\/api\/websites\/([^/]+)$/);
  if (siteMatch) {
    if (!canEditWebsitesRole(user.role)) throw new Error('Permission denied.');
    const siteId = decodeURIComponent(siteMatch[1]);
    const idx = db.websites.findIndex((w) => w.id === siteId);
    if (idx === -1) throw new Error('Website not found.');

    if (method === 'PATCH') {
      const existing = db.websites[idx];
      const assignedUserIds = Array.isArray(payload.assignedUserIds)
        ? payload.assignedUserIds.map(String).filter(Boolean)
        : existing.assignedUserIds;
      db.websites[idx] = {
        ...existing,
        name: String(payload.name ?? existing.name).trim(),
        domain: String(payload.domain ?? existing.domain).trim(),
        groupId: String(payload.groupId ?? existing.groupId),
        category: String(payload.category ?? existing.category),
        monetizationNetwork: String(payload.monetizationNetwork ?? existing.monetizationNetwork),
        status: (payload.status as Website['status']) || existing.status,
        gscEmail: String(payload.gscEmail ?? existing.gscEmail),
        gscPropertyUrl: String(payload.gscPropertyUrl ?? existing.gscPropertyUrl),
        hostingProvider: String(payload.hostingProvider ?? existing.hostingProvider),
        domainRegistrar: String(payload.domainRegistrar ?? existing.domainRegistrar),
        renewalDate: String(payload.renewalDate ?? existing.renewalDate),
        monthlyTargetPkr: Number(payload.monthlyTargetPkr ?? existing.monthlyTargetPkr),
        notes: String(payload.notes ?? existing.notes),
        wpAdminUrl: safeHttpUrl(payload.wpAdminUrl ?? existing.wpAdminUrl),
        wpUsername: isAdminRole(user.role)
          ? String(payload.wpUsername ?? existing.wpUsername)
          : existing.wpUsername,
        wpPassword: isAdminRole(user.role)
          ? String(payload.wpPassword ?? existing.wpPassword)
          : existing.wpPassword,
        siteGmail: String(payload.siteGmail ?? existing.siteGmail),
        siteGmailPassword: isAdminRole(user.role)
          ? String(payload.siteGmailPassword ?? existing.siteGmailPassword)
          : existing.siteGmailPassword,
        adTrackingUrl: safeHttpUrl(payload.adTrackingUrl ?? existing.adTrackingUrl),
        ppiScript: String(payload.ppiScript ?? existing.ppiScript),
        ppiStatsUrl: safeHttpUrl(payload.ppiStatsUrl ?? existing.ppiStatsUrl),
        assignedUserIds,
        updatedAt: nowIso(),
      };
      syncWebsiteEditorAssignments(db, siteId, assignedUserIds);
      saveDb(db);
      return sanitizeWebsiteForUser(db.websites[idx], user) as T;
    }

    if (method === 'DELETE') {
      db.websites.splice(idx, 1);
      db.credentials = db.credentials.filter((c) => c.websiteId !== siteId);
      saveDb(db);
      return { ok: true } as T;
    }
  }

  // --- Khata Settings & Baseline ---
  if (cleanPath === '/api/khata/settings' && method === 'PUT') {
    if (!isFinanceRole(user.role)) throw new Error('Finance access required.');
    const shareA = Math.min(100, Math.max(0, Math.round(Number(payload.partnerASharePct ?? 50))));
    db.khataSettings = {
      ...db.khataSettings,
      title: String(payload.title || db.khataSettings.title).trim(),
      currency: String(payload.currency || db.khataSettings.currency).trim().toUpperCase(),
      partnerAName: String(payload.partnerAName || db.khataSettings.partnerAName).trim(),
      partnerASharePct: shareA,
      partnerBName: String(payload.partnerBName || db.khataSettings.partnerBName).trim(),
      partnerBSharePct: 100 - shareA,
      defaultExchangeRate: Number(payload.defaultExchangeRate || 278),
      updatedBy: user.uid,
      updatedAt: nowIso(),
    };
    saveDb(db);
    return db.khataSettings as T;
  }

  if (cleanPath === '/api/khata/baseline' && method === 'POST') {
    if (!isFinanceRole(user.role)) throw new Error('Finance access required.');
    const ts = nowIso();
    db.expenses.unshift({
      id: makeId('exp'),
      date: '2026-11-01',
      monthKey: '2026-11',
      websiteId: '',
      websiteName: 'Shared Operations',
      category: 'Domain Renewal',
      description: 'Initial QashAds Partnership Baseline Expense (Sheet Entry)',
      amountPkr: 1979,
      paidBy: 'partner_b',
      notes: 'Imported from Aoun & Sajjad — QashAds Partnership Khata baseline',
      recordedBy: user.uid,
      createdAt: ts,
      updatedAt: ts,
    });
    saveDb(db);
    return { ok: true } as T;
  }

  // --- Sub-Partners ---
  if (cleanPath === '/api/khata/sub-partners' && method === 'POST') {
    if (!isFinanceRole(user.role)) throw new Error('Finance access required.');
    const name = String(payload.name || '').trim();
    const sharePct = Number(payload.sharePct || 0);
    if (!name || sharePct <= 0 || sharePct >= 100) {
      throw new Error('Partner name and share % (1–99) are required.');
    }
    const ts = nowIso();
    const sp: SubPartner = {
      id: makeId('sp'),
      name,
      email: String(payload.email || '').trim(),
      sharePct,
      scope: payload.scope === 'all_websites' ? 'all_websites' : 'specific_websites',
      websiteIds: Array.isArray(payload.websiteIds) ? payload.websiteIds.map(String) : [],
      basis: payload.basis === 'gross_revenue' ? 'gross_revenue' : 'net_profit',
      status: payload.status === 'paused' ? 'paused' : 'active',
      notes: String(payload.notes || '').trim(),
      createdBy: user.uid,
      createdAt: ts,
      updatedAt: ts,
    };
    db.subPartners.push(sp);
    saveDb(db);
    return sp as T;
  }

  const spMatch = cleanPath.match(/^\/api\/khata\/sub-partners\/([^/]+)$/);
  if (spMatch) {
    if (!isFinanceRole(user.role)) throw new Error('Finance access required.');
    const spId = decodeURIComponent(spMatch[1]);
    const idx = db.subPartners.findIndex((s) => s.id === spId);
    if (idx === -1) throw new Error('Sub-partner not found.');
    if (method === 'PATCH') {
      const cur = db.subPartners[idx];
      db.subPartners[idx] = {
        ...cur,
        name: String(payload.name ?? cur.name).trim(),
        email: String(payload.email ?? cur.email).trim(),
        sharePct: Number(payload.sharePct ?? cur.sharePct),
        scope:
          payload.scope === 'all_websites' || payload.scope === 'specific_websites'
            ? payload.scope
            : cur.scope,
        websiteIds: Array.isArray(payload.websiteIds)
          ? payload.websiteIds.map(String)
          : cur.websiteIds,
        basis:
          payload.basis === 'gross_revenue' || payload.basis === 'net_profit'
            ? payload.basis
            : cur.basis,
        status: payload.status === 'paused' || payload.status === 'active' ? payload.status : cur.status,
        notes: String(payload.notes ?? cur.notes).trim(),
        updatedAt: nowIso(),
      };
      saveDb(db);
      return db.subPartners[idx] as T;
    }
    if (method === 'DELETE') {
      db.subPartners.splice(idx, 1);
      saveDb(db);
      return { ok: true } as T;
    }
  }

  // --- Incomes ---
  if (cleanPath === '/api/incomes' && method === 'POST') {
    if (!isFinanceRole(user.role)) throw new Error('Finance access required.');
    const date = String(payload.date || nowIso().slice(0, 10));
    const ts = nowIso();
    const entry: IncomeEntry = {
      id: makeId('inc'),
      date,
      monthKey: date.slice(0, 7),
      websiteId: String(payload.websiteId || ''),
      websiteName: String(payload.websiteName || 'General / QashAds Pool'),
      source: String(payload.source || 'QashAds'),
      amountUsd: Number(payload.amountUsd || 0),
      exchangeRate: Number(payload.exchangeRate || 278),
      deductionPkr: Number(payload.deductionPkr || 0),
      netAmountPkr: Number(payload.netAmountPkr || 0),
      notes: String(payload.notes || ''),
      recordedBy: user.uid,
      createdAt: ts,
      updatedAt: ts,
    };
    db.incomes.unshift(entry);
    saveDb(db);
    return entry as T;
  }

  const incMatch = cleanPath.match(/^\/api\/incomes\/([^/]+)$/);
  if (incMatch && method === 'DELETE') {
    if (!isFinanceRole(user.role)) throw new Error('Finance access required.');
    const id = decodeURIComponent(incMatch[1]);
    db.incomes = db.incomes.filter((i) => i.id !== id);
    saveDb(db);
    return { ok: true } as T;
  }

  // --- Expenses ---
  if (cleanPath === '/api/expenses' && method === 'POST') {
    if (!isFinanceRole(user.role)) throw new Error('Finance access required.');
    const date = String(payload.date || nowIso().slice(0, 10));
    const ts = nowIso();
    const entry: ExpenseEntry = {
      id: makeId('exp'),
      date,
      monthKey: date.slice(0, 7),
      websiteId: String(payload.websiteId || ''),
      websiteName: String(payload.websiteName || 'Shared Operations'),
      category: String(payload.category || 'Other'),
      description: String(payload.description || ''),
      amountPkr: Number(payload.amountPkr || 0),
      paidBy: String(payload.paidBy || 'shared_pool'),
      notes: String(payload.notes || ''),
      recordedBy: user.uid,
      createdAt: ts,
      updatedAt: ts,
    };
    db.expenses.unshift(entry);
    saveDb(db);
    return entry as T;
  }

  const expMatch = cleanPath.match(/^\/api\/expenses\/([^/]+)$/);
  if (expMatch && method === 'DELETE') {
    if (!isFinanceRole(user.role)) throw new Error('Finance access required.');
    const id = decodeURIComponent(expMatch[1]);
    db.expenses = db.expenses.filter((e) => e.id !== id);
    saveDb(db);
    return { ok: true } as T;
  }

  // --- Withdrawals ---
  if (cleanPath === '/api/withdrawals' && method === 'POST') {
    if (!isFinanceRole(user.role)) throw new Error('Finance access required.');
    const date = String(payload.date || nowIso().slice(0, 10));
    const ts = nowIso();
    const entry: WithdrawalEntry = {
      id: makeId('wdr'),
      date,
      monthKey: date.slice(0, 7),
      partner: String(payload.partner || 'partner_a'),
      amountPkr: Number(payload.amountPkr || 0),
      method: String(payload.method || 'Bank Transfer'),
      notes: String(payload.notes || ''),
      recordedBy: user.uid,
      createdAt: ts,
      updatedAt: ts,
    };
    db.withdrawals.unshift(entry);
    saveDb(db);
    return entry as T;
  }

  const wdrMatch = cleanPath.match(/^\/api\/withdrawals\/([^/]+)$/);
  if (wdrMatch && method === 'DELETE') {
    if (!isFinanceRole(user.role)) throw new Error('Finance access required.');
    const id = decodeURIComponent(wdrMatch[1]);
    db.withdrawals = db.withdrawals.filter((w) => w.id !== id);
    saveDb(db);
    return { ok: true } as T;
  }

  // --- Tasks ---
  if (cleanPath === '/api/tasks' && method === 'POST') {
    const websiteId = String(payload.websiteId || '');
    if (!websiteId || !canViewWebsite(user, websiteId)) throw new Error('Invalid website.');
    const ts = nowIso();
    const task: WebsiteTask = {
      id: makeId('tsk'),
      websiteId,
      websiteName: String(payload.websiteName || ''),
      title: String(payload.title || '').trim(),
      description: String(payload.description || ''),
      category: String(payload.category || 'SEO'),
      priority: (payload.priority as WebsiteTask['priority']) || 'medium',
      status: (payload.status as WebsiteTask['status']) || 'todo',
      assigneeUid: String(payload.assigneeUid || ''),
      assigneeName: String(payload.assigneeName || ''),
      dueDate: String(payload.dueDate || ''),
      estimatedMinutes: Number(payload.estimatedMinutes || 60),
      loggedMinutes: 0,
      createdBy: user.uid,
      createdAt: ts,
      updatedAt: ts,
    };
    db.tasks.unshift(task);
    saveDb(db);
    return task as T;
  }

  const taskMatch = cleanPath.match(/^\/api\/tasks\/([^/]+)$/);
  if (taskMatch) {
    const taskId = decodeURIComponent(taskMatch[1]);
    const idx = db.tasks.findIndex((t) => t.id === taskId);
    if (idx === -1) throw new Error('Task not found.');
    if (method === 'PATCH') {
      db.tasks[idx] = {
        ...db.tasks[idx],
        ...(payload as Partial<WebsiteTask>),
        updatedAt: nowIso(),
      };
      saveDb(db);
      return db.tasks[idx] as T;
    }
    if (method === 'DELETE') {
      db.tasks.splice(idx, 1);
      saveDb(db);
      return { ok: true } as T;
    }
  }

  // --- Time Logs ---
  if (cleanPath === '/api/time-logs' && method === 'POST') {
    const websiteId = String(payload.websiteId || '');
    if (!websiteId || !canViewWebsite(user, websiteId)) throw new Error('Invalid website.');
    const durationMinutes = Math.max(1, Math.round(Number(payload.durationMinutes || 0)));
    const ts = nowIso();
    const log: TimeLog = {
      id: makeId('log'),
      websiteId,
      websiteName: String(payload.websiteName || ''),
      taskId: String(payload.taskId || ''),
      taskTitle: String(payload.taskTitle || ''),
      userId: user.uid,
      userName: String(payload.userName || user.displayName),
      workDate: String(payload.workDate || ts.slice(0, 10)),
      durationMinutes,
      workCategory: String(payload.workCategory || 'SEO'),
      workSummary: String(payload.workSummary || ''),
      startedAt: String(payload.startedAt || ''),
      endedAt: String(payload.endedAt || ''),
      createdAt: ts,
      updatedAt: ts,
    };
    db.timeLogs.unshift(log);
    if (log.taskId) {
      const task = db.tasks.find((t) => t.id === log.taskId);
      if (task) {
        task.loggedMinutes = (task.loggedMinutes || 0) + durationMinutes;
        task.updatedAt = ts;
      }
    }
    saveDb(db);
    return log as T;
  }

  const logMatch = cleanPath.match(/^\/api\/time-logs\/([^/]+)$/);
  if (logMatch && method === 'DELETE') {
    const logId = decodeURIComponent(logMatch[1]);
    db.timeLogs = db.timeLogs.filter((l) => l.id !== logId);
    saveDb(db);
    return { ok: true } as T;
  }

  throw new Error(`Unsupported endpoint: ${method} ${cleanPath}`);
}
