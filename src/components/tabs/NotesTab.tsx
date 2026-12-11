import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, ExternalLink, FileText, Globe, Loader2, Search, X } from 'lucide-react';
import { SUBJECT_CATALOG } from '../../data/subjects';
import { RICH_NOTES } from '../../data/studyData';
import type { RichNote } from '../../types/portal';
import { apiFetch } from '../../utils/api';

interface NotesTabProps {
  searchQuery: string;
  onReadNote: (note: RichNote) => void;
  onOpenPdf: (path: string, title: string) => void;
}

interface OpenNoteChapter {
  title: string;
  shortTitle: string;
  url: string;
  source: string;
  provider?: 'wikibooks' | 'wikipedia';
}

interface OpenNoteContent {
  title: string;
  url: string;
  sourceLabel: string;
  license: string;
  sections: Array<{ heading: string; body: string }>;
}

interface OpenSearchResult {
  title: string;
  url: string;
  source: string;
}

type NoteFilter = 'all' | 'chem' | 'phys' | 'math' | 'cs';

export const NotesTab: React.FC<NotesTabProps> = ({
  searchQuery,
  onReadNote,
  onOpenPdf,
}) => {
  const [notesView, setNotesView] = useState<'open' | 'guides'>('open');
  const [filter, setFilter] = useState<NoteFilter>('all');
  const [chapterPage, setChapterPage] = useState(0);

  // Open-source community library state
  const [openSubject, setOpenSubject] = useState('9701');
  const [chaptersBySubject, setChaptersBySubject] = useState<
    Record<string, { sourceLabel: string; chapters: OpenNoteChapter[] }>
  >({});
  const [loadingIndex, setLoadingIndex] = useState(false);
  const [indexError, setIndexError] = useState('');

  const [openSearchQuery, setOpenSearchQuery] = useState('');
  const [openSearchSource, setOpenSearchSource] = useState<'wikibooks' | 'wikipedia'>('wikibooks');
  const [searchingOpen, setSearchingOpen] = useState(false);
  const [openSearchResults, setOpenSearchResults] = useState<OpenSearchResult[] | null>(null);

  const [readerOpen, setReaderOpen] = useState(false);
  const [readerLoading, setReaderLoading] = useState(false);
  const [readerError, setReaderError] = useState('');
  const [readerContent, setReaderContent] = useState<OpenNoteContent | null>(null);

  useEffect(() => {
    if (chaptersBySubject[openSubject]) return;
    let cancelled = false;
    setLoadingIndex(true);
    setIndexError('');
    (async () => {
      try {
        const res = await apiFetch(
          `/api/open-study?action=notes_index&subject=${encodeURIComponent(openSubject)}`
        );
        if (!res.ok) {
          if (!cancelled) setIndexError('Could not load open-source chapters right now.');
          return;
        }
        const data = (await res.json()) as {
          sourceLabel: string;
          chapters: OpenNoteChapter[];
        };
        if (!cancelled) {
          setChaptersBySubject((prev) => ({
            ...prev,
            [openSubject]: {
              sourceLabel: data.sourceLabel || 'Wikibooks',
              chapters: data.chapters || [],
            },
          }));
        }
      } catch {
        if (!cancelled) setIndexError('Network error loading Wikibooks library.');
      } finally {
        if (!cancelled) setLoadingIndex(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [chaptersBySubject, openSubject]);

  const handleOpenArticle = async (
    title: string,
    source: 'wikibooks' | 'wikipedia' = 'wikibooks'
  ) => {
    setReaderOpen(true);
    setReaderLoading(true);
    setReaderError('');
    setReaderContent(null);
    try {
      const res = await apiFetch(
        `/api/open-study?action=note_content&source=${source}&title=${encodeURIComponent(title)}`
      );
      const data = (await res.json().catch(() => ({}))) as OpenNoteContent & { error?: string };
      if (!res.ok || !data.sections) {
        setReaderError(data.error || 'Could not extract article text.');
        return;
      }
      setReaderContent(data);
    } catch {
      setReaderError('Network error reading open-source chapter.');
    } finally {
      setReaderLoading(false);
    }
  };

  const handleSearchOpenLibrary = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = openSearchQuery.trim();
    if (q.length < 2) {
      setOpenSearchResults(null);
      return;
    }
    setSearchingOpen(true);
    try {
      const res = await apiFetch(
        `/api/open-study?action=search_notes&source=${openSearchSource}&q=${encodeURIComponent(q)}`
      );
      if (!res.ok) {
        setOpenSearchResults([]);
        return;
      }
      const data = (await res.json()) as { results?: OpenSearchResult[] };
      setOpenSearchResults(data.results || []);
    } catch {
      setOpenSearchResults([]);
    } finally {
      setSearchingOpen(false);
    }
  };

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

  const activeLibrary = chaptersBySubject[openSubject];
  const filteredChapters = useMemo(() => {
    const list = activeLibrary?.chapters || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) => c.shortTitle.toLowerCase().includes(q));
  }, [activeLibrary, searchQuery]);

  const CHAPTER_PAGE_SIZE = 9;
  const totalChapterPages = Math.max(1, Math.ceil(filteredChapters.length / CHAPTER_PAGE_SIZE));
  const safeChapterPage = Math.min(chapterPage, totalChapterPages - 1);
  const pagedChapters = filteredChapters.slice(
    safeChapterPage * CHAPTER_PAGE_SIZE,
    (safeChapterPage + 1) * CHAPTER_PAGE_SIZE
  );

  const filterLabels: Array<{ id: NoteFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'chem', label: 'Chemistry' },
    { id: 'phys', label: 'Physics' },
    { id: 'math', label: 'Maths' },
    { id: 'cs', label: 'CS & Syllabus' },
  ];

  return (
    <section className="space-y-5">
      <div className="border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-3 flex flex-col sm:flex-row justify-between items-start sm:items-end gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-[#5A5F58] dark:text-[#9C9F97]">
            Reference Library
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6] mt-0.5">
            Syllabus Guides &amp; Open-Source Notes
          </h2>
        </div>

        <div className="inline-flex bg-[#EDEBE4] dark:bg-[#141615] p-1 rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setNotesView('open')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
              notesView === 'open'
                ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
            }`}
          >
            Open-Source Notes
          </button>
          <button
            type="button"
            onClick={() => setNotesView('guides')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
              notesView === 'guides'
                ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
            }`}
          >
            Syllabus Guides ({filteredNotes.length})
          </button>
        </div>
      </div>

      {/* Official Syllabus PDFs */}
      {notesView === 'guides' && (
      <div className="space-y-4">
        <div className="inline-flex bg-[#EDEBE4] dark:bg-[#141615] p-1 rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] gap-1 overflow-x-auto max-w-full">
          {filterLabels.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3 py-1 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                filter === item.id
                  ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                  : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredNotes.length === 0 ? (
          <div className="col-span-full p-8 text-center text-xs text-[#5A5F58] dark:text-[#9C9F97] bg-[#FFFFFF] dark:bg-[#1B1E1C] rounded-[12px] border border-[#E4E2DA] dark:border-[#2B2F2C]">
            No syllabus guides match your search.
          </div>
        ) : (
          filteredNotes.map((note) => (
            <article
              key={note.title}
              className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] p-6 rounded-[12px] flex flex-col justify-between gap-5 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none"
            >
              <div className="space-y-3">
                <p className="text-xs font-mono text-[#5A5F58] dark:text-[#9C9F97]">
                  <span className="text-[var(--accent-ink)] font-semibold">
                    {note.category.toUpperCase()}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>{note.type}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{note.time}</span>
                </p>

                <div>
                  <h3 className="font-display text-lg font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6] leading-snug">
                    {note.title}
                  </h3>
                  <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] mt-2 leading-relaxed">
                    {note.summary}
                  </p>
                </div>

                <ul className="text-xs text-[#1E211E] dark:text-[#ECEBE6] space-y-1.5 list-disc list-inside pt-3 border-t border-[#E4E2DA] dark:border-[#2B2F2C]">
                  {note.keyPoints.map((kp) => (
                    <li key={kp}>{kp}</li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-[#E4E2DA] dark:border-[#2B2F2C]">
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
                  className="px-3.5 py-2 bg-[#FFFFFF] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
              </div>
            </article>
          ))
        )}
      </div>
      </div>
      )}

      {/* Open-Source Community Library (Wikibooks & Wikipedia · CC BY-SA 4.0) */}
      {notesView === 'open' && (
      <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-5 space-y-4 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[var(--accent-ink)]" />
              <h3 className="text-base font-display font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6]">
                Open-Source Textbook Notes (Wikibooks &amp; Wikipedia)
              </h3>
            </div>
            <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">
              Free-use chapters fetched live from Wikimedia open educational resources under{' '}
              <span className="font-mono">CC BY-SA 4.0</span>.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label
              htmlFor="notes-open-subject"
              className="text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97] whitespace-nowrap"
            >
              Subject:
            </label>
            <select
              id="notes-open-subject"
              value={openSubject}
              onChange={(e) => {
                setOpenSubject(e.target.value);
                setOpenSearchResults(null);
                setChapterPage(0);
              }}
              className="bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs font-semibold rounded-lg px-3 py-1.5 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
            >
              {SUBJECT_CATALOG.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Live Search across Wikibooks / Wikipedia */}
        <form onSubmit={handleSearchOpenLibrary} className="flex flex-wrap items-center gap-2">
          <select
            value={openSearchSource}
            onChange={(e) =>
              setOpenSearchSource(e.target.value === 'wikipedia' ? 'wikipedia' : 'wikibooks')
            }
            aria-label="Open-source search provider"
            className="bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] rounded-lg px-2.5 py-2 text-xs text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
          >
            <option value="wikibooks">Wikibooks</option>
            <option value="wikipedia">Wikipedia</option>
          </select>
          <div className="flex-1 min-w-[200px] relative">
            <input
              type="text"
              value={openSearchQuery}
              onChange={(e) => {
                setOpenSearchQuery(e.target.value);
                if (!e.target.value.trim()) setOpenSearchResults(null);
              }}
              placeholder="Search any A-Level concept across open-source wikis (e.g. Born-Haber, photoelectric)..."
              className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] rounded-lg px-3 py-2 text-xs text-[#1E211E] dark:text-[#ECEBE6] placeholder-[#7A7E75] dark:placeholder-[#7E8279] focus:outline-none focus:border-[var(--accent-solid)]"
            />
          </div>
          <button
            type="submit"
            disabled={searchingOpen}
            className="px-3.5 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <Search className="w-3.5 h-3.5" />
            <span>{searchingOpen ? 'Searching...' : 'Search Library'}</span>
          </button>
          {openSearchResults !== null && (
            <button
              type="button"
              onClick={() => {
                setOpenSearchQuery('');
                setOpenSearchResults(null);
              }}
              className="px-2.5 py-2 text-xs text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
            >
              Reset
            </button>
          )}
        </form>

        {openSearchResults !== null ? (
          <div className="space-y-2">
            <p className="text-xs font-mono text-[#5A5F58] dark:text-[#9C9F97]">
              Search results from {openSearchSource === 'wikipedia' ? 'Wikipedia' : 'Wikibooks'} (
              {openSearchResults.length})
            </p>
            {openSearchResults.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5A5F58] dark:text-[#9C9F97] bg-[#FAF9F5] dark:bg-[#141615] rounded-[10px] border border-[#E4E2DA] dark:border-[#2B2F2C]">
                No open-source articles found for &ldquo;{openSearchQuery}&rdquo;.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {openSearchResults.map((resItem) => (
                  <button
                    key={resItem.title}
                    type="button"
                    onClick={() => void handleOpenArticle(resItem.title, openSearchSource)}
                    className="p-3.5 bg-[#FAF9F5] dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] rounded-[10px] text-left space-y-1 cursor-pointer transition-colors"
                  >
                    <p className="text-xs font-semibold text-[#1E211E] dark:text-[#ECEBE6] line-clamp-2">
                      {resItem.title}
                    </p>
                    <p className="text-[11px] font-mono text-[var(--accent-ink)]">
                      {resItem.source} · Read notes →
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : loadingIndex && !activeLibrary ? (
          <div className="p-8 text-center text-xs text-[#5A5F58] dark:text-[#9C9F97] inline-flex items-center justify-center gap-2 w-full">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-ink)]" />
            <span>Loading {openSubject} chapters from Wikibooks...</span>
          </div>
        ) : indexError && !activeLibrary ? (
          <div className="p-6 text-center text-xs text-[#B83232] dark:text-[#F28B82] bg-[#FDF2F2] dark:bg-[#2A1515] rounded-[10px] border border-[#E8C5C5] dark:border-[#522727]">
            {indexError}
          </div>
        ) : filteredChapters.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#5A5F58] dark:text-[#9C9F97] bg-[#FAF9F5] dark:bg-[#141615] rounded-[10px] border border-[#E4E2DA] dark:border-[#2B2F2C]">
            No Wikibooks chapters match your current filter.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {pagedChapters.map((chap) => (
                <button
                  key={chap.title}
                  type="button"
                  onClick={() => void handleOpenArticle(chap.title, chap.provider || 'wikibooks')}
                  className="p-3.5 bg-[#FAF9F5] dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] rounded-[10px] text-left flex flex-col justify-between gap-2 cursor-pointer transition-colors"
                >
                  <p className="text-xs font-semibold text-[#1E211E] dark:text-[#ECEBE6] leading-snug">
                    {chap.shortTitle}
                  </p>
                  <span className="text-[11px] font-mono text-[var(--accent-ink)]">
                    {chap.source} · Read
                  </span>
                </button>
              ))}
            </div>

            {totalChapterPages > 1 && (
              <div className="flex items-center justify-between pt-2 border-t border-[#E4E2DA] dark:border-[#2B2F2C] text-xs font-mono">
                <span className="text-[#5A5F58] dark:text-[#9C9F97]">
                  Page {safeChapterPage + 1} of {totalChapterPages} · {filteredChapters.length} chapters
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeChapterPage <= 0}
                    onClick={() => setChapterPage((p) => Math.max(0, p - 1))}
                    className="px-2.5 py-1 bg-[#FFFFFF] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] rounded-md inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer disabled:cursor-default"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    disabled={safeChapterPage >= totalChapterPages - 1}
                    onClick={() => setChapterPage((p) => Math.min(totalChapterPages - 1, p + 1))}
                    className="px-2.5 py-1 bg-[#FFFFFF] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] rounded-md inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer disabled:cursor-default"
                  >
                    <span>Next</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {/* Open-Source Reader Modal */}
      {readerOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#141615]/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Open-source notes reader"
        >
          <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 bg-[#FAF9F5] dark:bg-[#171A18] border-b border-[#E4E2DA] dark:border-[#2B2F2C] flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent-ink)]">
                  {readerContent
                    ? `${readerContent.sourceLabel} · ${readerContent.license}`
                    : 'Open-Source Library'}
                </p>
                <h3 className="font-display text-base sm:text-lg font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6] truncate">
                  {readerContent?.title || 'Loading article...'}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {readerContent?.url && (
                  <a
                    href={readerContent.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs font-semibold rounded-lg text-[#1E211E] dark:text-[#ECEBE6] hover:border-[var(--accent-solid)] inline-flex items-center gap-1.5"
                  >
                    <span>Source</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setReaderOpen(false)}
                  aria-label="Close reader"
                  className="p-1.5 text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {readerLoading ? (
                <div className="py-12 text-center text-xs text-[#5A5F58] dark:text-[#9C9F97] inline-flex items-center justify-center gap-2 w-full">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-ink)]" />
                  <span>Fetching live open-source content...</span>
                </div>
              ) : readerError ? (
                <div className="p-4 text-xs text-[#B83232] dark:text-[#F28B82] bg-[#FDF2F2] dark:bg-[#2A1515] rounded-[10px] border border-[#E8C5C5] dark:border-[#522727]">
                  {readerError}
                </div>
              ) : readerContent ? (
                readerContent.sections.map((sec, i) => (
                  <section key={`${sec.heading}-${i}`} className="space-y-2">
                    <h4 className="font-display text-base font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6] border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-1.5">
                      {sec.heading}
                    </h4>
                    <div className="text-sm text-[#1E211E] dark:text-[#ECEBE6] leading-relaxed whitespace-pre-line">
                      {sec.body}
                    </div>
                  </section>
                ))
              ) : null}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
