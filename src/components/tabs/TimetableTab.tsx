import React, { useState } from 'react';
import { SUBJECT_SCHEDULES, TIMETABLE_MONTHS } from '../../data/studyData';

const SUBJECT_BADGE_STYLES: Record<'chem' | 'phys' | 'math' | 'cs', string> = {
  chem: 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40',
  phys: 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/40',
  math: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40',
  cs: 'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40',
};

const SUBJECT_TEXT_STYLES: Record<'chem' | 'phys' | 'math' | 'cs', string> = {
  chem: 'text-emerald-800 dark:text-emerald-400',
  phys: 'text-sky-800 dark:text-sky-400',
  math: 'text-amber-800 dark:text-amber-400',
  cs: 'text-rose-800 dark:text-rose-400',
};

export const TimetableTab: React.FC = () => {
  const [subView, setSubView] = useState<'calendars' | 'schedules'>('calendars');

  return (
    <section className="space-y-5">
      <div className="border-b border-stone-200 dark:border-stone-800 pb-3 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-stone-500 dark:text-stone-400">
            Cambridge Zone 4 · Pakistan
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-stone-900 dark:text-stone-50 mt-0.5">
            May/June 2027 Examination Timetable
          </h2>
        </div>

        <div className="inline-flex bg-white dark:bg-[#14171D] p-1 rounded-lg border border-stone-200 dark:border-stone-800 gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setSubView('calendars')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
              subView === 'calendars'
                ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            Exam Calendars (3)
          </button>
          <button
            type="button"
            onClick={() => setSubView('schedules')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
              subView === 'schedules'
                ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            Paper Schedules ({SUBJECT_SCHEDULES.length})
          </button>
        </div>
      </div>

      {subView === 'calendars' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {TIMETABLE_MONTHS.map((month) => (
            <div
              key={month.title}
              className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 p-5 rounded-xl space-y-3.5"
            >
              <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-800 pb-2.5">
                <h3 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                  {month.title}
                </h3>
                <span className="text-xs font-mono tabular-nums text-[var(--accent-ink)]">
                  {month.examCount}
                </span>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-mono text-stone-400 pb-1">
                <span>M</span>
                <span>T</span>
                <span>W</span>
                <span>T</span>
                <span>F</span>
                <span>S</span>
                <span>S</span>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-xs font-mono tabular-nums">
                {Array.from({ length: month.leadingEmpty }).map((_, i) => (
                  <span key={`empty-${i}`} className="text-stone-300 dark:text-stone-700 py-1.5">
                    --
                  </span>
                ))}
                {Array.from({ length: month.totalDays }, (_, i) => i + 1).map((day) => {
                  const highlight = month.highlights[day];
                  if (!highlight) {
                    return (
                      <span
                        key={day}
                        className="p-1.5 rounded bg-[#FAF8F4] dark:bg-[#0D1015] text-stone-700 dark:text-stone-300"
                      >
                        {day}
                      </span>
                    );
                  }
                  return (
                    <span
                      key={day}
                      title={highlight.label}
                      className={`p-1.5 rounded font-bold border relative group cursor-pointer ${SUBJECT_BADGE_STYLES[highlight.subject]}`}
                    >
                      {day}
                      <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 hidden group-hover:block bg-stone-900 text-white text-[10px] px-2 py-1 rounded border border-stone-700 whitespace-nowrap z-20 shadow-lg">
                        {highlight.label}
                      </span>
                    </span>
                  );
                })}
              </div>

              <div className="pt-3 text-xs text-stone-600 dark:text-stone-400 space-y-1 border-t border-stone-200 dark:border-stone-800">
                {month.summaryLines.map((line) => (
                  <p key={`${line.date}-${line.text}`}>
                    <strong className={SUBJECT_TEXT_STYLES[line.subject]}>{line.date}:</strong>{' '}
                    <span className="text-stone-700 dark:text-stone-300">{line.text}</span>
                  </p>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {SUBJECT_SCHEDULES.map((card) => (
            <div
              key={card.title}
              className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden"
            >
              <div className="px-4 py-3 flex items-center justify-between border-b border-stone-200 dark:border-stone-800">
                <h3 className={`text-sm font-bold ${SUBJECT_TEXT_STYLES[card.subject]}`}>
                  {card.title}
                </h3>
                <span className="text-xs font-mono text-stone-500">{card.zone}</span>
              </div>
              <div className="divide-y divide-stone-200 dark:divide-stone-800 text-xs">
                {card.papers.map((paper) => (
                  <div
                    key={`${card.title}-${paper.name}`}
                    className="px-4 py-2.5 flex justify-between items-center gap-3"
                  >
                    <div>
                      <p className="font-semibold text-stone-900 dark:text-stone-100">{paper.name}</p>
                      <p className="text-stone-500 dark:text-stone-400 mt-0.5">{paper.date}</p>
                    </div>
                    <span
                      className={`font-mono text-xs font-bold shrink-0 ${
                        paper.session === 'AM'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-indigo-700 dark:text-indigo-400'
                      }`}
                    >
                      {paper.session}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
