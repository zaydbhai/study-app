import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Columns2,
  Layers,
  Sparkles,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import type { PortalTab } from '../types/portal';

interface OnboardingTourProps {
  open: boolean;
  userName: string;
  onSelectTab: (tab: PortalTab) => void;
  onComplete: () => void;
}

interface TourStep {
  title: string;
  eyebrow: string;
  targetTab: PortalTab;
  description: string;
  highlights: string[];
  icon: React.ReactNode;
}

const TOUR_STEPS: TourStep[] = [
  {
    eyebrow: 'Welcome to A-Level Desk',
    title: 'Your Unified Cambridge AS & A-Level Workspace',
    targetTab: 'practice',
    description:
      'Built for focused exam preparation across Sciences (9700/9701/9702), Maths (9709/9231), Computer Science (9608/9618), and Commerce (9708/9609/9706) — with a persistent study timer and exam countdown up top.',
    highlights: [
      'Automatic study-minute tracking from the top bar timer',
      'Instant Paper Light / Ink Dark switching with custom accents',
      'Your progress, logs, and decks sync across sessions',
    ],
    icon: <Sparkles className="w-5 h-5" />,
  },
  {
    eyebrow: 'Past Paper Vault',
    title: 'Split-Screen Solver & Interactive MCQ Papers',
    targetTab: 'practice',
    description:
      'Open Question Papers side-by-side with their Mark Scheme inside the Split Solver, launch official Interactive MCQ runs, or open Inserts, Confidential Instructions & Thresholds.',
    highlights: [
      'Companion Question Paper, Mark Scheme, Insert, Conf. Instructions, Examiner Report & Threshold links',
      'Official Grade Threshold evaluation across all Cambridge syllabus codes',
      'Keyboard-friendly PDF viewer with synced recent history',
    ],
    icon: <Columns2 className="w-5 h-5" />,
  },
  {
    eyebrow: 'Syllabus Confidence',
    title: 'Syllabus Topics Tracker',
    targetTab: 'checklist',
    description:
      'Audit every syllabus topic chapter-by-chapter as Weak, Mid, or Strong so weak areas surface automatically inside your Stats dashboard.',
    highlights: [
      'Coverage across all core A-Level codes',
      'Instant filtering between Weak, Mid, and Strong focus points',
    ],
    icon: <ClipboardCheck className="w-5 h-5" />,
  },
  {
    eyebrow: 'Open-Source Notes',
    title: 'Syllabus Guides + Wikibooks Textbook Library',
    targetTab: 'notes',
    description:
      'Read official syllabus PDFs at the top and explore live open-source Wikibooks & Wikipedia textbook chapters below (licensed CC BY-SA 4.0).',
    highlights: [
      'Search across Wikibooks and Wikipedia without leaving your desk',
      'Distraction-free section reader with direct Wikimedia source links',
    ],
    icon: <BookOpen className="w-5 h-5" />,
  },
  {
    eyebrow: 'Active Recall',
    title: 'Open-Source Wikipedia Flashcards',
    targetTab: 'flashcards',
    description:
      'Flip through live concept decks pulled directly from Wikipedia articles, filter down to cards needing practice, or pull in any new concept on demand.',
    highlights: [
      'Smooth flip cards with Space / Arrow keyboard shortcuts',
      'Mark cards "Got It" or "Practice Again" — synced to your account',
    ],
    icon: <Layers className="w-5 h-5" />,
  },
  {
    eyebrow: 'Topical Past Paper Engine',
    title: 'Multi-Topic Worksheets & Auto-Graded MCQs',
    targetTab: 'generator',
    description:
      'Select multiple syllabus topics at once, drill Paper 1 MCQs with instant A/B/C/D grading, tag mistake types, and push misses straight to your Review Deck.',
    highlights: [
      'One-click A/B/C/D checking auto-marks right answers solved & flags misses',
      'Tag errors by Concept Gap, Missing MS Keyword, Calculation Slip, or Misread Question',
    ],
    icon: <Zap className="w-5 h-5" />,
  },
  {
    eyebrow: 'Anti-Cheat Analytics & Sprints',
    title: 'Daily Verified Sprints, Study Circles & Topic Heatmap',
    targetTab: 'tracker',
    description:
      'Compete fairly on 10-question Daily Paper 1 Sprints graded strictly on the server, create private invite-only Study Circles with friends, and inspect your Topic Mastery Heatmap.',
    highlights: [
      'Zero answer leakage before sprint submission — fair ranked leaderboards',
      'One-click "Drill Weakest Topics" pre-loads the Generator with your lowest-mastery chapters',
    ],
    icon: <Trophy className="w-5 h-5" />,
  },
  {
    eyebrow: 'Exam Countdown',
    title: 'Timetable & Quick Tour Replay',
    targetTab: 'timetable',
    description:
      'Keep key Cambridge exam dates handy in Timetable, and replay this interactive tour anytime from your Account settings.',
    highlights: [
      'Everything saves to your encrypted account automatically',
      'You are ready to start practicing!',
    ],
    icon: <Calendar className="w-5 h-5" />,
  },
];

export const OnboardingTour: React.FC<OnboardingTourProps> = ({
  open,
  userName,
  onSelectTab,
  onComplete,
}) => {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!open) return;
    setStepIdx(0);
    onSelectTab(TOUR_STEPS[0].targetTab);
  }, [onSelectTab, open]);

  if (!open) return null;

  const step = TOUR_STEPS[stepIdx];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TOUR_STEPS.length - 1;
  const progressPct = Math.round(((stepIdx + 1) / TOUR_STEPS.length) * 100);

  const goToStep = (nextIdx: number) => {
    const bounded = Math.max(0, Math.min(TOUR_STEPS.length - 1, nextIdx));
    setStepIdx(bounded);
    onSelectTab(TOUR_STEPS[bounded].targetTab);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#141615]/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Workspace feature tour"
    >
      <div
        key={stepIdx}
        className="tour-step-enter bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] w-full max-w-xl shadow-2xl overflow-hidden"
      >
        {/* Top progress rail */}
        <div className="h-1 bg-[#E4E2DA] dark:bg-[#2B2F2C]">
          <div
            className="h-full bg-[var(--accent-solid)] transition-[width] duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[var(--accent-wash)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
                {step.icon}
              </div>
              <div>
                <p className="text-[11px] font-mono uppercase tracking-widest text-[var(--accent-ink)]">
                  {step.eyebrow} · {stepIdx + 1}/{TOUR_STEPS.length}
                </p>
                <h3 className="font-display text-lg sm:text-xl font-medium text-[#1E211E] dark:text-[#ECEBE6] leading-snug">
                  {isFirst && userName ? `Hi ${userName} — ${step.title}` : step.title}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={onComplete}
              aria-label="Skip walkthrough"
              className="p-1.5 text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-sm text-[#5A5F58] dark:text-[#9C9F97] leading-relaxed">
            {step.description}
          </p>

          <ul className="space-y-2 bg-[#FAF9F5] dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-lg p-3.5">
            {step.highlights.map((h) => (
              <li
                key={h}
                className="flex items-start gap-2 text-xs text-[#1E211E] dark:text-[#ECEBE6]"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-ink)] shrink-0 mt-0.5" />
                <span>{h}</span>
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E4E2DA] dark:border-[#2B2F2C]">
            <button
              type="button"
              onClick={onComplete}
              className="text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
            >
              Skip Tour
            </button>

            <div className="flex items-center gap-2">
              {!isFirst && (
                <button
                  type="button"
                  onClick={() => goToStep(stepIdx - 1)}
                  className="px-3.5 py-2 bg-[#FAF9F5] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (isLast) {
                    onSelectTab('practice');
                    onComplete();
                  } else {
                    goToStep(stepIdx + 1);
                  }
                }}
                className="px-4 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>{isLast ? 'Start Studying' : 'Next Feature'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
