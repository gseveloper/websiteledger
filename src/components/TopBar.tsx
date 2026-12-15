import React from 'react';
import { Menu, Pause, Play, Plus, Square } from 'lucide-react';
import { useErpData } from '../context/ErpDataContext';
import type { ActiveNavSection } from '../types/erp';

interface TopBarProps {
  activeSection: ActiveNavSection;
  onOpenMobileMenu: () => void;
  onPrimaryAction: () => void;
  primaryActionLabel: string | null;
  onGoToTimeTracker: () => void;
}

const SECTION_TITLES: Record<ActiveNavSection, string> = {
  dashboard: 'Executive Overview',
  websites: 'Websites & Search Console',
  khata: 'Partnership Khata & Earnings',
  tasks: 'Website Tasks',
  time: 'Time Tracker & Work Logs',
  team: 'Team & Role Access',
};

function formatClock(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export function TopBar({
  activeSection,
  onOpenMobileMenu,
  onPrimaryAction,
  primaryActionLabel,
  onGoToTimeTracker,
}: TopBarProps) {
  const { timer, elapsedSeconds, pauseTimer, resumeTimer, stopAndSaveTimer } = useErpData();

  return (
    <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open menu"
          className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-slate-400 dark:text-slate-500 whitespace-nowrap">
            Workspace
          </span>
          <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
          <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
            {SECTION_TITLES[activeSection]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {timer.isRunning && (
          <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg">
            <button
              type="button"
              onClick={onGoToTimeTracker}
              className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate max-w-[110px] sm:max-w-[160px] hover:underline"
              title={timer.websiteName}
            >
              {timer.websiteName}
            </button>
            <span className="font-mono tabular-nums text-xs font-semibold text-teal-700 dark:text-teal-400">
              {formatClock(elapsedSeconds)}
            </span>
            {timer.isPaused ? (
              <button
                type="button"
                onClick={resumeTimer}
                aria-label="Resume timer"
                className="p-1 text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400"
              >
                <Play className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={pauseTimer}
                aria-label="Pause timer"
                className="p-1 text-slate-600 dark:text-slate-300 hover:text-amber-600"
              >
                <Pause className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void stopAndSaveTimer()}
              aria-label="Stop and save time log"
              className="p-1 text-red-600 hover:text-red-700"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          </div>
        )}

        {primaryActionLabel && (
          <button
            type="button"
            onClick={onPrimaryAction}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{primaryActionLabel}</span>
          </button>
        )}
      </div>
    </header>
  );
}
