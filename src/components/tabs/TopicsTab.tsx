import React, { useMemo, useState } from 'react';
import { groupChecklistTopics, TOPICS_DATA } from '../../data/studyData';
import { SUBJECT_CATALOG } from '../../data/subjects';
import type { StudyLevel, TopicConfidence } from '../../types/portal';

interface TopicsTabProps {
  defaultSubjectCode?: string;
  studyLevel?: StudyLevel;
  onChangeStudyLevel?: (level: StudyLevel) => void;
  topicsState: Record<string, Record<string, Exclude<TopicConfidence, 'none'>>>;
  onSetConfidence: (
    subject: string,
    topic: string,
    status: Exclude<TopicConfidence, 'none'>
  ) => void;
}

export const TopicsTab: React.FC<TopicsTabProps> = ({
  defaultSubjectCode,
  studyLevel = 'ALL',
  onChangeStudyLevel,
  topicsState,
  onSetConfidence,
}) => {
  const initialSubject =
    defaultSubjectCode && TOPICS_DATA[defaultSubjectCode] ? defaultSubjectCode : '9701';
  const [subject, setSubject] = useState(initialSubject);
  const [includeMathMechanics, setIncludeMathMechanics] = useState(() => {
    const mathConf = topicsState['9709'] || {};
    return Boolean(mathConf['Mechanics - Kinematics'] || mathConf['Mechanics - Forces']);
  });

  const sections = useMemo(
    () =>
      groupChecklistTopics(subject, {
        studyLevel,
        includeMathMechanics,
      }),
    [includeMathMechanics, studyLevel, subject]
  );

  const visibleTopics = useMemo(
    () => sections.flatMap((s) => s.items.map((item) => item.topic)),
    [sections]
  );

  const conf = topicsState[subject] || {};
  const strongCount = visibleTopics.filter((t) => conf[t] === 'strong').length;
  const midCount = visibleTopics.filter((t) => conf[t] === 'mid').length;
  const weakCount = visibleTopics.filter((t) => conf[t] === 'weak').length;

  let runningIndex = 0;

  return (
    <section className="space-y-6">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end border-b border-stone-200 dark:border-stone-800 pb-4 gap-3">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-stone-500 dark:text-stone-400">
            Syllabus Mastery {studyLevel !== 'ALL' ? `· ${studyLevel} Track` : ''}
          </p>
          <h2 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-50 mt-0.5">
            Topic Confidence Checklist
          </h2>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-1 font-mono tabular-nums">
            {strongCount} Good · {midCount} Okay · {weakCount} Weak · {visibleTopics.length} Visible Chapters
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          {onChangeStudyLevel && (
            <div
              role="group"
              aria-label="Curriculum track filter"
              className="inline-flex bg-white dark:bg-[#14171D] p-0.5 rounded-lg border border-stone-300 dark:border-stone-700 gap-0.5"
            >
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
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    studyLevel === opt.id
                      ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {subject === '9709' && studyLevel !== 'A2' && (
            <label className="px-3 py-1.5 bg-white dark:bg-[#14171D] border border-stone-300 dark:border-stone-700 rounded-lg inline-flex items-center gap-1.5 text-xs text-stone-700 dark:text-stone-300 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={includeMathMechanics}
                onChange={(e) => setIncludeMathMechanics(e.target.checked)}
                className="w-3.5 h-3.5 accent-[var(--accent-solid)]"
              />
              <span>Paper 4 (Mechanics)</span>
            </label>
          )}

          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="flex-1 sm:w-64 bg-white dark:bg-[#14171D] border border-stone-300 dark:border-stone-700 text-xs rounded-lg px-3 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]"
          >
            {SUBJECT_CATALOG.filter((s) => Boolean(TOPICS_DATA[s.code])).map((s) => (
              <option key={s.code} value={s.code}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-6">
        {sections.map((sec) => (
          <div key={sec.section} className="space-y-2.5">
            <div className="flex items-center justify-between gap-3 px-1">
              <h3 className="text-xs font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
                {sec.section}
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-stone-400">
                {sec.items.length} chapter{sec.items.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
              {sec.items.map((item) => {
                runningIndex += 1;
                const topic = item.topic;
                const status = conf[topic] || 'none';
                return (
                  <div
                    key={topic}
                    className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-baseline gap-2.5 min-w-0">
                      <span className="text-xs font-mono tabular-nums text-stone-400 w-5 shrink-0">
                        {String(runningIndex).padStart(2, '0')}
                      </span>
                      <span
                        className="text-xs sm:text-sm font-medium text-stone-900 dark:text-stone-100 truncate"
                        title={topic}
                      >
                        {topic}
                      </span>
                      {studyLevel === 'ALL' && item.level !== 'BOTH' && (
                        <span className="text-[10px] font-mono uppercase text-stone-400 shrink-0">
                          {item.level}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSetConfidence(subject, topic, 'weak')}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                          status === 'weak'
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#FAF8F4] dark:bg-[#0D1015] text-stone-600 dark:text-stone-400 hover:text-rose-700 dark:hover:text-rose-400 border border-stone-200 dark:border-stone-800'
                        }`}
                      >
                        Weak
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetConfidence(subject, topic, 'mid')}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                          status === 'mid'
                            ? 'bg-amber-600 text-white'
                            : 'bg-[#FAF8F4] dark:bg-[#0D1015] text-stone-600 dark:text-stone-400 hover:text-amber-700 dark:hover:text-amber-400 border border-stone-200 dark:border-stone-800'
                        }`}
                      >
                        Okay
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetConfidence(subject, topic, 'strong')}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                          status === 'strong'
                            ? 'bg-emerald-700 dark:bg-emerald-600 text-white'
                            : 'bg-[#FAF8F4] dark:bg-[#0D1015] text-stone-600 dark:text-stone-400 hover:text-emerald-700 dark:hover:text-emerald-400 border border-stone-200 dark:border-stone-800'
                        }`}
                      >
                        Good
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
