import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

type UserRole =
  | 'super_admin'
  | 'admin'
  | 'finance_manager'
  | 'editor'
  | 'website_editor';

type UserStatus = 'active' | 'suspended';

interface StoredUser {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  assignedWebsiteIds: string[];
  status: UserStatus;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

interface WebsiteGroupRecord {
  id: string;
  name: string;
  description: string;
  accentColor: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

interface PpiDailyRowRecord {
  date: string;
  impressions: number;
  uniqueWins: number;
  validWindows: number;
  validMac: number;
  conversions: number;
}

interface PpiCountryRowRecord {
  code: string;
  name: string;
  clicks: number;
  sharePct: number;
}

interface PpiAnalyticsSnapshotRecord {
  publisherTag: string;
  publisherId: string;
  lastSyncedAt: string;
  windowsClicks: number;
  macClicks: number;
  lifetimeImpressions: number;
  lifetimeConversions: number;
  dailyRows: PpiDailyRowRecord[];
  topCountries: PpiCountryRowRecord[];
}

interface WebsiteRecord {
  id: string;
  name: string;
  domain: string;
  groupId: string;
  category: string;
  monetizationNetwork: string;
  status: 'active' | 'building' | 'paused' | 'sold';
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
  ppiAnalytics?: PpiAnalyticsSnapshotRecord;
  assignedUserIds: string[];
  gscClicks28d: number;
  gscImpressions28d: number;
  gscCtr28d: number;
  gscAvgPosition28d: number;
  gscLastSyncedAt: string;
  gscDailyMetrics: { date: string; clicks: number; impressions: number; ctr: number; position: number }[];
  gscTopQueries: { query: string; clicks: number; impressions: number; ctr: number; position: number }[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

interface CredentialRecord {
  id: string;
  websiteId: string;
  label: string;
  loginUrl: string;
  username: string;
  secretValue: string;
  notes: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

interface KhataSettingsRecord {
  id: string;
  title: string;
  currency: string;
  partnerAName: string;
  partnerASharePct: number;
  partnerBName: string;
  partnerBSharePct: number;
  defaultExchangeRate: number;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

interface IncomeRecord {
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
  createdAt: string;
  updatedAt: string;
}

interface ExpenseRecord {
  id: string;
  date: string;
  monthKey: string;
  websiteId: string;
  websiteName: string;
  category: string;
  description: string;
  amountPkr: number;
  paidBy: string;
  notes: string;
  recordedBy: string;
  createdAt: string;
  updatedAt: string;
}

interface WithdrawalRecord {
  id: string;
  date: string;
  monthKey: string;
  partner: string;
  amountPkr: number;
  method: string;
  notes: string;
  recordedBy: string;
  createdAt: string;
  updatedAt: string;
}

interface SubPartnerRecord {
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
  createdAt: string;
  updatedAt: string;
}

interface TaskRecord {
  id: string;
  websiteId: string;
  websiteName: string;
  title: string;
  description: string;
  category: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'todo' | 'in_progress' | 'review' | 'done';
  assigneeUid: string;
  assigneeName: string;
  dueDate: string;
  estimatedMinutes: number;
  loggedMinutes: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

interface TimeLogRecord {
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
  createdAt: string;
  updatedAt: string;
}

interface LocalDatabase {
  users: StoredUser[];
  websiteGroups: WebsiteGroupRecord[];
  websites: WebsiteRecord[];
  credentials: CredentialRecord[];
  khataSettings: KhataSettingsRecord;
  subPartners: SubPartnerRecord[];
  incomes: IncomeRecord[];
  expenses: ExpenseRecord[];
  withdrawals: WithdrawalRecord[];
  tasks: TaskRecord[];
  timeLogs: TimeLogRecord[];
}

interface AuthedRequest extends Request {
  currentUser?: StoredUser;
}

// ---------------------------------------------------------------------------
// Config & Local Persistent JSON Store
// ---------------------------------------------------------------------------
const PORT = Number(process.env.PORT || 3000);
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'gseveloper@gmail.com').trim().toLowerCase();
const ENV_ADMIN_PASSWORD = (process.env.ADMIN_PASSWORD || '').trim();
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'siteledger-db.json');

const DEFAULT_KHATA: KhataSettingsRecord = {
  id: 'default',
  title: 'Aoun & Sajjad — QashAds Partnership Khata',
  currency: 'PKR',
  partnerAName: 'Aoun',
  partnerASharePct: 50,
  partnerBName: 'Sajjad',
  partnerBSharePct: 50,
  defaultExchangeRate: 278,
  updatedBy: '',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

function createEmptyDb(): LocalDatabase {
  return {
    users: [],
    websiteGroups: [],
    websites: [],
    credentials: [],
    khataSettings: { ...DEFAULT_KHATA },
    subPartners: [],
    incomes: [],
    expenses: [],
    withdrawals: [],
    tasks: [],
    timeLogs: [],
  };
}

function hydrateWebsite(raw: Partial<WebsiteRecord>): WebsiteRecord {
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
    createdAt: String(raw.createdAt || new Date().toISOString()),
    updatedAt: String(raw.updatedAt || new Date().toISOString()),
  };
}

function loadDb(): LocalDatabase {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_FILE)) {
      const initial = createEmptyDb();
      saveDb(initial);
      return initial;
    }
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      websiteGroups: Array.isArray(parsed.websiteGroups) ? parsed.websiteGroups : [],
      websites: Array.isArray(parsed.websites) ? parsed.websites.map(hydrateWebsite) : [],
      credentials: Array.isArray(parsed.credentials) ? parsed.credentials : [],
      khataSettings: parsed.khataSettings || { ...DEFAULT_KHATA },
      subPartners: Array.isArray(parsed.subPartners) ? parsed.subPartners : [],
      incomes: Array.isArray(parsed.incomes) ? parsed.incomes : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      withdrawals: Array.isArray(parsed.withdrawals) ? parsed.withdrawals : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      timeLogs: Array.isArray(parsed.timeLogs) ? parsed.timeLogs : [],
    };
  } catch (err) {
    console.error('Failed to load local DB, initializing fresh store:', err);
    return createEmptyDb();
  }
}

function saveDb(data: LocalDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

let db: LocalDatabase = loadDb();

// ---------------------------------------------------------------------------
// Security Helpers (scrypt hashing, timing-safe comparison, HMAC tokens)
// ---------------------------------------------------------------------------
function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(plain: string, storedHash: string): boolean {
  if (storedHash.startsWith('pbkdf2:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 3) return false;
    const salt = Buffer.from(parts[1], 'hex');
    const expected = Buffer.from(parts[2], 'hex');
    if (salt.length === 0 || expected.length === 0) return false;
    const derived = crypto.pbkdf2Sync(plain, salt, 100000, 32, 'sha256');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(plain, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signSessionToken(uid: string): string {
  const payload = {
    uid,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  if (!timingSafeTextEqual(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
}

function clampStr(value: unknown, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

function clampNum(value: unknown, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function sanitizeIdList(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const safe = /^[a-zA-Z0-9_-]{1,128}$/;
  return Array.from(new Set(ids.map((x) => String(x)).filter((x) => safe.test(x)))).slice(0, 50);
}

function ensureDateStr(s: unknown): string {
  const str = String(s ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(str) ? str : new Date().toISOString().slice(0, 10);
}

function publicUser(u: StoredUser) {
  return {
    id: u.id,
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    role: u.role,
    assignedWebsiteIds: u.assignedWebsiteIds,
    status: u.status,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

function normalizeEmail(email: string): string {
  const trimmed = email.trim().toLowerCase();
  if (trimmed === 'gseveloper@gmail') return 'gseveloper@gmail.com';
  return trimmed;
}

function needsAdminSetup(): boolean {
  if (ENV_ADMIN_PASSWORD.length > 0) return false;
  return !db.users.some((u) => u.role === 'super_admin' && u.passwordHash.length > 0);
}

// ---------------------------------------------------------------------------
// RBAC Helpers
// ---------------------------------------------------------------------------
function isAdmin(u: StoredUser): boolean {
  return u.role === 'super_admin' || u.role === 'admin';
}

function hasFinance(u: StoredUser): boolean {
  return u.role === 'super_admin' || u.role === 'admin' || u.role === 'finance_manager';
}

function canAccessAllWebsites(u: StoredUser): boolean {
  return u.role === 'super_admin' || u.role === 'admin' || u.role === 'finance_manager' || u.role === 'editor';
}

function canAccessWebsite(u: StoredUser, websiteId: string): boolean {
  if (canAccessAllWebsites(u)) return true;
  return u.role === 'website_editor' && u.assignedWebsiteIds.includes(websiteId);
}

function canEditTasksOnWebsite(u: StoredUser, websiteId: string): boolean {
  if (u.role === 'super_admin' || u.role === 'admin' || u.role === 'editor') return true;
  return u.role === 'website_editor' && u.assignedWebsiteIds.includes(websiteId);
}

function safeHttpUrl(raw: unknown, maxLen = 400): string {
  const s = clampStr(raw, maxLen);
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  // Block javascript:, data:, vbscript:, etc.
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return '';
  return `https://${s}`;
}

function sanitizeWebsiteForUser(site: WebsiteRecord, user: StoredUser): WebsiteRecord {
  if (isAdmin(user)) return site;
  return {
    ...site,
    wpUsername: '',
    wpPassword: '',
    siteGmailPassword: '',
  };
}

function syncWebsiteEditorAssignments(siteId: string, assignedUserIds: string[]): void {
  const assignedSet = new Set(assignedUserIds);
  db.users.forEach((u) => {
    if (u.role !== 'website_editor') return;
    const hasSite = u.assignedWebsiteIds.includes(siteId);
    if (assignedSet.has(u.uid) && !hasSite) {
      u.assignedWebsiteIds = [...u.assignedWebsiteIds, siteId];
      u.updatedAt = new Date().toISOString();
    } else if (!assignedSet.has(u.uid) && hasSite) {
      u.assignedWebsiteIds = u.assignedWebsiteIds.filter((id) => id !== siteId);
      u.updatedAt = new Date().toISOString();
    }
  });
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const uid = verifySessionToken(token);
  if (!uid) {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  const user = db.users.find((u) => u.uid === uid);
  if (!user || user.status !== 'active') {
    res.status(403).json({ error: 'Account is not active.' });
    return;
  }
  req.currentUser = user;
  next();
}

// ---------------------------------------------------------------------------
// Express App & API Routes
// ---------------------------------------------------------------------------
async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Auth Status
  app.get('/api/auth/status', (_req, res) => {
    res.json({
      needsSetup: needsAdminSetup(),
      adminEmail: ADMIN_EMAIL,
      backend: 'node',
    });
  });

  // One-time First-Run Admin Password Setup (locks itself once claimed or when ADMIN_PASSWORD env is set)
  app.post('/api/auth/setup-admin', (req, res) => {
    if (!needsAdminSetup()) {
      res.status(403).json({ error: 'Super Admin password is already configured. Please sign in.' });
      return;
    }
    const email = normalizeEmail(clampStr(req.body?.email || ADMIN_EMAIL, 254));
    const displayName = clampStr(req.body?.displayName || 'Super Admin', 100);
    const password = String(req.body?.password || '');

    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Please enter a valid admin email.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const now = new Date().toISOString();
    const uid = makeId('usr');
    const adminUser: StoredUser = {
      id: uid,
      uid,
      email,
      displayName: displayName || 'Super Admin',
      role: 'super_admin',
      assignedWebsiteIds: [],
      status: 'active',
      passwordHash: hashPassword(password),
      createdAt: now,
      updatedAt: now,
    };

    db.users.push(adminUser);
    if (req.body?.localImport && typeof req.body.localImport === 'object') {
      mergeLocalImport(req.body.localImport as Record<string, unknown>, adminUser.uid);
    }
    saveDb(db);

    const token = signSessionToken(adminUser.uid);
    res.json({ token, user: publicUser(adminUser) });
  });

  // Login (Email + Password)
  app.post('/api/auth/login', (req, res) => {
    const email = normalizeEmail(clampStr(req.body?.email || '', 254));
    const password = String(req.body?.password || '');

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    // If ADMIN_PASSWORD is configured in environment secrets, it always overrides for ADMIN_EMAIL
    if (ENV_ADMIN_PASSWORD.length > 0 && email === ADMIN_EMAIL) {
      if (!timingSafeTextEqual(password, ENV_ADMIN_PASSWORD)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      let adminUser = db.users.find((u) => u.email === ADMIN_EMAIL);
      if (!adminUser) {
        const now = new Date().toISOString();
        const uid = makeId('usr');
        adminUser = {
          id: uid,
          uid,
          email: ADMIN_EMAIL,
          displayName: 'Super Admin',
          role: 'super_admin',
          assignedWebsiteIds: [],
          status: 'active',
          passwordHash: hashPassword(ENV_ADMIN_PASSWORD),
          createdAt: now,
          updatedAt: now,
        };
        db.users.push(adminUser);
        saveDb(db);
      }
      const token = signSessionToken(adminUser.uid);
      res.json({ token, user: publicUser(adminUser) });
      return;
    }

    const user = db.users.find((u) => u.email === email);
    if (!user || !verifyPasswordHash(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'This account is suspended. Contact your Super Admin.' });
      return;
    }

    const token = signSessionToken(user.uid);
    res.json({ token, user: publicUser(user) });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: publicUser(req.currentUser!) });
  });

  // Bootstrap all RBAC-scoped data in one fast local request
  app.get('/api/bootstrap', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const websites = canAccessAllWebsites(user)
      ? db.websites
      : db.websites.filter((w) => user.assignedWebsiteIds.includes(w.id));

    const allowedSiteIds = new Set(websites.map((w) => w.id));

    const tasks = canAccessAllWebsites(user)
      ? db.tasks
      : db.tasks.filter((t) => allowedSiteIds.has(t.websiteId));

    const timeLogs = canAccessAllWebsites(user)
      ? db.timeLogs
      : db.timeLogs.filter((l) => allowedSiteIds.has(l.websiteId) || l.userId === user.uid);

    const members = db.users.map((u) => ({
      id: u.uid,
      uid: u.uid,
      displayName: u.displayName,
      role: u.role,
      assignedWebsiteIds: u.assignedWebsiteIds,
      status: u.status,
      updatedAt: u.updatedAt,
    }));

    res.json({
      user: publicUser(user),
      websiteGroups: [...db.websiteGroups].sort((a, b) => a.name.localeCompare(b.name)),
      websites: [...websites]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((w) => sanitizeWebsiteForUser(w, user)),
      tasks: [...tasks].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      timeLogs: [...timeLogs].sort(
        (a, b) => b.workDate.localeCompare(a.workDate) || b.createdAt.localeCompare(a.createdAt),
      ),
      khataSettings: db.khataSettings,
      subPartners: hasFinance(user)
        ? [...db.subPartners].sort((a, b) => a.name.localeCompare(b.name))
        : [],
      incomes: hasFinance(user) ? [...db.incomes].sort((a, b) => b.date.localeCompare(a.date)) : [],
      expenses: hasFinance(user) ? [...db.expenses].sort((a, b) => b.date.localeCompare(a.date)) : [],
      withdrawals: hasFinance(user)
        ? [...db.withdrawals].sort((a, b) => b.date.localeCompare(a.date))
        : [],
      members,
      allUsers: isAdmin(user) ? db.users.map(publicUser) : [],
    });
  });

  // -------------------------------------------------------------------------
  // System Backup Export / Import (Admin Only)
  // -------------------------------------------------------------------------
  function mergeLocalImport(payload: Record<string, unknown>, actorUid: string) {
    const now = new Date().toISOString();
    const counts = { groups: 0, websites: 0, incomes: 0, expenses: 0, withdrawals: 0, tasks: 0, timeLogs: 0, users: 0 };

    if (payload.khataSettings && typeof payload.khataSettings === 'object') {
      const ks = payload.khataSettings as Record<string, unknown>;
      const shareA = clampNum(Math.round(Number(ks.partnerASharePct ?? 50)), 0, 100);
      db.khataSettings = {
        ...db.khataSettings,
        title: clampStr(ks.title || db.khataSettings.title, 120),
        currency: clampStr(ks.currency || 'PKR', 10),
        partnerAName: clampStr(ks.partnerAName || 'Aoun', 60),
        partnerASharePct: shareA,
        partnerBName: clampStr(ks.partnerBName || 'Sajjad', 60),
        partnerBSharePct: 100 - shareA,
        defaultExchangeRate: clampNum(ks.defaultExchangeRate || 278, 1, 100000),
        updatedBy: actorUid,
        updatedAt: now,
      };
    }

    const existingGroups = new Set(db.websiteGroups.map((g) => g.id));
    if (Array.isArray(payload.websiteGroups)) {
      for (const raw of payload.websiteGroups.slice(0, 200)) {
        if (!raw || typeof raw !== 'object') continue;
        const g = raw as Record<string, unknown>;
        const gid = clampStr(g.id, 128);
        if (!gid || existingGroups.has(gid)) continue;
        db.websiteGroups.push({
          id: gid,
          name: clampStr(g.name || 'Group', 80),
          description: clampStr(g.description, 300),
          accentColor: clampStr(g.accentColor || '#0f766e', 20),
          ownerId: actorUid,
          createdAt: String(g.createdAt || now),
          updatedAt: String(g.updatedAt || now),
        });
        existingGroups.add(gid);
        counts.groups += 1;
      }
    }

    const existingSites = new Set(db.websites.map((w) => w.id));
    if (Array.isArray(payload.websites)) {
      for (const raw of payload.websites.slice(0, 500)) {
        if (!raw || typeof raw !== 'object') continue;
        const w = hydrateWebsite(raw as Partial<WebsiteRecord>);
        const wid = clampStr(w.id, 128);
        if (!wid || existingSites.has(wid)) continue;
        w.id = wid;
        w.adTrackingUrl = safeHttpUrl(w.adTrackingUrl, 400);
        w.wpAdminUrl = safeHttpUrl(w.wpAdminUrl, 300);
        w.ppiStatsUrl = safeHttpUrl(w.ppiStatsUrl, 500);
        w.ppiScript = clampStr(w.ppiScript, 8000);
        db.websites.push(w);
        existingSites.add(wid);
        counts.websites += 1;
      }
    }

    const existingCreds = new Set(db.credentials.map((c) => c.id));
    if (Array.isArray(payload.credentials)) {
      for (const raw of payload.credentials.slice(0, 1000)) {
        if (!raw || typeof raw !== 'object') continue;
        const c = raw as Record<string, unknown>;
        const cid = clampStr(c.id, 128);
        if (!cid || existingCreds.has(cid)) continue;
        db.credentials.push({
          id: cid,
          websiteId: clampStr(c.websiteId, 128),
          label: clampStr(c.label, 80),
          loginUrl: safeHttpUrl(c.loginUrl, 300),
          username: clampStr(c.username, 180),
          secretValue: clampStr(c.secretValue, 300),
          notes: clampStr(c.notes, 500),
          updatedBy: actorUid,
          createdAt: String(c.createdAt || now),
          updatedAt: String(c.updatedAt || now),
        });
        existingCreds.add(cid);
      }
    }

    const existingSp = new Set(db.subPartners.map((p) => p.id));
    if (Array.isArray(payload.subPartners)) {
      for (const raw of payload.subPartners.slice(0, 200)) {
        if (!raw || typeof raw !== 'object') continue;
        const p = raw as Record<string, unknown>;
        const pid = clampStr(p.id, 128);
        if (!pid || existingSp.has(pid)) continue;
        db.subPartners.push({
          id: pid,
          name: clampStr(p.name, 80),
          email: normalizeEmail(clampStr(p.email, 254)),
          sharePct: clampNum(p.sharePct ?? 10, 1, 95),
          scope: p.scope === 'all_websites' ? 'all_websites' : 'specific_websites',
          websiteIds: sanitizeIdList(p.websiteIds),
          basis: p.basis === 'gross_revenue' ? 'gross_revenue' : 'net_profit',
          status: p.status === 'paused' ? 'paused' : 'active',
          notes: clampStr(p.notes, 500),
          createdBy: actorUid,
          createdAt: String(p.createdAt || now),
          updatedAt: String(p.updatedAt || now),
        });
        existingSp.add(pid);
      }
    }

    const existingInc = new Set(db.incomes.map((i) => i.id));
    if (Array.isArray(payload.incomes)) {
      for (const raw of payload.incomes.slice(0, 2000)) {
        if (!raw || typeof raw !== 'object') continue;
        const i = raw as Record<string, unknown>;
        const iid = clampStr(i.id, 128);
        if (!iid || existingInc.has(iid)) continue;
        const date = ensureDateStr(i.date);
        db.incomes.push({
          id: iid,
          date,
          monthKey: date.slice(0, 7),
          websiteId: clampStr(i.websiteId, 128),
          websiteName: clampStr(i.websiteName || 'General / QashAds Pool', 100),
          source: clampStr(i.source || 'QashAds', 60),
          amountUsd: clampNum(i.amountUsd, 0, 10_000_000),
          exchangeRate: clampNum(i.exchangeRate || 278, 1, 100_000),
          deductionPkr: clampNum(i.deductionPkr, 0, 1_000_000_000),
          netAmountPkr: clampNum(i.netAmountPkr, 0, 10_000_000_000),
          notes: clampStr(i.notes, 500),
          recordedBy: actorUid,
          createdAt: String(i.createdAt || now),
          updatedAt: String(i.updatedAt || now),
        });
        existingInc.add(iid);
        counts.incomes += 1;
      }
    }

    const existingExp = new Set(db.expenses.map((e) => e.id));
    if (Array.isArray(payload.expenses)) {
      for (const raw of payload.expenses.slice(0, 2000)) {
        if (!raw || typeof raw !== 'object') continue;
        const e = raw as Record<string, unknown>;
        const eid = clampStr(e.id, 128);
        if (!eid || existingExp.has(eid)) continue;
        const date = ensureDateStr(e.date);
        db.expenses.push({
          id: eid,
          date,
          monthKey: date.slice(0, 7),
          websiteId: clampStr(e.websiteId, 128),
          websiteName: clampStr(e.websiteName || 'Shared Operations', 100),
          category: clampStr(e.category || 'Other', 60),
          description: clampStr(e.description, 240),
          amountPkr: clampNum(e.amountPkr, 0, 10_000_000_000),
          paidBy: clampStr(e.paidBy || 'shared_pool', 128),
          notes: clampStr(e.notes, 500),
          recordedBy: actorUid,
          createdAt: String(e.createdAt || now),
          updatedAt: String(e.updatedAt || now),
        });
        existingExp.add(eid);
        counts.expenses += 1;
      }
    }

    const existingWdr = new Set(db.withdrawals.map((w) => w.id));
    if (Array.isArray(payload.withdrawals)) {
      for (const raw of payload.withdrawals.slice(0, 2000)) {
        if (!raw || typeof raw !== 'object') continue;
        const w = raw as Record<string, unknown>;
        const wid = clampStr(w.id, 128);
        if (!wid || existingWdr.has(wid)) continue;
        const date = ensureDateStr(w.date);
        db.withdrawals.push({
          id: wid,
          date,
          monthKey: date.slice(0, 7),
          partner: clampStr(w.partner || 'partner_a', 128),
          amountPkr: clampNum(w.amountPkr, 0, 10_000_000_000),
          method: clampStr(w.method || 'Bank Transfer', 60),
          notes: clampStr(w.notes, 500),
          recordedBy: actorUid,
          createdAt: String(w.createdAt || now),
          updatedAt: String(w.updatedAt || now),
        });
        existingWdr.add(wid);
        counts.withdrawals += 1;
      }
    }

    const existingTasks = new Set(db.tasks.map((t) => t.id));
    if (Array.isArray(payload.tasks)) {
      for (const raw of payload.tasks.slice(0, 3000)) {
        if (!raw || typeof raw !== 'object') continue;
        const t = raw as Record<string, unknown>;
        const tid = clampStr(t.id, 128);
        if (!tid || existingTasks.has(tid)) continue;
        db.tasks.push({
          id: tid,
          websiteId: clampStr(t.websiteId, 128),
          websiteName: clampStr(t.websiteName, 100),
          title: clampStr(t.title, 160),
          description: clampStr(t.description, 1500),
          category: clampStr(t.category || 'SEO', 40),
          priority: ['low', 'medium', 'high', 'urgent'].includes(String(t.priority))
            ? (t.priority as TaskRecord['priority'])
            : 'medium',
          status: ['todo', 'in_progress', 'review', 'done'].includes(String(t.status))
            ? (t.status as TaskRecord['status'])
            : 'todo',
          assigneeUid: clampStr(t.assigneeUid, 128),
          assigneeName: clampStr(t.assigneeName || 'Unassigned', 100),
          dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(t.dueDate || '')) ? String(t.dueDate) : '',
          estimatedMinutes: clampNum(t.estimatedMinutes, 0, 100_000),
          loggedMinutes: clampNum(t.loggedMinutes, 0, 1_000_000),
          createdBy: actorUid,
          createdAt: String(t.createdAt || now),
          updatedAt: String(t.updatedAt || now),
        });
        existingTasks.add(tid);
        counts.tasks += 1;
      }
    }

    const existingLogs = new Set(db.timeLogs.map((l) => l.id));
    if (Array.isArray(payload.timeLogs)) {
      for (const raw of payload.timeLogs.slice(0, 5000)) {
        if (!raw || typeof raw !== 'object') continue;
        const l = raw as Record<string, unknown>;
        const lid = clampStr(l.id, 128);
        if (!lid || existingLogs.has(lid)) continue;
        db.timeLogs.push({
          id: lid,
          websiteId: clampStr(l.websiteId, 128),
          websiteName: clampStr(l.websiteName, 100),
          taskId: clampStr(l.taskId, 128),
          taskTitle: clampStr(l.taskTitle, 160),
          userId: clampStr(l.userId || actorUid, 128),
          userName: clampStr(l.userName || 'Team Member', 100),
          workDate: ensureDateStr(l.workDate),
          durationMinutes: clampNum(l.durationMinutes || 1, 1, 1440),
          workCategory: clampStr(l.workCategory || 'General Work', 60),
          workSummary: clampStr(l.workSummary, 1000),
          startedAt: clampStr(l.startedAt, 40),
          endedAt: clampStr(l.endedAt, 40),
          createdAt: String(l.createdAt || now),
          updatedAt: String(l.updatedAt || now),
        });
        existingLogs.add(lid);
        counts.timeLogs += 1;
      }
    }

    const existingEmails = new Set(db.users.map((u) => u.email.toLowerCase()));
    if (Array.isArray(payload.users)) {
      for (const raw of payload.users.slice(0, 100)) {
        if (!raw || typeof raw !== 'object') continue;
        const u = raw as Record<string, unknown>;
        const email = normalizeEmail(clampStr(u.email, 254));
        const role = String(u.role || 'website_editor') as UserRole;
        const hash = String(u.passwordHash || '');
        if (!email || existingEmails.has(email) || role === 'super_admin' || !hash) continue;
        if (!['admin', 'finance_manager', 'editor', 'website_editor'].includes(role)) continue;
        const uid = clampStr(u.uid || makeId('usr'), 128);
        db.users.push({
          id: uid,
          uid,
          email,
          displayName: clampStr(u.displayName || email, 100),
          role,
          assignedWebsiteIds: role === 'website_editor' ? sanitizeIdList(u.assignedWebsiteIds) : [],
          status: u.status === 'suspended' ? 'suspended' : 'active',
          passwordHash: hash,
          createdAt: String(u.createdAt || now),
          updatedAt: String(u.updatedAt || now),
        });
        existingEmails.add(email);
        counts.users += 1;
      }
    }

    return counts;
  }

  app.get('/api/system/export', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!isAdmin(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    res.json({
      exportedAt: new Date().toISOString(),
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
    });
  });

  app.post('/api/system/import', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!isAdmin(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const imported = mergeLocalImport((req.body || {}) as Record<string, unknown>, user.uid);
    saveDb(db);
    res.json({ ok: true, imported });
  });

  // -------------------------------------------------------------------------
  // Website Groups
  // -------------------------------------------------------------------------
  app.post('/api/groups', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!isAdmin(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const name = clampStr(req.body?.name, 80);
    if (!name) {
      res.status(400).json({ error: 'Group name is required.' });
      return;
    }
    const now = new Date().toISOString();
    const record: WebsiteGroupRecord = {
      id: makeId('grp'),
      name,
      description: clampStr(req.body?.description, 300),
      accentColor: clampStr(req.body?.accentColor || '#0f766e', 20),
      ownerId: user.uid,
      createdAt: now,
      updatedAt: now,
    };
    db.websiteGroups.push(record);
    saveDb(db);
    res.json(record);
  });

  app.patch('/api/groups/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!isAdmin(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const group = db.websiteGroups.find((g) => g.id === req.params.id);
    if (!group) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    group.name = clampStr(req.body?.name || group.name, 80);
    group.description = clampStr(req.body?.description ?? group.description, 300);
    group.accentColor = clampStr(req.body?.accentColor || group.accentColor, 20);
    group.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json(group);
  });

  app.delete('/api/groups/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!isAdmin(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    db.websiteGroups = db.websiteGroups.filter((g) => g.id !== req.params.id);
    db.websites.forEach((w) => {
      if (w.groupId === req.params.id) w.groupId = '';
    });
    saveDb(db);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Websites & GSC Snapshots
  // -------------------------------------------------------------------------
  app.post('/api/websites', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!isAdmin(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const name = clampStr(req.body?.name, 100);
    const domain = clampStr(
      String(req.body?.domain || '')
        .replace(/^https?:\/\//i, '')
        .replace(/\/+$/, ''),
      180,
    );
    if (!name || !domain) {
      res.status(400).json({ error: 'Website name and domain are required.' });
      return;
    }
    const assignedUserIds = Array.isArray(req.body?.assignedUserIds)
      ? req.body.assignedUserIds.map((id: unknown) => clampStr(id, 128)).filter(Boolean).slice(0, 50)
      : [];
    const siteGmail = clampStr(
      String(req.body?.siteGmail || req.body?.gscEmail || '').toLowerCase(),
      254,
    );
    const gscEmail = clampStr(
      String(req.body?.gscEmail || siteGmail || '').toLowerCase(),
      254,
    );
    const now = new Date().toISOString();
    const record: WebsiteRecord = {
      id: makeId('site'),
      name,
      domain,
      groupId: clampStr(req.body?.groupId, 128),
      category: clampStr(req.body?.category || 'Content / Niche', 60),
      monetizationNetwork: clampStr(req.body?.monetizationNetwork || 'QashAds', 60),
      status: ['active', 'building', 'paused', 'sold'].includes(req.body?.status)
        ? req.body.status
        : 'active',
      gscEmail,
      gscPropertyUrl: clampStr(req.body?.gscPropertyUrl, 256),
      hostingProvider: clampStr(req.body?.hostingProvider, 100),
      domainRegistrar: clampStr(req.body?.domainRegistrar, 100),
      renewalDate: /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.renewalDate || ''))
        ? String(req.body.renewalDate)
        : '',
      monthlyTargetPkr: clampNum(req.body?.monthlyTargetPkr, 0, 1_000_000_000),
      notes: clampStr(req.body?.notes, 2000),
      wpAdminUrl: safeHttpUrl(req.body?.wpAdminUrl || (domain ? `https://${domain}/wp-admin` : ''), 300),
      wpUsername: clampStr(req.body?.wpUsername, 180),
      wpPassword: clampStr(req.body?.wpPassword, 300),
      siteGmail,
      siteGmailPassword: clampStr(req.body?.siteGmailPassword, 300),
      adTrackingUrl: safeHttpUrl(req.body?.adTrackingUrl, 400),
      ppiScript: clampStr(req.body?.ppiScript, 8000),
      ppiStatsUrl: safeHttpUrl(req.body?.ppiStatsUrl, 500),
      assignedUserIds,
      gscClicks28d: 0,
      gscImpressions28d: 0,
      gscCtr28d: 0,
      gscAvgPosition28d: 0,
      gscLastSyncedAt: '',
      gscDailyMetrics: [],
      gscTopQueries: [],
      createdBy: user.uid,
      createdAt: now,
      updatedAt: now,
    };
    db.websites.push(record);
    syncWebsiteEditorAssignments(record.id, assignedUserIds);
    saveDb(db);
    res.json(record);
  });

  app.patch('/api/websites/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!isAdmin(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const site = db.websites.find((w) => w.id === req.params.id);
    if (!site) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }
    site.name = clampStr(req.body?.name || site.name, 100);
    if (req.body?.domain) {
      site.domain = clampStr(
        String(req.body.domain)
          .replace(/^https?:\/\//i, '')
          .replace(/\/+$/, ''),
        180,
      );
    }
    site.groupId = clampStr(req.body?.groupId ?? site.groupId, 128);
    site.category = clampStr(req.body?.category ?? site.category, 60);
    site.monetizationNetwork = clampStr(req.body?.monetizationNetwork ?? site.monetizationNetwork, 60);
    if (['active', 'building', 'paused', 'sold'].includes(req.body?.status)) {
      site.status = req.body.status;
    }
    site.gscEmail = clampStr(String(req.body?.gscEmail ?? site.gscEmail).toLowerCase(), 254);
    site.gscPropertyUrl = clampStr(req.body?.gscPropertyUrl ?? site.gscPropertyUrl, 256);
    site.hostingProvider = clampStr(req.body?.hostingProvider ?? site.hostingProvider, 100);
    site.domainRegistrar = clampStr(req.body?.domainRegistrar ?? site.domainRegistrar, 100);
    const rd = String(req.body?.renewalDate ?? site.renewalDate);
    site.renewalDate = /^\d{4}-\d{2}-\d{2}$/.test(rd) ? rd : '';
    site.monthlyTargetPkr = clampNum(req.body?.monthlyTargetPkr ?? site.monthlyTargetPkr, 0, 1_000_000_000);
    site.notes = clampStr(req.body?.notes ?? site.notes, 2000);
    if (req.body?.wpAdminUrl !== undefined) {
      site.wpAdminUrl = safeHttpUrl(req.body.wpAdminUrl, 300);
    }
    if (req.body?.wpUsername !== undefined) {
      site.wpUsername = clampStr(req.body.wpUsername, 180);
    }
    if (req.body?.wpPassword !== undefined) {
      site.wpPassword = clampStr(req.body.wpPassword, 300);
    }
    if (req.body?.siteGmail !== undefined) {
      site.siteGmail = clampStr(String(req.body.siteGmail).toLowerCase(), 254);
      if (!site.gscEmail && site.siteGmail) site.gscEmail = site.siteGmail;
    }
    if (req.body?.siteGmailPassword !== undefined) {
      site.siteGmailPassword = clampStr(req.body.siteGmailPassword, 300);
    }
    if (req.body?.adTrackingUrl !== undefined) {
      site.adTrackingUrl = safeHttpUrl(req.body.adTrackingUrl, 400);
    }
    if (req.body?.ppiScript !== undefined) {
      site.ppiScript = clampStr(req.body.ppiScript, 8000);
    }
    if (req.body?.ppiStatsUrl !== undefined) {
      site.ppiStatsUrl = safeHttpUrl(req.body.ppiStatsUrl, 500);
    }
    if (Array.isArray(req.body?.assignedUserIds)) {
      site.assignedUserIds = req.body.assignedUserIds
        .map((id: unknown) => clampStr(id, 128))
        .filter(Boolean)
        .slice(0, 50);
      syncWebsiteEditorAssignments(site.id, site.assignedUserIds);
    }
    site.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json(site);
  });

  app.patch('/api/websites/:id/ppi-analytics', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const site = db.websites.find((w) => w.id === req.params.id);
    if (!site) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }
    if (!canEditTasksOnWebsite(user, site.id)) {
      res.status(403).json({ error: 'No permission to update PPI analytics for this site.' });
      return;
    }
    if (req.body?.ppiScript !== undefined && isAdmin(user)) {
      site.ppiScript = clampStr(req.body.ppiScript, 8000);
    }
    if (req.body?.ppiStatsUrl !== undefined) {
      site.ppiStatsUrl = safeHttpUrl(req.body.ppiStatsUrl, 500);
    }
    if (req.body?.ppiAnalytics && typeof req.body.ppiAnalytics === 'object') {
      const a = req.body.ppiAnalytics as Record<string, unknown>;
      const dailyRows: PpiDailyRowRecord[] = Array.isArray(a.dailyRows)
        ? a.dailyRows.slice(0, 90).map((r: Record<string, unknown>) => ({
            date: /^\d{4}-\d{2}-\d{2}$/.test(String(r?.date || ''))
              ? String(r.date)
              : new Date().toISOString().slice(0, 10),
            impressions: clampNum(r?.impressions, 0, 1_000_000_000),
            uniqueWins: clampNum(r?.uniqueWins, 0, 1_000_000_000),
            validWindows: clampNum(r?.validWindows, 0, 1_000_000_000),
            validMac: clampNum(r?.validMac, 0, 1_000_000_000),
            conversions: clampNum(r?.conversions, 0, 1_000_000_000),
          }))
        : [];
      const topCountries: PpiCountryRowRecord[] = Array.isArray(a.topCountries)
        ? a.topCountries.slice(0, 30).map((c: Record<string, unknown>) => ({
            code: clampStr(c?.code, 6).toUpperCase() || 'XX',
            name: clampStr(c?.name, 80) || 'Unknown',
            clicks: clampNum(c?.clicks, 0, 1_000_000_000),
            sharePct: clampNum(c?.sharePct, 0, 100),
          }))
        : [];
      site.ppiAnalytics = {
        publisherTag: clampStr(a.publisherTag, 60),
        publisherId: clampStr(a.publisherId, 80),
        lastSyncedAt: clampStr(a.lastSyncedAt || new Date().toISOString(), 40),
        windowsClicks: clampNum(a.windowsClicks, 0, 1_000_000_000),
        macClicks: clampNum(a.macClicks, 0, 1_000_000_000),
        lifetimeImpressions: clampNum(a.lifetimeImpressions, 0, 10_000_000_000),
        lifetimeConversions: clampNum(a.lifetimeConversions, 0, 1_000_000_000),
        dailyRows,
        topCountries,
      };
    }
    site.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json(sanitizeWebsiteForUser(site, user));
  });

  // Public write-only telemetry beacon for websites running SiteLedger's combined PPI tracker
  app.options('/api/track/ppi', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.status(204).end();
  });

  app.post('/api/track/ppi', (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const siteId = clampStr(req.body?.siteId, 128);
    const event = clampStr(req.body?.event, 20);
    if (!siteId || !['impression', 'click', 'conversion'].includes(event)) {
      res.status(400).json({ ok: false });
      return;
    }
    const site = db.websites.find((w) => w.id === siteId);
    if (!site) {
      res.status(404).json({ ok: false });
      return;
    }
    const ua = String(req.headers['user-agent'] || '').toLowerCase();
    const osHint = clampStr(req.body?.os, 20).toLowerCase();
    const isMac = osHint === 'mac' || (!osHint && (ua.includes('macintosh') || ua.includes('mac os')));
    const isWin = osHint === 'windows' || (!osHint && ua.includes('windows'));

    const rawCountry = clampStr(
      req.headers['cf-ipcountry'] || req.headers['x-vercel-ip-country'] || req.body?.country || '',
      6,
    ).toUpperCase();
    const countryCode = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : '';

    const today = new Date().toISOString().slice(0, 10);
    if (!site.ppiAnalytics) {
      site.ppiAnalytics = {
        publisherTag: '',
        publisherId: site.id.slice(-8),
        lastSyncedAt: new Date().toISOString(),
        windowsClicks: 0,
        macClicks: 0,
        lifetimeImpressions: 0,
        lifetimeConversions: 0,
        dailyRows: [],
        topCountries: [],
      };
    }

    const stats = site.ppiAnalytics;
    let day = stats.dailyRows.find((r) => r.date === today);
    if (!day) {
      day = { date: today, impressions: 0, uniqueWins: 0, validWindows: 0, validMac: 0, conversions: 0 };
      stats.dailyRows.unshift(day);
      stats.dailyRows = stats.dailyRows.slice(0, 90);
    }

    if (event === 'impression') {
      day.impressions += 1;
      stats.lifetimeImpressions += 1;
    } else if (event === 'click') {
      if (isMac) {
        day.validMac += 1;
        stats.macClicks += 1;
      } else if (isWin) {
        day.validWindows += 1;
        day.uniqueWins += 1;
        stats.windowsClicks += 1;
      } else {
        day.uniqueWins += 1;
      }
      if (countryCode) {
        let cRow = stats.topCountries.find((c) => c.code === countryCode);
        if (!cRow) {
          cRow = { code: countryCode, name: countryCode, clicks: 0, sharePct: 0 };
          stats.topCountries.push(cRow);
        }
        cRow.clicks += 1;
        const totalCountryClicks = stats.topCountries.reduce((s, c) => s + c.clicks, 0);
        stats.topCountries.forEach((c) => {
          c.sharePct = totalCountryClicks > 0 ? Number(((c.clicks / totalCountryClicks) * 100).toFixed(1)) : 0;
        });
        stats.topCountries.sort((a, b) => b.clicks - a.clicks);
        stats.topCountries = stats.topCountries.slice(0, 20);
      }
    } else if (event === 'conversion') {
      day.conversions += 1;
      stats.lifetimeConversions += 1;
    }

    stats.lastSyncedAt = new Date().toISOString();
    saveDb(db);
    res.json({ ok: true });
  });

  app.patch('/api/websites/:id/gsc', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const site = db.websites.find((w) => w.id === req.params.id);
    if (!site) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }
    if (!canEditTasksOnWebsite(user, site.id)) {
      res.status(403).json({ error: 'No permission to update Search Console data for this site.' });
      return;
    }
    site.gscEmail = clampStr(String(req.body?.gscEmail ?? site.gscEmail).toLowerCase(), 254);
    site.gscPropertyUrl = clampStr(req.body?.gscPropertyUrl ?? site.gscPropertyUrl, 256);
    site.gscClicks28d = clampNum(req.body?.gscClicks28d, 0, 1_000_000_000);
    site.gscImpressions28d = clampNum(req.body?.gscImpressions28d, 0, 10_000_000_000);
    site.gscCtr28d = clampNum(req.body?.gscCtr28d, 0, 100);
    site.gscAvgPosition28d = clampNum(req.body?.gscAvgPosition28d, 0, 1000);
    site.gscLastSyncedAt = clampStr(req.body?.gscLastSyncedAt || new Date().toISOString(), 40);
    if (Array.isArray(req.body?.gscDailyMetrics)) {
      site.gscDailyMetrics = req.body.gscDailyMetrics.slice(0, 90);
    }
    if (Array.isArray(req.body?.gscTopQueries)) {
      site.gscTopQueries = req.body.gscTopQueries.slice(0, 25);
    }
    site.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json(sanitizeWebsiteForUser(site, user));
  });

  app.delete('/api/websites/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!isAdmin(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    db.websites = db.websites.filter((w) => w.id !== req.params.id);
    db.credentials = db.credentials.filter((c) => c.websiteId !== req.params.id);
    db.users.forEach((u) => {
      u.assignedWebsiteIds = u.assignedWebsiteIds.filter((id) => id !== req.params.id);
    });
    db.subPartners.forEach((sp) => {
      sp.websiteIds = sp.websiteIds.filter((id) => id !== req.params.id);
    });
    saveDb(db);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Admin-Only Credential Vault
  // -------------------------------------------------------------------------
  app.get('/api/websites/:id/credentials', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!isAdmin(user)) {
      res.status(403).json({ error: 'Credential vault is restricted to Admin roles.' });
      return;
    }
    const items = db.credentials.filter((c) => c.websiteId === req.params.id);
    res.json(items);
  });

  app.post('/api/websites/:id/credentials', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!isAdmin(user)) {
      res.status(403).json({ error: 'Credential vault is restricted to Admin roles.' });
      return;
    }
    const site = db.websites.find((w) => w.id === req.params.id);
    if (!site) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }
    const label = clampStr(req.body?.label, 80);
    const username = clampStr(req.body?.username, 180);
    const secretValue = clampStr(req.body?.secretValue, 300);
    if (!label || !username || !secretValue) {
      res.status(400).json({ error: 'Label, username, and password are required.' });
      return;
    }
    const now = new Date().toISOString();
    const record: CredentialRecord = {
      id: makeId('cred'),
      websiteId: site.id,
      label,
      loginUrl: clampStr(req.body?.loginUrl, 300),
      username,
      secretValue,
      notes: clampStr(req.body?.notes, 500),
      updatedBy: user.uid,
      createdAt: now,
      updatedAt: now,
    };
    db.credentials.push(record);
    saveDb(db);
    res.json(record);
  });

  app.delete('/api/websites/:id/credentials/:credId', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!isAdmin(user)) {
      res.status(403).json({ error: 'Credential vault is restricted to Admin roles.' });
      return;
    }
    db.credentials = db.credentials.filter(
      (c) => !(c.websiteId === req.params.id && c.id === req.params.credId),
    );
    saveDb(db);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Partnership Khata & Earnings Ledger (Admin & Finance Manager Only)
  // -------------------------------------------------------------------------
  app.put('/api/khata/settings', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!hasFinance(user)) {
      res.status(403).json({ error: 'Finance access required.' });
      return;
    }
    const shareA = clampNum(Math.round(Number(req.body?.partnerASharePct ?? 50)), 0, 100);
    const now = new Date().toISOString();
    db.khataSettings = {
      ...db.khataSettings,
      title: clampStr(req.body?.title || DEFAULT_KHATA.title, 120),
      currency: clampStr(req.body?.currency || 'PKR', 10),
      partnerAName: clampStr(req.body?.partnerAName || 'Aoun', 60),
      partnerASharePct: shareA,
      partnerBName: clampStr(req.body?.partnerBName || 'Sajjad', 60),
      partnerBSharePct: 100 - shareA,
      defaultExchangeRate: clampNum(req.body?.defaultExchangeRate || 278, 1, 100000),
      updatedBy: user.uid,
      updatedAt: now,
    };
    saveDb(db);
    res.json(db.khataSettings);
  });

  app.post('/api/khata/baseline', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!hasFinance(user)) {
      res.status(403).json({ error: 'Finance access required.' });
      return;
    }
    const now = new Date().toISOString();
    db.khataSettings = {
      ...DEFAULT_KHATA,
      updatedBy: user.uid,
      createdAt: now,
      updatedAt: now,
    };
    db.expenses.push({
      id: makeId('exp'),
      date: '2026-11-01',
      monthKey: '2026-11',
      websiteId: '',
      websiteName: 'Shared Operations',
      category: 'Domain Renewal',
      description: 'Initial QashAds Shared Expense (Imported from Khata Sheet)',
      amountPkr: 1979,
      paidBy: 'partner_b',
      notes: 'Matches baseline sheet entry paid out-of-pocket by Sajjad (PKR 1,979).',
      recordedBy: user.uid,
      createdAt: now,
      updatedAt: now,
    });
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/incomes', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!hasFinance(user)) {
      res.status(403).json({ error: 'Finance access required.' });
      return;
    }
    const date = ensureDateStr(req.body?.date);
    const now = new Date().toISOString();
    const record: IncomeRecord = {
      id: makeId('inc'),
      date,
      monthKey: date.slice(0, 7),
      websiteId: clampStr(req.body?.websiteId, 128),
      websiteName: clampStr(req.body?.websiteName || 'General / QashAds Pool', 100),
      source: clampStr(req.body?.source || 'QashAds', 60),
      amountUsd: clampNum(req.body?.amountUsd, 0, 10_000_000),
      exchangeRate: clampNum(req.body?.exchangeRate || 278, 1, 100_000),
      deductionPkr: clampNum(req.body?.deductionPkr, 0, 1_000_000_000),
      netAmountPkr: clampNum(req.body?.netAmountPkr, 0, 10_000_000_000),
      notes: clampStr(req.body?.notes, 500),
      recordedBy: user.uid,
      createdAt: now,
      updatedAt: now,
    };
    db.incomes.push(record);
    saveDb(db);
    res.json(record);
  });

  app.delete('/api/incomes/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!hasFinance(user)) {
      res.status(403).json({ error: 'Finance access required.' });
      return;
    }
    db.incomes = db.incomes.filter((i) => i.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/expenses', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!hasFinance(user)) {
      res.status(403).json({ error: 'Finance access required.' });
      return;
    }
    const date = ensureDateStr(req.body?.date);
    const now = new Date().toISOString();
    const rawPaidBy = clampStr(req.body?.paidBy || 'shared_pool', 128);
    const validPaidBy =
      rawPaidBy === 'shared_pool' ||
      rawPaidBy === 'partner_a' ||
      rawPaidBy === 'partner_b' ||
      db.subPartners.some((p) => p.id === rawPaidBy);
    const paidBy = validPaidBy ? rawPaidBy : 'shared_pool';
    const record: ExpenseRecord = {
      id: makeId('exp'),
      date,
      monthKey: date.slice(0, 7),
      websiteId: clampStr(req.body?.websiteId, 128),
      websiteName: clampStr(req.body?.websiteName || 'Shared Operations', 100),
      category: clampStr(req.body?.category || 'Other', 60),
      description: clampStr(req.body?.description, 240),
      amountPkr: clampNum(req.body?.amountPkr, 1, 10_000_000_000),
      paidBy,
      notes: clampStr(req.body?.notes, 500),
      recordedBy: user.uid,
      createdAt: now,
      updatedAt: now,
    };
    db.expenses.push(record);
    saveDb(db);
    res.json(record);
  });

  app.delete('/api/expenses/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!hasFinance(user)) {
      res.status(403).json({ error: 'Finance access required.' });
      return;
    }
    db.expenses = db.expenses.filter((e) => e.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/withdrawals', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!hasFinance(user)) {
      res.status(403).json({ error: 'Finance access required.' });
      return;
    }
    const date = ensureDateStr(req.body?.date);
    const now = new Date().toISOString();
    const rawPartner = clampStr(req.body?.partner || 'partner_a', 128);
    const validPartner =
      rawPartner === 'partner_a' ||
      rawPartner === 'partner_b' ||
      db.subPartners.some((p) => p.id === rawPartner);
    const partner = validPartner ? rawPartner : 'partner_a';
    const record: WithdrawalRecord = {
      id: makeId('wdr'),
      date,
      monthKey: date.slice(0, 7),
      partner,
      amountPkr: clampNum(req.body?.amountPkr, 1, 10_000_000_000),
      method: clampStr(req.body?.method || 'Bank Transfer', 60),
      notes: clampStr(req.body?.notes, 500),
      recordedBy: user.uid,
      createdAt: now,
      updatedAt: now,
    };
    db.withdrawals.push(record);
    saveDb(db);
    res.json(record);
  });

  app.delete('/api/withdrawals/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!hasFinance(user)) {
      res.status(403).json({ error: 'Finance access required.' });
      return;
    }
    db.withdrawals = db.withdrawals.filter((w) => w.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  // Khata Sub-Partners / Site-Managing Partners (deducted from Core Aoun & Sajjad 50/50 Pool)
  app.post('/api/khata/sub-partners', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!hasFinance(user)) {
      res.status(403).json({ error: 'Finance access required.' });
      return;
    }
    const name = clampStr(req.body?.name, 80);
    if (!name) {
      res.status(400).json({ error: 'Partner name is required.' });
      return;
    }
    const sharePct = clampNum(req.body?.sharePct, 1, 95);
    const scope = req.body?.scope === 'all_websites' ? 'all_websites' : 'specific_websites';
    const websiteIds =
      scope === 'specific_websites' && Array.isArray(req.body?.websiteIds)
        ? req.body.websiteIds.map((id: unknown) => clampStr(id, 128)).filter(Boolean).slice(0, 100)
        : [];
    const basis = req.body?.basis === 'gross_revenue' ? 'gross_revenue' : 'net_profit';
    const now = new Date().toISOString();
    const record: SubPartnerRecord = {
      id: makeId('sp'),
      name,
      email: clampStr(String(req.body?.email || '').toLowerCase(), 254),
      sharePct,
      scope,
      websiteIds,
      basis,
      status: req.body?.status === 'paused' ? 'paused' : 'active',
      notes: clampStr(req.body?.notes, 500),
      createdBy: user.uid,
      createdAt: now,
      updatedAt: now,
    };
    db.subPartners.push(record);
    saveDb(db);
    res.json(record);
  });

  app.patch('/api/khata/sub-partners/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!hasFinance(user)) {
      res.status(403).json({ error: 'Finance access required.' });
      return;
    }
    const partner = db.subPartners.find((p) => p.id === req.params.id);
    if (!partner) {
      res.status(404).json({ error: 'Sub-partner not found.' });
      return;
    }
    partner.name = clampStr(req.body?.name || partner.name, 80);
    if (req.body?.email !== undefined) {
      partner.email = clampStr(String(req.body.email).toLowerCase(), 254);
    }
    if (req.body?.sharePct !== undefined) {
      partner.sharePct = clampNum(req.body.sharePct, 1, 95);
    }
    if (req.body?.scope === 'all_websites' || req.body?.scope === 'specific_websites') {
      partner.scope = req.body.scope;
    }
    if (Array.isArray(req.body?.websiteIds)) {
      partner.websiteIds =
        partner.scope === 'specific_websites'
          ? req.body.websiteIds.map((id: unknown) => clampStr(id, 128)).filter(Boolean).slice(0, 100)
          : [];
    }
    if (req.body?.basis === 'gross_revenue' || req.body?.basis === 'net_profit') {
      partner.basis = req.body.basis;
    }
    if (req.body?.status === 'active' || req.body?.status === 'paused') {
      partner.status = req.body.status;
    }
    if (req.body?.notes !== undefined) {
      partner.notes = clampStr(req.body.notes, 500);
    }
    partner.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json(partner);
  });

  app.delete('/api/khata/sub-partners/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!hasFinance(user)) {
      res.status(403).json({ error: 'Finance access required.' });
      return;
    }
    db.subPartners = db.subPartners.filter((p) => p.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Tasks
  // -------------------------------------------------------------------------
  app.post('/api/tasks', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const websiteId = clampStr(req.body?.websiteId, 128);
    const site = db.websites.find((w) => w.id === websiteId);
    if (!site) {
      res.status(400).json({ error: 'Valid website is required.' });
      return;
    }
    if (!canEditTasksOnWebsite(user, site.id)) {
      res.status(403).json({ error: 'Not authorized to create tasks for this website.' });
      return;
    }
    const title = clampStr(req.body?.title, 160);
    if (!title) {
      res.status(400).json({ error: 'Task title is required.' });
      return;
    }
    const now = new Date().toISOString();
    const record: TaskRecord = {
      id: makeId('tsk'),
      websiteId: site.id,
      websiteName: site.name,
      title,
      description: clampStr(req.body?.description, 1500),
      category: clampStr(req.body?.category || 'SEO', 40),
      priority: ['low', 'medium', 'high', 'urgent'].includes(req.body?.priority)
        ? req.body.priority
        : 'medium',
      status: ['todo', 'in_progress', 'review', 'done'].includes(req.body?.status)
        ? req.body.status
        : 'todo',
      assigneeUid: clampStr(req.body?.assigneeUid, 128),
      assigneeName: clampStr(req.body?.assigneeName || 'Unassigned', 100),
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.dueDate || ''))
        ? String(req.body.dueDate)
        : '',
      estimatedMinutes: clampNum(req.body?.estimatedMinutes, 0, 100_000),
      loggedMinutes: 0,
      createdBy: user.uid,
      createdAt: now,
      updatedAt: now,
    };
    db.tasks.push(record);
    saveDb(db);
    res.json(record);
  });

  app.patch('/api/tasks/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const task = db.tasks.find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    if (!canEditTasksOnWebsite(user, task.websiteId)) {
      res.status(403).json({ error: 'Not authorized to update this task.' });
      return;
    }
    if (task.status === 'done' && !isAdmin(user)) {
      res.status(403).json({ error: 'Completed tasks can only be modified by an Admin.' });
      return;
    }
    if (req.body?.title !== undefined) task.title = clampStr(req.body.title, 160);
    if (req.body?.description !== undefined) task.description = clampStr(req.body.description, 1500);
    if (req.body?.category !== undefined) task.category = clampStr(req.body.category, 40);
    if (['low', 'medium', 'high', 'urgent'].includes(req.body?.priority)) {
      task.priority = req.body.priority;
    }
    if (['todo', 'in_progress', 'review', 'done'].includes(req.body?.status)) {
      task.status = req.body.status;
    }
    if (req.body?.assigneeUid !== undefined) task.assigneeUid = clampStr(req.body.assigneeUid, 128);
    if (req.body?.assigneeName !== undefined) task.assigneeName = clampStr(req.body.assigneeName, 100);
    if (req.body?.dueDate !== undefined) {
      const d = String(req.body.dueDate);
      task.dueDate = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
    }
    if (req.body?.estimatedMinutes !== undefined) {
      task.estimatedMinutes = clampNum(req.body.estimatedMinutes, 0, 100_000);
    }
    if (req.body?.loggedMinutes !== undefined) {
      task.loggedMinutes = clampNum(req.body.loggedMinutes, 0, 1_000_000);
    }
    task.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json(task);
  });

  app.delete('/api/tasks/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!isAdmin(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    db.tasks = db.tasks.filter((t) => t.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Time Logs
  // -------------------------------------------------------------------------
  app.post('/api/time-logs', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const websiteId = clampStr(req.body?.websiteId, 128);
    const site = db.websites.find((w) => w.id === websiteId);
    if (!site) {
      res.status(400).json({ error: 'Valid website is required.' });
      return;
    }
    if (!canAccessWebsite(user, site.id)) {
      res.status(403).json({ error: 'Not authorized to log time on this website.' });
      return;
    }
    const durationMinutes = clampNum(Math.round(Number(req.body?.durationMinutes || 1)), 1, 1440);
    const taskId = clampStr(req.body?.taskId, 128);
    const linkedTask = taskId ? db.tasks.find((t) => t.id === taskId) : undefined;
    const now = new Date().toISOString();

    const record: TimeLogRecord = {
      id: makeId('tlog'),
      websiteId: site.id,
      websiteName: site.name,
      taskId: linkedTask?.id || '',
      taskTitle: linkedTask?.title || '',
      userId: user.uid,
      userName: user.displayName,
      workDate: ensureDateStr(req.body?.workDate),
      durationMinutes,
      workCategory: clampStr(req.body?.workCategory || 'General Work', 60),
      workSummary: clampStr(req.body?.workSummary || `Worked on ${site.name}`, 1000),
      startedAt: clampStr(req.body?.startedAt, 40),
      endedAt: clampStr(req.body?.endedAt, 40),
      createdAt: now,
      updatedAt: now,
    };

    db.timeLogs.push(record);
    if (linkedTask && linkedTask.status !== 'done') {
      linkedTask.loggedMinutes = clampNum(linkedTask.loggedMinutes + durationMinutes, 0, 1_000_000);
      linkedTask.updatedAt = now;
    }
    saveDb(db);
    res.json(record);
  });

  app.delete('/api/time-logs/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const log = db.timeLogs.find((l) => l.id === req.params.id);
    if (!log) {
      res.status(404).json({ error: 'Time log not found.' });
      return;
    }
    if (!isAdmin(user) && log.userId !== user.uid) {
      res.status(403).json({ error: 'Cannot delete another user’s time log.' });
      return;
    }
    db.timeLogs = db.timeLogs.filter((l) => l.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Team & Role Management (Admin Creates Direct Local Accounts — No Google/Signup Needed)
  // -------------------------------------------------------------------------
  app.post('/api/users', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.currentUser!;
    if (!isAdmin(actor)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const email = normalizeEmail(clampStr(req.body?.email || '', 254));
    const displayName = clampStr(req.body?.displayName || '', 100);
    const password = String(req.body?.password || '');
    const requestedRole = String(req.body?.role || 'website_editor') as UserRole;

    if (!email || !email.includes('@') || !displayName) {
      res.status(400).json({ error: 'Name and valid email are required.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    if (!['admin', 'finance_manager', 'editor', 'website_editor'].includes(requestedRole)) {
      res.status(400).json({ error: 'Invalid role selected.' });
      return;
    }
    if (db.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'A team member with this email already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const uid = makeId('usr');
    const created: StoredUser = {
      id: uid,
      uid,
      email,
      displayName,
      role: requestedRole,
      assignedWebsiteIds:
        requestedRole === 'website_editor' ? sanitizeIdList(req.body?.assignedWebsiteIds) : [],
      status: 'active',
      passwordHash: hashPassword(password),
      createdAt: now,
      updatedAt: now,
    };

    db.users.push(created);
    saveDb(db);
    res.json(publicUser(created));
  });

  app.patch('/api/users/:uid', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.currentUser!;
    if (!isAdmin(actor)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const target = db.users.find((u) => u.uid === req.params.uid);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (target.role === 'super_admin' && actor.role !== 'super_admin') {
      res.status(403).json({ error: 'Only Super Admin can edit another Super Admin.' });
      return;
    }
    if (req.body?.displayName) {
      target.displayName = clampStr(req.body.displayName, 100);
    }
    if (req.body?.role && ['super_admin', 'admin', 'finance_manager', 'editor', 'website_editor'].includes(req.body.role)) {
      if (req.body.role === 'super_admin' && actor.role !== 'super_admin') {
        res.status(403).json({ error: 'Only Super Admin can grant Super Admin role.' });
        return;
      }
      target.role = req.body.role;
    }
    if (req.body?.status && ['active', 'suspended'].includes(req.body.status)) {
      if (target.uid === actor.uid && req.body.status === 'suspended') {
        res.status(400).json({ error: 'You cannot suspend your own account.' });
        return;
      }
      target.status = req.body.status;
    }
    if (req.body?.assignedWebsiteIds !== undefined) {
      target.assignedWebsiteIds =
        target.role === 'website_editor' ? sanitizeIdList(req.body.assignedWebsiteIds) : [];
    }
    if (typeof req.body?.newPassword === 'string' && req.body.newPassword.length >= 6) {
      target.passwordHash = hashPassword(req.body.newPassword);
    }
    target.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json(publicUser(target));
  });

  app.delete('/api/users/:uid', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.currentUser!;
    if (actor.role !== 'super_admin') {
      res.status(403).json({ error: 'Only Super Admin can remove user accounts.' });
      return;
    }
    if (req.params.uid === actor.uid) {
      res.status(400).json({ error: 'Cannot delete your own Super Admin account.' });
      return;
    }
    db.users = db.users.filter((u) => u.uid !== req.params.uid);
    saveDb(db);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Vite Dev Middleware / Static Production Assets
  // -------------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SiteLedger ERP local server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
