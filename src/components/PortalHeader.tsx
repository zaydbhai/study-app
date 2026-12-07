import React from 'react';
import { Calendar, Clock, Flame, Moon, Pause, Play, RotateCcw, Sun, User } from 'lucide-react';
import type { ColorMode, PortalTab } from '../types/portal';

interface PortalHeaderProps {
  activeTab: PortalTab;
  onSelectTab: (tab: PortalTab) => void;
  userName: string;
  streak: number;
  daysToExam: number;
  examSessionLabel: string;
  timerSeconds: number;
  timerRunning: boolean;
  defaultTimerMinutes: number;
  onToggleTimer: () => void;
  onPresetTimer: (minutes: number) => void;
  onResetTimer: () => void;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
}

const NAV_ITEMS: Array<{ id: PortalTab; label: string }> = [
  { id: 'practice', label: 'Practice' },
  { id: 'checklist', label: 'Topics' },
  { id: 'notes', label: 'Notes' },
  { id: 'flashcards', label: 'Flashcards' },
  { id: 'tracker', label: 'Stats' },
  { id: 'timetable', label: 'Timetable' },
  { id: 'generator', label: 'Generator' },
];

function formatTimer(totalSecs: number): string {
  const h = Math.floor(totalSecs / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  const s = totalSecs % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const PortalHeader: React.FC<PortalHeaderProps> = ({
  activeTab,
  onSelectTab,
  userName,
  streak,
  daysToExam,
  examSessionLabel,
  timerSeconds,
  timerRunning,
  defaultTimerMinutes,
  onToggleTimer,
  onPresetTimer,
  onResetTimer,
  colorMode,
  onToggleColorMode,
}) => {
  return (
    <>
      <header className="bg-white/95 dark:bg-[#11141A]/95 backdrop-blur border-b border-stone-200 dark:border-stone-800 sticky top-0 z-40 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-6">
          <a
            href="#practice"
            onClick={(e) => {
              e.preventDefault();
              onSelectTab('practice');
            }}
            className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50 tracking-tight whitespace-nowrap shrink-0"
          >
            A-Level Desk
          </a>

          <nav
            aria-label="Primary sections"
            className="flex items-center gap-5 overflow-x-auto no-scrollbar"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`py-4 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-[var(--accent-ink)] border-[var(--accent-solid)]'
                      : 'text-stone-500 dark:text-stone-400 border-transparent hover:text-stone-900 dark:hover:text-stone-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onSelectTab('account')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'account'
                  ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)] border-transparent'
                  : 'bg-[#FAF8F4] dark:bg-[#181C24] text-stone-800 dark:text-stone-200 border-stone-300 dark:border-stone-700 hover:border-stone-400 dark:hover:border-stone-500'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span className="max-w-[110px] truncate">{userName || 'Account'}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="border-b border-stone-200 dark:border-stone-800 bg-[#F4F1EA]/70 dark:bg-[#11141A]/60 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs text-stone-600 dark:text-stone-400">
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              <Flame className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <strong className="text-stone-900 dark:text-stone-100">{streak}d</strong> streak
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-stone-500" />
              <strong className="text-[var(--accent-ink)]">{daysToExam}</strong> days to{' '}
              {examSessionLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-lg px-2.5 py-1">
              <Clock className="w-3.5 h-3.5 text-[var(--accent-ink)] shrink-0" />
              <span className="font-mono tabular-nums font-semibold text-xs text-stone-900 dark:text-stone-100 min-w-[66px]">
                {formatTimer(timerSeconds)}
              </span>
              <button
                type="button"
                onClick={() => onPresetTimer(defaultTimerMinutes)}
                className="px-2 py-0.5 text-[11px] font-mono text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white border border-stone-200 dark:border-stone-700 rounded cursor-pointer"
              >
                {defaultTimerMinutes}m
              </button>
              <button
                type="button"
                onClick={() => onPresetTimer(120)}
                className="px-2 py-0.5 text-[11px] font-mono text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white border border-stone-200 dark:border-stone-700 rounded cursor-pointer"
              >
                120m
              </button>
              <button
                type="button"
                onClick={onToggleTimer}
                aria-label={timerRunning ? 'Pause timer' : 'Start timer'}
                className="p-1 bg-[var(--accent-solid)] text-[var(--accent-fg)] rounded cursor-pointer"
              >
                {timerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={onResetTimer}
                aria-label="Reset timer"
                className="p-1 text-stone-500 hover:text-stone-900 dark:hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleColorMode}
              aria-label={`Switch to ${colorMode === 'light' ? 'dark' : 'light'} mode`}
              className="px-2.5 py-1.5 bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-medium text-stone-700 dark:text-stone-300 hover:border-stone-400 dark:hover:border-stone-600 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {colorMode === 'light' ? (
                <>
                  <Moon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Light</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
