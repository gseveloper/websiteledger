import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErpDataProvider } from './context/ErpDataContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { DashboardView } from './views/DashboardView';
import { WebsitesView } from './views/WebsitesView';
import { KhataView } from './views/KhataView';
import { TasksView } from './views/TasksView';
import { TimeTrackerView } from './views/TimeTrackerView';
import { TeamRolesView } from './views/TeamRolesView';
import {
  canAccessFinance,
  canEditTasks,
  canManageTeam,
  canManageWebsites,
  type ActiveNavSection,
} from './types/erp';

function ErpWorkspace() {
  const { account, authReady, logout } = useAuth();

  const [activeSection, setActiveSection] = useState<ActiveNavSection>('dashboard');
  const [selectedWebsiteId, setSelectedWebsiteId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Trigger signals for the TopBar's contextual single primary action button
  const [createSiteSignal, setCreateSiteSignal] = useState(0);
  const [createIncomeSignal, setCreateIncomeSignal] = useState(0);
  const [createTaskSignal, setCreateTaskSignal] = useState(0);
  const [createTimeSignal, setCreateTimeSignal] = useState(0);
  const [createInviteSignal, setCreateInviteSignal] = useState(0);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('siteledger_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('siteledger_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-teal-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <div className="text-xs font-medium text-slate-500">Loading SiteLedger ERP...</div>
        </div>
      </div>
    );
  }

  if (!account || account.status !== 'active') {
    return <AuthScreen />;
  }

  // Ensure users cannot land on unauthorized routes if role changes
  const effectiveSection: ActiveNavSection =
    activeSection === 'khata' && !canAccessFinance(account.role)
      ? 'dashboard'
      : activeSection === 'team' && !canManageTeam(account.role)
        ? 'dashboard'
        : activeSection;

  const getPrimaryAction = (): { label: string | null; action: () => void } => {
    if (effectiveSection === 'websites' && canManageWebsites(account.role)) {
      return {
        label: 'Add Website',
        action: () => {
          setSelectedWebsiteId(null);
          setCreateSiteSignal((n) => n + 1);
        },
      };
    }
    if (effectiveSection === 'khata' && canAccessFinance(account.role)) {
      return {
        label: 'Record Income',
        action: () => setCreateIncomeSignal((n) => n + 1),
      };
    }
    if (effectiveSection === 'tasks' && canEditTasks(account.role)) {
      return {
        label: 'New Task',
        action: () => setCreateTaskSignal((n) => n + 1),
      };
    }
    if (effectiveSection === 'time') {
      return {
        label: 'Log Time',
        action: () => setCreateTimeSignal((n) => n + 1),
      };
    }
    if (effectiveSection === 'team' && canManageTeam(account.role)) {
      return {
        label: 'Add Member',
        action: () => setCreateInviteSignal((n) => n + 1),
      };
    }
    if (effectiveSection === 'dashboard' && canManageWebsites(account.role)) {
      return {
        label: 'Add Website',
        action: () => {
          setActiveSection('websites');
          setSelectedWebsiteId(null);
          setCreateSiteSignal((n) => n + 1);
        },
      };
    }
    return { label: null, action: () => {} };
  };

  const primary = getPrimaryAction();

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        activeSection={effectiveSection}
        onSelectSection={(sec) => {
          setActiveSection(sec);
          if (sec !== 'websites') setSelectedWebsiteId(null);
        }}
        account={account}
        onLogout={() => void logout()}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        <TopBar
          activeSection={effectiveSection}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          primaryActionLabel={primary.label}
          onPrimaryAction={primary.action}
          onGoToTimeTracker={() => setActiveSection('time')}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {effectiveSection === 'dashboard' && (
            <DashboardView
              onNavigate={(sec) => setActiveSection(sec)}
              onSelectWebsite={(id) => {
                setSelectedWebsiteId(id);
                setActiveSection('websites');
              }}
            />
          )}

          {effectiveSection === 'websites' && (
            <WebsitesView
              selectedWebsiteId={selectedWebsiteId}
              onSelectWebsite={setSelectedWebsiteId}
              openCreateModalSignal={createSiteSignal}
            />
          )}

          {effectiveSection === 'khata' && canAccessFinance(account.role) && (
            <KhataView openIncomeModalSignal={createIncomeSignal} />
          )}

          {effectiveSection === 'tasks' && (
            <TasksView
              openCreateModalSignal={createTaskSignal}
              onGoToTimeTracker={() => setActiveSection('time')}
            />
          )}

          {effectiveSection === 'time' && (
            <TimeTrackerView openManualLogSignal={createTimeSignal} />
          )}

          {effectiveSection === 'team' && canManageTeam(account.role) && (
            <TeamRolesView openInviteModalSignal={createInviteSignal} />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ErpDataProvider>
          <ErpWorkspace />
        </ErpDataProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
