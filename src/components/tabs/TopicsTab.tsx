import React, { useState } from 'react';
import { TOPICS_DATA } from '../../data/studyData';
import { SUBJECT_CATALOG } from '../../data/subjects';
import type { TopicConfidence } from '../../types/portal';

interface TopicsTabProps {
  defaultSubjectCode?: string;
  topicsState: Record<string, Record<string, Exclude<TopicConfidence, 'none'>>>;
  onSetConfidence: (
    subject: string,
    topic: string,
    status: Exclude<TopicConfidence, 'none'>
  ) => void;
}

export const TopicsTab: React.FC<TopicsTabProps> = ({
  defaultSubjectCode,
  topicsState,
  onSetConfidence,
}) => {
  const initialSubject =
    defaultSubjectCode && TOPICS_DATA[defaultSubjectCode] ? defaultSubjectCode : '9701';
  const [subject, setSubject] = useState(initialSubject);
  const topics = TOPICS_DATA[subject] || [];
  const conf = topicsState[subject] || {};

  const strongCount = topics.filter((t) => conf[t] === 'strong').length;
  const midCount = topics.filter((t) => conf[t] === 'mid').length;
  const weakCount = topics.filter((t) => conf[t] === 'weak').length;

  return (
    <section className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end border-b border-stone-200 dark:border-stone-800 pb-4 gap-3">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-stone-500 dark:text-stone-400">
            Syllabus Mastery
          </p>
          <h2 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-50 mt-0.5">
            Topic Confidence Checklist
          </h2>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-1 font-mono tabular-nums">
            {strongCount} Good · {midCount} Okay · {weakCount} Weak · {topics.length} Total Chapters
          </p>
        </div>
        <select
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="w-full sm:max-w-xs bg-white dark:bg-[#14171D] border border-stone-300 dark:border-stone-700 text-xs rounded-lg px-3 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]"
        >
          {SUBJECT_CATALOG.filter((s) => Boolean(TOPICS_DATA[s.code])).map((s) => (
            <option key={s.code} value={s.code}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
        {topics.map((topic, idx) => {
          const status = conf[topic] || 'none';
          return (
            <div
              key={topic}
              className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3"
            >
              <div className="flex items-baseline gap-2.5 min-w-0">
                <span className="text-xs font-mono tabular-nums text-stone-400 w-5 shrink-0">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span className="text-xs sm:text-sm font-medium text-stone-900 dark:text-stone-100 truncate" title={topic}>
                  {topic}
                </span>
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
    </section>
  );
};
