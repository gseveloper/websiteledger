import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import { createTimeLog, fetchBootstrapData } from '../lib/erpService';
import {
  DEFAULT_KHATA_SETTINGS,
  type ExpenseEntry,
  type IncomeEntry,
  type KhataSettings,
  type MemberProfile,
  type SubPartner,
  type TimeLog,
  type UserAccount,
  type Website,
  type WebsiteGroup,
  type WebsiteTask,
  type WithdrawalEntry,
} from '../types/erp';

export interface ActiveTimerState {
  isRunning: boolean;
  isPaused: boolean;
  websiteId: string;
  websiteName: string;
  taskId: string;
  taskTitle: string;
  workCategory: string;
  workSummary: string;
  startedAtMs: number;
  segmentStartedAtMs: number;
  accumulatedSeconds: number;
}

const IDLE_TIMER: ActiveTimerState = {
  isRunning: false,
  isPaused: false,
  websiteId: '',
  websiteName: '',
  taskId: '',
  taskTitle: '',
  workCategory: 'SEO & Link Building',
  workSummary: '',
  startedAtMs: 0,
  segmentStartedAtMs: 0,
  accumulatedSeconds: 0,
};

interface ErpDataContextValue {
  loading: boolean;
  error: string | null;
  groups: WebsiteGroup[];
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
  refreshData: () => Promise<void>;
  // Live work stopwatch
  timer: ActiveTimerState;
  elapsedSeconds: number;
  startTimer: (params: {
    websiteId: string;
    websiteName: string;
    taskId?: string;
    taskTitle?: string;
    workCategory?: string;
    workSummary?: string;
  }) => void;
  pauseTimer: () => void;
  resumeTimer: () => void;
  updateTimerDraft: (
    patch: Partial<Pick<ActiveTimerState, 'taskId' | 'taskTitle' | 'workCategory' | 'workSummary'>>,
  ) => void;
  stopAndSaveTimer: () => Promise<void>;
  discardTimer: () => void;
}

const ErpDataContext = createContext<ErpDataContextValue | null>(null);

const FALLBACK_KHATA: KhataSettings = {
  id: 'default',
  ...DEFAULT_KHATA_SETTINGS,
  updatedBy: '',
};

const TIMER_STORAGE_KEY = 'siteledger_active_timer_v2';

function computeElapsed(t: ActiveTimerState): number {
  if (!t.isRunning) return 0;
  if (t.isPaused) return t.accumulatedSeconds;
  const delta = Math.max(0, Math.floor((Date.now() - t.segmentStartedAtMs) / 1000));
  return t.accumulatedSeconds + delta;
}

export function ErpDataProvider({ children }: { children: React.ReactNode }) {
  const { account } = useAuth();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [groups, setGroups] = useState<WebsiteGroup[]>([]);
  const [websites, setWebsites] = useState<Website[]>([]);
  const [tasks, setTasks] = useState<WebsiteTask[]>([]);
  const [timeLogs, setTimeLogs] = useState<TimeLog[]>([]);
  const [khataSettings, setKhataSettings] = useState<KhataSettings>(FALLBACK_KHATA);
  const [subPartners, setSubPartners] = useState<SubPartner[]>([]);
  const [incomes, setIncomes] = useState<IncomeEntry[]>([]);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalEntry[]>([]);
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [allUsers, setAllUsers] = useState<UserAccount[]>([]);

  const [timer, setTimer] = useState<ActiveTimerState>(() => {
    try {
      const raw = localStorage.getItem(TIMER_STORAGE_KEY);
      if (!raw) return IDLE_TIMER;
      const parsed = JSON.parse(raw) as Partial<ActiveTimerState>;
      return parsed.isRunning ? { ...IDLE_TIMER, ...parsed } : IDLE_TIMER;
    } catch {
      return IDLE_TIMER;
    }
  });
  const [elapsedSeconds, setElapsedSeconds] = useState(() => computeElapsed(timer));

  // Persist active stopwatch across refresh
  useEffect(() => {
    try {
      if (timer.isRunning) {
        localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(timer));
      } else {
        localStorage.removeItem(TIMER_STORAGE_KEY);
      }
    } catch {
      // Ignore storage failures
    }
  }, [timer]);

  // Tick timer every second when running and unpaused
  useEffect(() => {
    setElapsedSeconds(computeElapsed(timer));
    if (!timer.isRunning || timer.isPaused) return;
    const id = window.setInterval(() => {
      setElapsedSeconds(computeElapsed(timer));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timer]);

  const refreshData = useCallback(async () => {
    if (!account || account.status !== 'active') return;
    try {
      const data = await fetchBootstrapData();
      setGroups(data.websiteGroups);
      setWebsites(data.websites);
      setTasks(data.tasks);
      setTimeLogs(data.timeLogs);
      setKhataSettings(data.khataSettings || FALLBACK_KHATA);
      setSubPartners(data.subPartners || []);
      setIncomes(data.incomes);
      setExpenses(data.expenses);
      setWithdrawals(data.withdrawals);
      setMembers(data.members);
      setAllUsers(data.allUsers);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace data.');
    }
  }, [account]);

  useEffect(() => {
    if (!account || account.status !== 'active') {
      setGroups([]);
      setWebsites([]);
      setTasks([]);
      setTimeLogs([]);
      setKhataSettings(FALLBACK_KHATA);
      setSubPartners([]);
      setIncomes([]);
      setExpenses([]);
      setWithdrawals([]);
      setMembers([]);
      setAllUsers([]);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    fetchBootstrapData()
      .then((data) => {
        if (cancelled) return;
        setGroups(data.websiteGroups);
        setWebsites(data.websites);
        setTasks(data.tasks);
        setTimeLogs(data.timeLogs);
        setKhataSettings(data.khataSettings || FALLBACK_KHATA);
        setSubPartners(data.subPartners || []);
        setIncomes(data.incomes);
        setExpenses(data.expenses);
        setWithdrawals(data.withdrawals);
        setMembers(data.members);
        setAllUsers(data.allUsers);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load workspace data.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [account]);

  const startTimer = useCallback(
    (params: {
      websiteId: string;
      websiteName: string;
      taskId?: string;
      taskTitle?: string;
      workCategory?: string;
      workSummary?: string;
    }) => {
      const now = Date.now();
      setTimer({
        isRunning: true,
        isPaused: false,
        websiteId: params.websiteId,
        websiteName: params.websiteName,
        taskId: params.taskId || '',
        taskTitle: params.taskTitle || '',
        workCategory: params.workCategory || 'SEO & Link Building',
        workSummary: params.workSummary || '',
        startedAtMs: now,
        segmentStartedAtMs: now,
        accumulatedSeconds: 0,
      });
    },
    [],
  );

  const pauseTimer = useCallback(() => {
    setTimer((prev) => {
      if (!prev.isRunning || prev.isPaused) return prev;
      return {
        ...prev,
        isPaused: true,
        accumulatedSeconds: computeElapsed(prev),
      };
    });
  }, []);

  const resumeTimer = useCallback(() => {
    setTimer((prev) => {
      if (!prev.isRunning || !prev.isPaused) return prev;
      return {
        ...prev,
        isPaused: false,
        segmentStartedAtMs: Date.now(),
      };
    });
  }, []);

  const updateTimerDraft = useCallback(
    (
      patch: Partial<Pick<ActiveTimerState, 'taskId' | 'taskTitle' | 'workCategory' | 'workSummary'>>,
    ) => {
      setTimer((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  const stopAndSaveTimer = useCallback(async () => {
    if (!timer.isRunning || !account) return;
    const totalSecs = computeElapsed(timer);
    const minutes = Math.max(1, Math.round(totalSecs / 60));
    const endedMs = Date.now();
    const today = new Date().toISOString().slice(0, 10);

    await createTimeLog({
      websiteId: timer.websiteId,
      websiteName: timer.websiteName,
      taskId: timer.taskId,
      taskTitle: timer.taskTitle,
      userName: account.displayName || account.email,
      workDate: today,
      durationMinutes: minutes,
      workCategory: timer.workCategory || 'General Work',
      workSummary: timer.workSummary.trim() || `Worked on ${timer.websiteName}`,
      startedAt: new Date(timer.startedAtMs || endedMs).toISOString(),
      endedAt: new Date(endedMs).toISOString(),
    });

    setTimer(IDLE_TIMER);
    setElapsedSeconds(0);
    await refreshData();
  }, [timer, account, refreshData]);

  const discardTimer = useCallback(() => {
    setTimer(IDLE_TIMER);
    setElapsedSeconds(0);
  }, []);

  const value = useMemo<ErpDataContextValue>(
    () => ({
      loading,
      error,
      groups,
      websites,
      tasks,
      timeLogs,
      khataSettings,
      subPartners,
      incomes,
      expenses,
      withdrawals,
      members,
      allUsers,
      refreshData,
      timer,
      elapsedSeconds,
      startTimer,
      pauseTimer,
      resumeTimer,
      updateTimerDraft,
      stopAndSaveTimer,
      discardTimer,
    }),
    [
      loading,
      error,
      groups,
      websites,
      tasks,
      timeLogs,
      khataSettings,
      subPartners,
      incomes,
      expenses,
      withdrawals,
      members,
      allUsers,
      refreshData,
      timer,
      elapsedSeconds,
      startTimer,
      pauseTimer,
      resumeTimer,
      updateTimerDraft,
      stopAndSaveTimer,
      discardTimer,
    ],
  );

  return <ErpDataContext.Provider value={value}>{children}</ErpDataContext.Provider>;
}

export function useErpData(): ErpDataContextValue {
  const ctx = useContext(ErpDataContext);
  if (!ctx) throw new Error('useErpData must be used inside ErpDataProvider');
  return ctx;
}
