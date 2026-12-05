import React, { useMemo, useState } from 'react';
import { BookOpen, FileText } from 'lucide-react';
import { RICH_NOTES } from '../../data/studyData';
import type { RichNote } from '../../types/portal';

interface NotesTabProps {
  searchQuery: string;
  onReadNote: (note: RichNote) => void;
  onOpenPdf: (path: string, title: string) => void;
}

type NoteFilter = 'all' | 'chem' | 'phys' | 'math' | 'cs';

export const NotesTab: React.FC<NotesTabProps> = ({
  searchQuery,
  onReadNote,
  onOpenPdf,
}) => {
  const [filter, setFilter] = useState<NoteFilter>('all');

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return RICH_NOTES.filter((n) => {
      if (filter !== 'all' && n.category !== filter) return false;
      if (
        q &&
        !`${n.title} ${n.summary} ${n.keyPoints.join(' ')} ${n.category}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [filter, searchQuery]);

  const filterLabels: Array<{ id: NoteFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'chem', label: 'Chemistry' },
    { id: 'phys', label: 'Physics' },
    { id: 'math', label: 'Maths' },
    { id: 'cs', label: 'CS & Syllabus' },
  ];

  return (
    <section className="space-y-6">
      <div className="border-b border-stone-200 dark:border-stone-800 pb-4 flex flex-col sm:flex-row justify-between items-start sm:items-end gap-3">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-stone-500 dark:text-stone-400">
            Reference Library
          </p>
          <h2 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-50 mt-0.5">
            Syllabus Guides &amp; Notes
          </h2>
        </div>

        <div className="inline-flex bg-white dark:bg-[#14171D] p-1 rounded-lg border border-stone-200 dark:border-stone-800 gap-1 overflow-x-auto max-w-full">
          {filterLabels.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3 py-1 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                filter === item.id
                  ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredNotes.length === 0 ? (
          <div className="col-span-full p-8 text-center text-xs text-stone-500 dark:text-stone-400 bg-white dark:bg-[#14171D] rounded-xl border border-stone-200 dark:border-stone-800">
            No reference notes match your search.
          </div>
        ) : (
          filteredNotes.map((note) => (
            <article
              key={note.title}
              className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 p-6 rounded-xl flex flex-col justify-between gap-5"
            >
              <div className="space-y-3">
                <p className="text-xs font-mono text-stone-500 dark:text-stone-400">
                  <span className="text-[var(--accent-ink)] font-semibold">
                    {note.category.toUpperCase()}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>{note.type}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{note.time}</span>
                </p>

                <div>
                  <h3 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50 leading-snug">
                    {note.title}
                  </h3>
                  <p className="text-xs text-stone-600 dark:text-stone-400 mt-2 leading-relaxed">
                    {note.summary}
                  </p>
                </div>

                <ul className="text-xs text-stone-700 dark:text-stone-300 space-y-1.5 list-disc list-inside pt-3 border-t border-stone-200 dark:border-stone-800">
                  {note.keyPoints.map((kp) => (
                    <li key={kp}>{kp}</li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-stone-200 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => onReadNote(note)}
                  className="flex-1 py-2 px-3 bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-90 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Read Guide</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPdf(note.path, note.title)}
                  aria-label={`Open ${note.title} PDF`}
                  className="px-3.5 py-2 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
};
