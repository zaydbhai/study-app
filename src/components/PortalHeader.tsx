import React from 'react';
import {
  BarChart3,
  BookOpen,
  Calendar,
  CalendarDays,
  CheckSquare,
  Clock,
  FileText,
  Flame,
  Layers,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Sun,
  User,
  Zap,
} from 'lucide-react';
import type { ColorMode, PortalTab, StudyLevel } from '../types/portal';
import { BrandMark } from './BrandMark';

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
  studyLevel?: StudyLevel;
  onChangeStudyLevel?: (level: StudyLevel) => void;
}

const NAV_ITEMS: Array<{
  id: PortalTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'practice', label: 'Practice Papers', icon: FileText },
  { id: 'generator', label: 'Topical Generator', icon: Zap },
  { id: 'checklist', label: 'Topics Checklist', icon: CheckSquare },
  { id: 'notes', label: 'Notes & Syllabus', icon: BookOpen },
  { id: 'flashcards', label: 'Flashcards', icon: Layers },
  { id: 'tracker', label: 'Stats & Arena', icon: BarChart3 },
  { id: 'timetable', label: 'Timetable', icon: CalendarDays },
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
  studyLevel = 'ALL',
  onChangeStudyLevel,
}) => {
  return (
    <>
      {/* Desktop Sticky Sidebar (single-click access to every section without scrolling) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-white dark:bg-[#11141A] border-r border-stone-200 dark:border-stone-800 no-print">
        <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 space-y-2">
          <a
            href="#practice"
            onClick={(e) => {
              e.preventDefault();
              onSelectTab('practice');
            }}
            className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50 tracking-tight inline-flex items-center gap-2.5 whitespace-nowrap"
          >
            <BrandMark className="w-7 h-7 shrink-0" />
            <span>A-Level Desk</span>
          </a>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
            <span className="inline-flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <strong className="text-stone-900 dark:text-stone-100">{streak}d</strong> streak
            </span>
            <span className="inline-flex items-center gap-1" title={examSessionLabel}>
              <Calendar className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              <strong className="text-[var(--accent-ink)]">{daysToExam}d</strong> left
            </span>
          </div>
        </div>

        <nav
          aria-label="Primary sections"
          className="flex-1 px-3 py-3 space-y-1 overflow-y-auto"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2.5 whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                    : 'text-stone-600 dark:text-stone-400 hover:bg-[#FAF8F4] dark:hover:bg-[#181C24] hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-stone-200 dark:border-stone-800 space-y-2.5 bg-[#FAF8F4]/60 dark:bg-[#0D1015]/60">
          {onChangeStudyLevel && (
            <div className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-lg p-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Curriculum
                </span>
                <span className="text-[10px] font-mono font-semibold text-[var(--accent-ink)]">
                  {studyLevel === 'AS' ? 'AS Level' : studyLevel === 'A2' ? 'A2 Level' : 'AS + A2'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'AS', label: 'AS' },
                    { id: 'A2', label: 'A2' },
                    { id: 'ALL', label: 'AS + A2' },
                  ] as Array<{ id: StudyLevel; label: string }>
                ).map((opt) => {
                  const active = studyLevel === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeStudyLevel(opt.id)}
                      className={`py-1 px-1.5 rounded text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                          : 'bg-[#FAF8F4] dark:bg-[#0D1015] text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Docked Study Timer */}
          <div className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-lg p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                <Clock className="w-3.5 h-3.5 text-[var(--accent-ink)] shrink-0" />
                <span>Timer</span>
              </span>
              <span className="font-mono tabular-nums font-semibold text-xs text-stone-900 dark:text-stone-100">
                {formatTimer(timerSeconds)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onPresetTimer(defaultTimerMinutes)}
                  className="px-2 py-1 text-[11px] font-mono text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white border border-stone-200 dark:border-stone-700 rounded whitespace-nowrap cursor-pointer"
                >
                  {defaultTimerMinutes}m
                </button>
                <button
                  type="button"
                  onClick={() => onPresetTimer(120)}
                  className="px-2 py-1 text-[11px] font-mono text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white border border-stone-200 dark:border-stone-700 rounded whitespace-nowrap cursor-pointer"
                >
                  120m
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onToggleTimer}
                  aria-label={timerRunning ? 'Pause timer' : 'Start timer'}
                  className="p-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] rounded cursor-pointer"
                >
                  {timerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={onResetTimer}
                  aria-label="Reset timer"
                  className="p-1.5 text-stone-500 hover:text-stone-900 dark:hover:text-white border border-stone-200 dark:border-stone-700 rounded cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Account & Theme Row */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSelectTab('account')}
              className={`flex-1 min-w-0 px-2.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'account'
                  ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)] border-transparent'
                  : 'bg-white dark:bg-[#14171D] text-stone-800 dark:text-stone-200 border-stone-200 dark:border-stone-800 hover:border-stone-400 dark:hover:border-stone-600'
              }`}
            >
              <User className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{userName || 'Account'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleColorMode}
              aria-label={`Switch to ${colorMode === 'light' ? 'dark' : 'light'} mode`}
              title={colorMode === 'light' ? 'Switch to Ink Dark' : 'Switch to Paper Light'}
              className="p-2 bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-lg text-stone-700 dark:text-stone-300 hover:border-stone-400 dark:hover:border-stone-600 shrink-0 cursor-pointer"
            >
              {colorMode === 'light' ? (
                <Moon className="w-3.5 h-3.5" />
              ) : (
                <Sun className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Compact Header */}
      <header className="lg:hidden bg-white/95 dark:bg-[#11141A]/95 backdrop-blur border-b border-stone-200 dark:border-stone-800 sticky top-0 z-40 no-print">
        <div className="px-4 h-12 flex items-center justify-between gap-3 border-b border-stone-200 dark:border-stone-800">
          <a
            href="#practice"
            onClick={(e) => {
              e.preventDefault();
              onSelectTab('practice');
            }}
            className="font-display text-base font-semibold text-stone-900 dark:text-stone-50 tracking-tight inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <BrandMark className="w-6 h-6 shrink-0" />
            <span>A-Level Desk</span>
          </a>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onChangeStudyLevel && (
              <div
                className="inline-flex items-center bg-[#FAF8F4] dark:bg-[#181C24] border border-stone-300 dark:border-stone-700 rounded-lg p-0.5"
                role="group"
                aria-label="Curriculum track"
              >
                {(
                  [
                    { id: 'AS', label: 'AS' },
                    { id: 'A2', label: 'A2' },
                    { id: 'ALL', label: 'All' },
                  ] as Array<{ id: StudyLevel; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeStudyLevel(opt.id)}
                    className={`px-1.5 py-0.5 text-[10px] font-semibold rounded cursor-pointer transition-colors ${
                      studyLevel === opt.id
                        ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                        : 'text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
            <span className="text-[11px] font-mono tabular-nums text-stone-600 dark:text-stone-400 hidden sm:inline-flex items-center gap-1">
              <Clock className="w-3 h-3 text-[var(--accent-ink)]" />
              {formatTimer(timerSeconds)}
            </span>
            <button
              type="button"
              onClick={onToggleTimer}
              aria-label={timerRunning ? 'Pause timer' : 'Start timer'}
              className="p-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] rounded cursor-pointer"
            >
              {timerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={onToggleColorMode}
              aria-label={`Switch to ${colorMode === 'light' ? 'dark' : 'light'} mode`}
              className="p-1.5 bg-[#FAF8F4] dark:bg-[#181C24] border border-stone-300 dark:border-stone-700 rounded-lg text-stone-700 dark:text-stone-300 cursor-pointer"
            >
              {colorMode === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('account')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap inline-flex items-center gap-1 cursor-pointer ${
                activeTab === 'account'
                  ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)] border-transparent'
                  : 'bg-[#FAF8F4] dark:bg-[#181C24] text-stone-800 dark:text-stone-200 border-stone-300 dark:border-stone-700'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span className="max-w-[75px] truncate">{userName || 'Account'}</span>
            </button>
          </div>
        </div>

        <nav
          aria-label="Primary sections"
          className="px-3 flex items-center gap-4 overflow-x-auto no-scrollbar"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-[var(--accent-ink)] border-[var(--accent-solid)]'
                    : 'text-stone-500 dark:text-stone-400 border-transparent'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>
    </>
  );
};
