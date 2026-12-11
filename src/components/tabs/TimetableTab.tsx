import React, { useState } from 'react';
import { SUBJECT_SCHEDULES, TIMETABLE_MONTHS } from '../../data/studyData';

const SUBJECT_BADGE_STYLES: Record<'chem' | 'phys' | 'math' | 'cs', string> = {
  chem: 'bg-[#E7F1EC] text-[#157A4B] border-[#B9D9C8] dark:bg-[#13261E] dark:text-[#57C49B] dark:border-[#234A38]',
  phys: 'bg-[#EDF3F8] text-[#1D5F8A] border-[#C5D8E8] dark:bg-[#14222E] dark:text-[#7BB7E2] dark:border-[#243D52]',
  math: 'bg-[#FDF8EE] text-[#B4690E] border-[#E5CFA8] dark:bg-[#281F12] dark:text-[#E3A04F] dark:border-[#533D1B]',
  cs: 'bg-[#FDF2F2] text-[#B83232] border-[#E8C5C5] dark:bg-[#2A1515] dark:text-[#F28B82] dark:border-[#522727]',
};

const SUBJECT_TEXT_STYLES: Record<'chem' | 'phys' | 'math' | 'cs', string> = {
  chem: 'text-[#157A4B] dark:text-[#57C49B]',
  phys: 'text-[#1D5F8A] dark:text-[#7BB7E2]',
  math: 'text-[#B4690E] dark:text-[#E3A04F]',
  cs: 'text-[#B83232] dark:text-[#F28B82]',
};

export const TimetableTab: React.FC = () => {
  const [subView, setSubView] = useState<'calendars' | 'schedules'>('calendars');

  return (
    <section className="space-y-5">
      <div className="border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-3 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-[#5A5F58] dark:text-[#9C9F97]">
            Cambridge Zone 4 · Pakistan
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6] mt-0.5">
            May/June 2027 Examination Timetable
          </h2>
        </div>

        <div className="inline-flex bg-[#EDEBE4] dark:bg-[#141615] p-1 rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setSubView('calendars')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
              subView === 'calendars'
                ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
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
                : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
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
              className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] p-5 rounded-[12px] space-y-3.5 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none"
            >
              <div className="flex items-center justify-between border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-2.5">
                <h3 className="font-display text-base font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6]">
                  {month.title}
                </h3>
                <span className="text-xs font-mono tabular-nums text-[var(--accent-ink)]">
                  {month.examCount}
                </span>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-mono text-[#7A7E75] dark:text-[#7E8279] pb-1">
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
                  <span key={`empty-${i}`} className="text-[#C8C5BA] dark:text-[#3A3F3B] py-1.5">
                    --
                  </span>
                ))}
                {Array.from({ length: month.totalDays }, (_, i) => i + 1).map((day) => {
                  const highlight = month.highlights[day];
                  if (!highlight) {
                    return (
                      <span
                        key={day}
                        className="p-1.5 rounded bg-[#FAF9F5] dark:bg-[#141615] text-[#5A5F58] dark:text-[#9C9F97]"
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
                      <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 hidden group-hover:block bg-[#1E211E] dark:bg-[#ECEBE6] text-[#ECEBE6] dark:text-[#1E211E] text-[10px] px-2 py-1 rounded border border-[#2B2F2C] dark:border-[#D8D5CB] whitespace-nowrap z-20 shadow-lg">
                        {highlight.label}
                      </span>
                    </span>
                  );
                })}
              </div>

              <div className="pt-3 text-xs text-[#5A5F58] dark:text-[#9C9F97] space-y-1 border-t border-[#E4E2DA] dark:border-[#2B2F2C]">
                {month.summaryLines.map((line) => (
                  <p key={`${line.date}-${line.text}`}>
                    <strong className={SUBJECT_TEXT_STYLES[line.subject]}>{line.date}:</strong>{' '}
                    <span className="text-[#1E211E] dark:text-[#ECEBE6]">{line.text}</span>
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
              className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] overflow-hidden shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none"
            >
              <div className="px-4 py-3 bg-[#FAF9F5] dark:bg-[#171A18] flex items-center justify-between border-b border-[#E4E2DA] dark:border-[#2B2F2C]">
                <h3 className={`text-sm font-bold ${SUBJECT_TEXT_STYLES[card.subject]}`}>
                  {card.title}
                </h3>
                <span className="text-xs font-mono text-[#5A5F58] dark:text-[#9C9F97]">{card.zone}</span>
              </div>
              <div className="divide-y divide-[#E4E2DA] dark:divide-[#2B2F2C] text-xs">
                {card.papers.map((paper) => (
                  <div
                    key={`${card.title}-${paper.name}`}
                    className="px-4 py-2.5 flex justify-between items-center gap-3"
                  >
                    <div>
                      <p className="font-semibold text-[#1E211E] dark:text-[#ECEBE6]">{paper.name}</p>
                      <p className="text-[#5A5F58] dark:text-[#9C9F97] mt-0.5">{paper.date}</p>
                    </div>
                    <span
                      className={`font-mono text-xs font-bold shrink-0 ${
                        paper.session === 'AM'
                          ? 'text-[#B4690E] dark:text-[#E3A04F]'
                          : 'text-[#1D5F8A] dark:text-[#7BB7E2]'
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
