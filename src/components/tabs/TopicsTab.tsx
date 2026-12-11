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
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-4 gap-3">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-[#5A5F58] dark:text-[#9C9F97]">
            Syllabus Mastery {studyLevel !== 'ALL' ? `· ${studyLevel} Track` : ''}
          </p>
          <h2 className="font-display text-2xl font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6] mt-0.5">
            Topic Confidence Checklist
          </h2>
          <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] mt-1 font-mono tabular-nums">
            {strongCount} Good · {midCount} Okay · {weakCount} Weak · {visibleTopics.length} Visible Chapters
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          {onChangeStudyLevel && (
            <div
              role="group"
              aria-label="Curriculum track filter"
              className="inline-flex bg-[#EDEBE4] dark:bg-[#141615] p-0.5 rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] gap-0.5"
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
                      : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {subject === '9709' && studyLevel !== 'A2' && (
            <label className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] rounded-lg inline-flex items-center gap-1.5 text-xs text-[#1E211E] dark:text-[#ECEBE6] cursor-pointer whitespace-nowrap">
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
            className="flex-1 sm:w-64 bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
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
              <h3 className="text-xs font-mono uppercase tracking-wider text-[#5A5F58] dark:text-[#9C9F97]">
                {sec.section}
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-[#7A7E75] dark:text-[#7E8279]">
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
                    className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] px-4 py-3 flex items-center justify-between gap-3 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none"
                  >
                    <div className="flex items-baseline gap-2.5 min-w-0">
                      <span className="text-xs font-mono tabular-nums text-[#7A7E75] dark:text-[#7E8279] w-5 shrink-0">
                        {String(runningIndex).padStart(2, '0')}
                      </span>
                      <span
                        className="text-xs sm:text-sm font-medium text-[#1E211E] dark:text-[#ECEBE6] truncate"
                        title={topic}
                      >
                        {topic}
                      </span>
                      {studyLevel === 'ALL' && item.level !== 'BOTH' && (
                        <span className="text-[10px] font-mono uppercase text-[#7A7E75] dark:text-[#7E8279] shrink-0">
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
                            ? 'bg-[#B83232] text-white'
                            : 'bg-[#EDEBE4] dark:bg-[#141615] text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#B83232] dark:hover:text-[#F28B82] border border-[#D8D5CB] dark:border-[#2B2F2C]'
                        }`}
                      >
                        Weak
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetConfidence(subject, topic, 'mid')}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                          status === 'mid'
                            ? 'bg-[#B4690E] text-white'
                            : 'bg-[#EDEBE4] dark:bg-[#141615] text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#B4690E] dark:hover:text-[#E3A04F] border border-[#D8D5CB] dark:border-[#2B2F2C]'
                        }`}
                      >
                        Okay
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetConfidence(subject, topic, 'strong')}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                          status === 'strong'
                            ? 'bg-[#157A4B] dark:bg-[#2FA87C] text-white dark:text-[#0B1913]'
                            : 'bg-[#EDEBE4] dark:bg-[#141615] text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#157A4B] dark:hover:text-[#57C49B] border border-[#D8D5CB] dark:border-[#2B2F2C]'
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
