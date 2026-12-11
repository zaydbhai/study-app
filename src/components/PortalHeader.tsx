import React, { useEffect, useState } from 'react';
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
  Menu,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Sun,
  User,
  X,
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

const MOBILE_PRIMARY_TABS: Array<{
  id: PortalTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'practice', label: 'Papers', icon: FileText },
  { id: 'generator', label: 'Topical', icon: Zap },
  { id: 'checklist', label: 'Topics', icon: CheckSquare },
  { id: 'tracker', label: 'Arena', icon: BarChart3 },
];

const MOBILE_MORE_TABS: Array<{
  id: PortalTab;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'notes', label: 'Notes & Syllabus', subtitle: 'Guides, definitions & formulas', icon: BookOpen },
  { id: 'flashcards', label: 'Flashcards', subtitle: 'Active recall deck', icon: Layers },
  { id: 'timetable', label: 'Timetable', subtitle: 'Exam & weekly schedule', icon: CalendarDays },
  { id: 'account', label: 'Account & Settings', subtitle: 'Profile, targets & backup', icon: User },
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
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  useEffect(() => {
    if (!mobileMoreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMoreOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMoreOpen]);

  const isMoreTabActive =
    activeTab === 'notes' ||
    activeTab === 'flashcards' ||
    activeTab === 'timetable' ||
    activeTab === 'account';

  return (
    <>
      {/* Desktop Sticky Sidebar (slim warm paper rail without nested card boxes) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-[#FAF9F5] dark:bg-[#171A18] border-r border-[#E4E2DA] dark:border-[#2B2F2C] no-print">
        <div className="px-5 py-4 border-b border-[#E4E2DA] dark:border-[#2B2F2C] space-y-2.5">
          <a
            href="#practice"
            onClick={(e) => {
              e.preventDefault();
              onSelectTab('practice');
            }}
            className="font-display text-lg font-semibold text-[#1E211E] dark:text-[#ECEBE6] tracking-tight inline-flex items-center gap-2.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 rounded-md"
          >
            <BrandMark className="w-7 h-7 shrink-0" />
            <span>A-Level Desk</span>
          </a>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#5A5F58] dark:text-[#9C9F97]">
            <span className="inline-flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-[#B4690E] dark:text-[#E3A04F] shrink-0" />
              <strong className="text-[#1E211E] dark:text-[#ECEBE6]">{streak}d</strong> streak
            </span>
            <span className="inline-flex items-center gap-1" title={examSessionLabel}>
              <Calendar className="w-3.5 h-3.5 text-[#7B8077] shrink-0" />
              <strong className="text-[var(--accent-ink)]">{daysToExam}d</strong> left
            </span>
          </div>
        </div>

        <nav aria-label="Primary sections" className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full px-3 py-2 rounded-lg text-[13px] flex items-center gap-2.5 whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 ${
                  isActive
                    ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)] font-semibold'
                    : 'text-[#5A5F58] dark:text-[#9C9F97] font-medium hover:bg-[#EDEBE4]/70 dark:hover:bg-[#222623] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Hairline-divided controls footer (flat, quiet, zero nested boxes) */}
        <div className="border-t border-[#E4E2DA] dark:border-[#2B2F2C] divide-y divide-[#E4E2DA] dark:divide-[#2B2F2C]">
          {onChangeStudyLevel && (
            <div className="px-4 py-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#5A5F58] dark:text-[#9C9F97]">
                  Curriculum
                </span>
                <span className="text-[10px] font-mono font-semibold text-[var(--accent-ink)]">
                  {studyLevel === 'AS' ? 'AS Level' : studyLevel === 'A2' ? 'A2 Level' : 'AS + A2'}
                </span>
              </div>
              <div className="grid grid-cols-3 p-0.5 rounded-lg bg-[#EDEBE4] dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] gap-0.5">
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
                      className={`py-1 px-1 rounded-md text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[var(--accent-ink)] shadow-xs'
                          : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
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
          <div className="px-4 py-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#5A5F58] dark:text-[#9C9F97]">
                <Clock className="w-3.5 h-3.5 text-[var(--accent-ink)] shrink-0" />
                <span>Timer</span>
              </span>
              <span className="font-mono tabular-nums font-semibold text-xs text-[#1E211E] dark:text-[#ECEBE6]">
                {formatTimer(timerSeconds)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onPresetTimer(defaultTimerMinutes)}
                  className="px-2 py-1 text-[11px] font-mono text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-md whitespace-nowrap cursor-pointer"
                >
                  {defaultTimerMinutes}m
                </button>
                <button
                  type="button"
                  onClick={() => onPresetTimer(120)}
                  className="px-2 py-1 text-[11px] font-mono text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-md whitespace-nowrap cursor-pointer"
                >
                  120m
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onToggleTimer}
                  aria-label={timerRunning ? 'Pause timer' : 'Start timer'}
                  className="p-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] rounded-md cursor-pointer hover:opacity-95"
                >
                  {timerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={onResetTimer}
                  aria-label="Reset timer"
                  className="p-1.5 text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-md cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Account & Theme Row */}
          <div className="px-4 py-3 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSelectTab('account')}
              className={`flex-1 min-w-0 px-2.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 ${
                activeTab === 'account'
                  ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)] border-[var(--accent-solid)]/40'
                  : 'bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[#1E211E] dark:text-[#ECEBE6] border-[#E4E2DA] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)]'
              }`}
            >
              <User className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{userName || 'Account'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleColorMode}
              aria-label={`Switch to ${colorMode === 'light' ? 'Ink Dark' : 'Paper Light'} mode`}
              title={colorMode === 'light' ? 'Switch to Ink Dark' : 'Switch to Paper Light'}
              className="p-2 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-lg text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] hover:border-[var(--accent-solid)] shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40"
            >
              {colorMode === 'light' ? (
                <Moon className="w-3.5 h-3.5" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-[#57C49B]" />
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Compact 1-Row Top Bar (<= 48px) */}
      <header className="lg:hidden bg-[#FAF9F5]/95 dark:bg-[#171A18]/95 backdrop-blur border-b border-[#E4E2DA] dark:border-[#2B2F2C] sticky top-0 z-40 no-print">
        <div className="px-3.5 h-12 flex items-center justify-between gap-2">
          <a
            href="#practice"
            onClick={(e) => {
              e.preventDefault();
              onSelectTab('practice');
              setMobileMoreOpen(false);
            }}
            className="font-display text-base font-semibold text-[#1E211E] dark:text-[#ECEBE6] tracking-tight inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <BrandMark className="w-6 h-6 shrink-0" />
            <span>A-Level Desk</span>
          </a>

          <div className="flex items-center gap-1.5 shrink-0">
            {onChangeStudyLevel && (
              <span className="hidden xs:inline-flex px-2 py-1 text-[10px] font-mono font-semibold text-[var(--accent-ink)]">
                {studyLevel === 'ALL' ? 'AS+A2' : studyLevel}
              </span>
            )}
            <button
              type="button"
              onClick={onToggleTimer}
              aria-label={timerRunning ? 'Pause study timer' : 'Start study timer'}
              className="h-9 px-2.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-lg text-[11px] font-mono tabular-nums font-semibold text-[#1E211E] dark:text-[#ECEBE6] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {timerRunning ? (
                <Pause className="w-3.5 h-3.5 text-[var(--accent-ink)] shrink-0" />
              ) : (
                <Play className="w-3.5 h-3.5 text-[var(--accent-ink)] shrink-0" />
              )}
              <span>{formatTimer(timerSeconds)}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectTab('account');
                setMobileMoreOpen(false);
              }}
              aria-label="Account and settings"
              className={`h-9 px-2.5 text-xs font-semibold rounded-lg border whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'account'
                  ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)] border-[var(--accent-solid)]/40'
                  : 'bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[#1E211E] dark:text-[#ECEBE6] border-[#E4E2DA] dark:border-[#2B2F2C]'
              }`}
            >
              <User className="w-3.5 h-3.5 shrink-0" />
              <span className="max-w-[72px] truncate hidden sm:inline">
                {userName || 'Account'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Thumb Navigation Bar */}
      <nav
        aria-label="Mobile primary navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FAF9F5]/95 dark:bg-[#171A18]/95 backdrop-blur border-t border-[#E4E2DA] dark:border-[#2B2F2C] no-print"
      >
        <div className="grid grid-cols-5 h-16 px-1">
          {MOBILE_PRIMARY_TABS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id && !mobileMoreOpen;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setMobileMoreOpen(false);
                }}
                className={`flex flex-col items-center justify-center gap-1 min-h-[48px] text-[11px] font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'text-[var(--accent-ink)]'
                    : 'text-[#5A5F58] dark:text-[#9C9F97]'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="leading-none">{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMoreOpen((o) => !o)}
            aria-expanded={mobileMoreOpen}
            aria-label="More navigation and tools"
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] text-[11px] font-semibold transition-colors cursor-pointer ${
              mobileMoreOpen || isMoreTabActive
                ? 'text-[var(--accent-ink)]'
                : 'text-[#5A5F58] dark:text-[#9C9F97]'
            }`}
          >
            {mobileMoreOpen ? (
              <X className="w-5 h-5 shrink-0" />
            ) : (
              <Menu className="w-5 h-5 shrink-0" />
            )}
            <span className="leading-none">More</span>
          </button>
        </div>
      </nav>

      {/* Mobile "More" Bottom Sheet Drawer */}
      {mobileMoreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-[#141615]/60 backdrop-blur-xs flex items-end no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace menu and settings"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMoreOpen(false);
          }}
        >
          <div className="w-full bg-[#FFFFFF] dark:bg-[#1B1E1C] border-t border-[#E4E2DA] dark:border-[#2B2F2C] rounded-t-3xl p-4 pb-6 space-y-4 max-h-[85dvh] overflow-y-auto shadow-2xl">
            <div className="w-10 h-1 bg-[#D8D5CB] dark:bg-[#2B2F2C] rounded-full mx-auto" />

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[#5A5F58] dark:text-[#9C9F97]">
                <span className="inline-flex items-center gap-1">
                  <Flame className="w-4 h-4 text-[#B4690E] dark:text-[#E3A04F]" />
                  <strong className="text-[#1E211E] dark:text-[#ECEBE6]">{streak}d</strong> streak
                </span>
                <span className="inline-flex items-center gap-1" title={examSessionLabel}>
                  <Calendar className="w-4 h-4 text-[#7B8077]" />
                  <strong className="text-[var(--accent-ink)]">{daysToExam}d</strong> left
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Close menu"
                className="p-2 text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Secondary Pages */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {MOBILE_MORE_TABS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      setMobileMoreOpen(false);
                    }}
                    className={`w-full px-3.5 py-3 rounded-xl border text-left flex items-center gap-3 min-h-[52px] cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)] border-[var(--accent-solid)]/40'
                        : 'bg-[#FAF9F5] dark:bg-[#141615] border-[#E4E2DA] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6]'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0 text-[var(--accent-ink)]" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{item.label}</p>
                      <p className="text-[11px] text-[#5A5F58] dark:text-[#9C9F97] truncate">
                        {item.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Curriculum Track Switcher */}
            {onChangeStudyLevel && (
              <div className="bg-[#FAF9F5] dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono uppercase tracking-wider text-[#5A5F58] dark:text-[#9C9F97]">
                    Curriculum Track
                  </span>
                  <span className="font-mono font-semibold text-[var(--accent-ink)]">
                    {studyLevel === 'AS'
                      ? 'AS Level'
                      : studyLevel === 'A2'
                        ? 'A2 Level'
                        : 'AS + A2'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'AS', label: 'AS' },
                      { id: 'A2', label: 'A2' },
                      { id: 'ALL', label: 'AS + A2' },
                    ] as Array<{ id: StudyLevel; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeStudyLevel(opt.id)}
                      className={`min-h-[42px] rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                        studyLevel === opt.id
                          ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                          : 'bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Timer Presets & Theme Toggle */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="bg-[#FAF9F5] dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-xl p-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[var(--accent-ink)]" />
                  <span className="font-mono tabular-nums text-xs font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                    {formatTimer(timerSeconds)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onPresetTimer(defaultTimerMinutes)}
                    className="min-h-[36px] px-2.5 text-xs font-mono border border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#FFFFFF] dark:bg-[#1B1E1C] rounded-lg text-[#5A5F58] dark:text-[#9C9F97] cursor-pointer"
                  >
                    {defaultTimerMinutes}m
                  </button>
                  <button
                    type="button"
                    onClick={() => onPresetTimer(120)}
                    className="min-h-[36px] px-2.5 text-xs font-mono border border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#FFFFFF] dark:bg-[#1B1E1C] rounded-lg text-[#5A5F58] dark:text-[#9C9F97] cursor-pointer"
                  >
                    120m
                  </button>
                  <button
                    type="button"
                    onClick={onResetTimer}
                    aria-label="Reset timer"
                    className="min-h-[36px] px-2.5 border border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#FFFFFF] dark:bg-[#1B1E1C] rounded-lg text-[#5A5F58] dark:text-[#9C9F97] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={onToggleColorMode}
                className="min-h-[48px] px-3.5 py-2.5 bg-[#FAF9F5] dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-xl flex items-center justify-between text-xs font-semibold text-[#1E211E] dark:text-[#ECEBE6] cursor-pointer"
              >
                <span>Surface Mode</span>
                <span className="inline-flex items-center gap-1.5 text-[var(--accent-ink)]">
                  {colorMode === 'light' ? (
                    <>
                      <Moon className="w-4 h-4" />
                      <span>Ink Dark</span>
                    </>
                  ) : (
                    <>
                      <Sun className="w-4 h-4" />
                      <span>Paper Light</span>
                    </>
                  )}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
