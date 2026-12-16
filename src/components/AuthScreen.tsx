import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Globe2,
  KeyRound,
  Layers,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  clearBrowserLocalBackupPayload,
  getBrowserLocalBackupPayload,
} from '../lib/localFallbackApi';

export function AuthScreen() {
  const {
    needsSetup,
    backendMode,
    defaultAdminEmail,
    isBusy,
    authError,
    setupAdmin,
    login,
    clearError,
  } = useAuth();

  const [email, setEmail] = useState(defaultAdminEmail);
  const [displayName, setDisplayName] = useState('Super Admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [importBrowserData, setImportBrowserData] = useState(true);
  const [browserBackup] = useState<Record<string, unknown> | null>(() =>
    getBrowserLocalBackupPayload(),
  );

  useEffect(() => {
    if (defaultAdminEmail) {
      setEmail(defaultAdminEmail);
    }
  }, [defaultAdminEmail]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearError();

    if (!email.trim()) {
      setLocalError('Please enter your email address.');
      return;
    }

    if (needsSetup) {
      if (password.length < 6) {
        setLocalError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
      try {
        const payloadToImport =
          backendMode !== 'browser' && importBrowserData ? browserBackup : null;
        await setupAdmin(email, displayName, password, payloadToImport);
        if (payloadToImport) {
          clearBrowserLocalBackupPayload();
        }
      } catch {
        // Error surfaced in authError
      }
      return;
    }

    if (!password) {
      setLocalError('Please enter your password.');
      return;
    }

    try {
      await login(email, password);
    } catch {
      // Error surfaced in authError
    }
  };

  const displayedError = localError || authError;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        {/* Left brand panel */}
        <div className="lg:col-span-5 bg-slate-900 dark:bg-slate-950 text-white p-7 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-teal-600 flex items-center justify-center">
                <Layers className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="font-semibold text-base tracking-tight">SiteLedger ERP</div>
                <div className="text-[11px] text-slate-400">Local Website Portfolio OS</div>
              </div>
            </div>

            <h1 className="mt-8 text-2xl font-semibold tracking-tight leading-snug">
              Websites, Khata &amp; Time — Hosted Locally
            </h1>
            <p className="mt-3 text-sm text-slate-400 leading-relaxed">
              Manage website groups, multi-Gmail Search Console traffic, Aoun &amp; Sajjad Partnership
              Khata, tasks, work logs, and team roles on your own local server.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-800 space-y-3 text-xs text-slate-300">
            <div className="flex items-center gap-2.5">
              <Globe2 className="w-4 h-4 text-teal-400 shrink-0" />
              <span>Multi-Gmail Search Console CSV &amp; live sync</span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-teal-400 shrink-0" />
              <span>Encrypted Admin credential vault &amp; local JSON database</span>
            </div>
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-4 h-4 text-teal-400 shrink-0" />
              <span>Direct Admin login — no Google sign-in or cloud dependency</span>
            </div>
          </div>
        </div>

        {/* Right form panel */}
        <div className="lg:col-span-7 p-7 sm:p-9 flex flex-col justify-center">
          <div className="mb-6">
            <div className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
              {needsSetup ? 'First-Time Local Setup' : 'Workspace Sign In'}
            </div>
            <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
              {needsSetup ? 'Set Super Admin Password' : 'Sign in to SiteLedger ERP'}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {needsSetup
                ? 'Choose the password for your Super Admin account. It is hashed and saved locally on this server.'
                : 'Enter your email and password. Team member accounts are created inside Team & Roles by Admin.'}
            </p>
          </div>

          {displayedError && (
            <div className="mb-5 flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{displayedError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {needsSetup && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Admin Display Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Super Admin"
                    className="w-full h-11 pl-10 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                    required
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="gseveloper@gmail.com"
                  className="w-full h-11 pl-10 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {needsSetup ? 'Create Password' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={needsSetup ? 'Enter your admin password' : 'Enter password'}
                  className="w-full h-11 pl-10 pr-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {needsSetup && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your admin password"
                    className="w-full h-11 pl-10 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                    required
                  />
                </div>
              </div>
            )}

            {needsSetup && backendMode !== 'browser' && browserBackup && (
              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={importBrowserData}
                  onChange={(e) => setImportBrowserData(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <span>
                  Found earlier data saved in this browser (
                  {Array.isArray(browserBackup.websites) ? browserBackup.websites.length : 0} websites,{' '}
                  {Array.isArray(browserBackup.incomes) ? browserBackup.incomes.length : 0} incomes).
                  Import it onto your shared server automatically on setup.
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={isBusy}
              className="w-full h-11 mt-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {isBusy
                ? needsSetup
                  ? 'Saving Admin Account...'
                  : 'Signing In...'
                : needsSetup
                  ? 'Save Password & Enter ERP'
                  : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            {backendMode === 'php' ? (
              <>
                Connected to Hostinger server storage (<span className="font-mono text-slate-700 dark:text-slate-300">siteledger-data/siteledger-db.json</span>). All users see shared live data.
              </>
            ) : backendMode === 'node' ? (
              <>
                Connected to host server storage (<span className="font-mono text-slate-700 dark:text-slate-300">data/siteledger-db.json</span>). All users see shared live data.
              </>
            ) : (
              <>
                Browser-only fallback mode: neither <span className="font-mono text-slate-700 dark:text-slate-300">/api</span> nor <span className="font-mono text-slate-700 dark:text-slate-300">/api.php</span> responded on this host, so data is saved in this browser only.
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
