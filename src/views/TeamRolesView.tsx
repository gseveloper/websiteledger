import React, { useEffect, useState } from 'react';
import { Download, Edit3, HardDrive, KeyRound, Shield, Trash2, Upload, UserPlus, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useErpData } from '../context/ErpDataContext';
import {
  createTeamMember,
  deleteTeamMember,
  exportSystemBackup,
  importSystemBackup,
  updateUserAccess,
} from '../lib/erpService';
import {
  clearBrowserLocalBackupPayload,
  getBrowserLocalBackupPayload,
} from '../lib/localFallbackApi';
import {
  isSuperAdminRole,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  type UserAccount,
  type UserRole,
  type UserStatus,
} from '../types/erp';

interface TeamRolesViewProps {
  openInviteModalSignal: number;
}

const ASSIGNABLE_ROLES: Exclude<UserRole, 'super_admin'>[] = [
  'admin',
  'finance_manager',
  'editor',
  'website_editor',
];

export function TeamRolesView({ openInviteModalSignal }: TeamRolesViewProps) {
  const { account, backendMode } = useAuth();
  const { allUsers, websites, refreshData } = useErpData();

  const isSuperAdmin = isSuperAdminRole(account?.role);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [browserBackup, setBrowserBackup] = useState<Record<string, unknown> | null>(() =>
    getBrowserLocalBackupPayload(),
  );

  // Create Team Member Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createSaving, setCreateSaving] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createForm, setCreateForm] = useState({
    displayName: '',
    email: '',
    password: '',
    role: 'website_editor' as Exclude<UserRole, 'super_admin'>,
    assignedWebsiteIds: [] as string[],
  });

  // Edit Existing User Access Modal
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    displayName: '',
    role: 'website_editor' as UserRole,
    status: 'active' as UserStatus,
    assignedWebsiteIds: [] as string[],
    newPassword: '',
  });

  useEffect(() => {
    if (openInviteModalSignal > 0) {
      setCreateForm({
        displayName: '',
        email: '',
        password: '',
        role: 'website_editor',
        assignedWebsiteIds: [],
      });
      setCreateError(null);
      setCreateOpen(true);
    }
  }, [openInviteModalSignal]);

  const toggleSiteSelection = (list: string[], siteId: string): string[] => {
    return list.includes(siteId) ? list.filter((id) => id !== siteId) : [...list, siteId];
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.email.trim() || !createForm.displayName.trim()) return;
    if (createForm.password.length < 6) {
      setCreateError('Password must be at least 6 characters.');
      return;
    }
    setCreateSaving(true);
    setCreateError(null);
    try {
      await createTeamMember({
        email: createForm.email.trim(),
        displayName: createForm.displayName.trim(),
        password: createForm.password,
        role: createForm.role,
        assignedWebsiteIds:
          createForm.role === 'website_editor' ? createForm.assignedWebsiteIds : [],
      });
      await refreshData();
      setCreateOpen(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create team member.');
    } finally {
      setCreateSaving(false);
    }
  };

  const openEditUser = (u: UserAccount) => {
    setEditingUser(u);
    setEditError(null);
    setEditForm({
      displayName: u.displayName,
      role: u.role,
      status: u.status,
      assignedWebsiteIds: u.assignedWebsiteIds || [],
      newPassword: '',
    });
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (editForm.newPassword && editForm.newPassword.length < 6) {
      setEditError('New password must be at least 6 characters.');
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      await updateUserAccess(editingUser.uid, {
        displayName: editForm.displayName.trim(),
        role: editForm.role,
        status: editForm.status,
        assignedWebsiteIds:
          editForm.role === 'website_editor' ? editForm.assignedWebsiteIds : [],
        ...(editForm.newPassword.trim() ? { newPassword: editForm.newPassword } : {}),
      });
      await refreshData();
      setEditingUser(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to update member.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteMember = async (u: UserAccount) => {
    try {
      await deleteTeamMember(u.uid);
      await refreshData();
    } catch (err) {
      console.error('Failed to delete member:', err);
    }
  };

  const handleSyncBrowserToServer = async () => {
    if (!browserBackup) return;
    setBackupBusy(true);
    setBackupError(null);
    setBackupNotice(null);
    try {
      const res = await importSystemBackup(browserBackup);
      clearBrowserLocalBackupPayload();
      setBrowserBackup(null);
      await refreshData();
      const total = Object.values(res.imported || {}).reduce((s, n) => s + Number(n || 0), 0);
      setBackupNotice(`Synced ${total} record(s) from this browser onto your shared server.`);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Failed to sync browser data.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleDownloadBackup = async () => {
    setBackupBusy(true);
    setBackupError(null);
    setBackupNotice(null);
    try {
      const data = await exportSystemBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `siteledger-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupNotice('Full database backup downloaded.');
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Failed to export backup.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupBusy(true);
    setBackupError(null);
    setBackupNotice(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const res = await importSystemBackup(parsed);
      await refreshData();
      const total = Object.values(res.imported || {}).reduce((s, n) => s + Number(n || 0), 0);
      setBackupNotice(`Backup restored: ${total} new record(s) merged onto server.`);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Invalid backup JSON file.');
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Team Members Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Team Accounts &amp; Permissions ({allUsers.length})
            </h2>
            <p className="text-xs text-slate-500">
              Create local email &amp; password accounts directly for your team and assign specific website scopes
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add Team Member
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500">
                <th className="py-3 px-6">Member</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Website Scope</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {allUsers.map((u) => {
                const canEditTarget =
                  u.uid !== account?.uid && (isSuperAdmin || u.role !== 'super_admin');
                const assignedNames = (u.assignedWebsiteIds || [])
                  .map((id) => websites.find((w) => w.id === id)?.name || id)
                  .join(', ');

                return (
                  <tr key={u.uid}>
                    <td className="py-3.5 px-6">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {u.displayName} {u.uid === account?.uid ? '(You)' : ''}
                      </div>
                      <div className="text-slate-500">{u.email}</div>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-800 dark:text-slate-200">
                      {ROLE_LABELS[u.role]}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300 max-w-xs truncate">
                      {u.role === 'website_editor'
                        ? assignedNames || 'No websites assigned'
                        : 'All websites'}
                    </td>
                    <td className="py-3.5 px-4 capitalize">
                      <span
                        className={
                          u.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                            : 'text-red-600 dark:text-red-400 font-medium'
                        }
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      {canEditTarget ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditUser(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 rounded-md"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit Access
                          </button>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteMember(u)}
                              title="Remove account"
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">Protected</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Role Permissions Reference Matrix */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Role Access Matrix
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 text-xs">
          {(['super_admin', 'admin', 'finance_manager', 'editor', 'website_editor'] as UserRole[]).map(
            (r) => (
              <div
                key={r}
                className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-1.5"
              >
                <div className="font-semibold text-slate-900 dark:text-white">{ROLE_LABELS[r]}</div>
                <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                  {ROLE_DESCRIPTIONS[r]}
                </p>
              </div>
            ),
          )}
        </div>
      </section>

      {/* Server Storage & Data Backup */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Server Storage &amp; Database Backup
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {backendMode === 'php'
                ? 'Active Storage: Hostinger PHP Server (siteledger-data/siteledger-db.json) — shared live across all team logins.'
                : backendMode === 'node'
                  ? 'Active Storage: Host Server (data/siteledger-db.json) — shared live across all team logins.'
                  : 'Active Storage: Browser Local Mode — no server API was detected on this host, so records stay on this device only.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {backendMode !== 'browser' && browserBackup && (
              <button
                type="button"
                disabled={backupBusy}
                onClick={() => void handleSyncBrowserToServer()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                Sync Browser Data to Server
              </button>
            )}
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => void handleDownloadBackup()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Export Backup (.json)
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Import Backup (.json)
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleRestoreFile(e)}
                className="hidden"
              />
            </label>
          </div>
        </div>
        {backupNotice && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-700 dark:text-emerald-300">
            {backupNotice}
          </div>
        )}
        {backupError && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
            {backupError}
          </div>
        )}
      </section>

      {/* Add Team Member Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Add Team Member
              </h3>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateMember} className="p-6 space-y-4">
              {createError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                  {createError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={createForm.displayName}
                    onChange={(e) => setCreateForm((f) => ({ ...f, displayName: e.target.value }))}
                    placeholder="e.g. Aoun Raza"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Login Email *</label>
                  <input
                    type="email"
                    required
                    value={createForm.email}
                    onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="member@gmail.com"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Initial Password *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={createForm.password}
                  onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Role *</label>
                <select
                  value={createForm.role}
                  onChange={(e) =>
                    setCreateForm((f) => ({
                      ...f,
                      role: e.target.value as Exclude<UserRole, 'super_admin'>,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-slate-500 pt-1">{ROLE_DESCRIPTIONS[createForm.role]}</p>
              </div>

              {createForm.role === 'website_editor' && (
                <div className="space-y-2">
                  <label className="text-xs font-medium">
                    Specific Websites This User Can Access ({createForm.assignedWebsiteIds.length} selected)
                  </label>
                  {websites.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Add websites first to assign per-website permissions.
                    </p>
                  ) : (
                    <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                      {websites.map((w) => (
                        <label
                          key={w.id}
                          className="flex items-center gap-3 px-3.5 py-2.5 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                        >
                          <input
                            type="checkbox"
                            checked={createForm.assignedWebsiteIds.includes(w.id)}
                            onChange={() =>
                              setCreateForm((f) => ({
                                ...f,
                                assignedWebsiteIds: toggleSiteSelection(f.assignedWebsiteIds, w.id),
                              }))
                            }
                            className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                          />
                          <div>
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {w.name}
                            </div>
                            <div className="text-slate-500">{w.domain}</div>
                          </div>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSaving}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                >
                  {createSaving ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Existing User Access Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Edit Access — {editingUser.email}
              </h3>
              <button type="button" onClick={() => setEditingUser(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveUserEdit} className="p-6 space-y-4">
              {editError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                  {editError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Display Name</label>
                  <input
                    type="text"
                    required
                    value={editForm.displayName}
                    onChange={(e) => setEditForm((f) => ({ ...f, displayName: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Account Status</label>
                  <select
                    value={editForm.status}
                    onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value as UserStatus }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Role</label>
                <select
                  value={editForm.role}
                  onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value as UserRole }))}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  {isSuperAdmin && <option value="super_admin">Super Admin</option>}
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-slate-500 pt-1">{ROLE_DESCRIPTIONS[editForm.role]}</p>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium inline-flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                  Reset Password (Optional)
                </label>
                <input
                  type="password"
                  value={editForm.newPassword}
                  onChange={(e) => setEditForm((f) => ({ ...f, newPassword: e.target.value }))}
                  placeholder="Leave blank to keep existing password"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              {editForm.role === 'website_editor' && (
                <div className="space-y-2">
                  <label className="text-xs font-medium">
                    Assigned Websites ({editForm.assignedWebsiteIds.length} selected)
                  </label>
                  <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                    {websites.map((w) => (
                      <label
                        key={w.id}
                        className="flex items-center gap-3 px-3.5 py-2.5 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      >
                        <input
                          type="checkbox"
                          checked={editForm.assignedWebsiteIds.includes(w.id)}
                          onChange={() =>
                            setEditForm((f) => ({
                              ...f,
                              assignedWebsiteIds: toggleSiteSelection(f.assignedWebsiteIds, w.id),
                            }))
                          }
                          className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                        />
                        <div>
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {w.name}
                          </div>
                          <div className="text-slate-500">{w.domain}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                >
                  {editSaving ? 'Updating...' : 'Save Permissions'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
