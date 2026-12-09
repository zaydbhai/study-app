import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Columns2,
  Dices,
  FileText,
  FolderSearch,
  History,
  RefreshCw,
  SlidersHorizontal,
  Star,
  Zap,
} from 'lucide-react';
import { evaluateCambridgeGrade } from '../../data/gradeThresholds';
import { SUBJECT_NAMES } from '../../data/subjects';
import type { FlaggedPaper, GroupedPaperItem, PaperLog, RecentPaper, StudyLevel } from '../../types/portal';
import { apiFetch } from '../../utils/api';

interface PracticeTabProps {
  searchQuery: string;
  defaultSubjectCode?: string;
  studyLevel?: StudyLevel;
  onChangeStudyLevel?: (level: StudyLevel) => void;
  compact?: boolean;
  logs: PaperLog[];
  flagged: FlaggedPaper[];
  recentPapers: RecentPaper[];
  onToggleFlag: (code: string, name: string) => void;
  onOpenPdf: (path: string, name: string, code: string) => void;
  onOpenSplit: (group: GroupedPaperItem) => void;
  onOpenMcq: (vCode: string, name: string, pdfPath?: string | null, msPath?: string | null) => void;
  onOpenLog: (name: string) => void;
  onNotify: (msg: string) => void;
}

type CompletionFilter = 'all' | 'unattempted' | 'completed';
type ViewMode = 'grouped' | 'files';

interface ScannedPaperItem {
  code: string;
  name: string;
  subject: string;
  year: string;
  session: string;
  paper: string;
  variant: string;
  category: string;
  fullPath: string;
  vCode: string;
  isP1: boolean;
  isChemOrPhys: boolean;
  isMcq?: boolean;
}

interface PapersApiResponse {
  sourceFound: boolean;
  totalIndexed: number;
  totalMatched: number;
  papers: ScannedPaperItem[];
  groupedPapers?: GroupedPaperItem[];
  randomPaper?: ScannedPaperItem | null;
  randomGroup?: GroupedPaperItem | null;
  facets?: {
    subjects: string[];
    years: string[];
    sessions: string[];
    variants: string[];
    categories: string[];
  };
  error?: string;
}

const SUBJECT_LABELS: Record<string, string> = {
  ...SUBJECT_NAMES,
  other: 'Other / General',
};

const SESSION_LABELS: Record<string, string> = {
  Spring: 'Spring (Feb/Mar)',
  Summer: 'Summer (May/June)',
  Winter: 'Winter (Oct/Nov)',
  Specimen: 'Specimen',
};

const PAGE_SIZE = 12;

export const PracticeTab: React.FC<PracticeTabProps> = ({
  searchQuery,
  defaultSubjectCode,
  studyLevel = 'ALL',
  onChangeStudyLevel,
  compact = false,
  logs,
  flagged,
  recentPapers,
  onToggleFlag,
  onOpenPdf,
  onOpenSplit,
  onOpenMcq,
  onOpenLog,
  onNotify,
}) => {
  const [subject, setSubject] = useState<string>(defaultSubjectCode || 'all');
  const [year, setYear] = useState<string>('all');
  const [session, setSession] = useState<string>('all');
  const [variant, setVariant] = useState<string>('all');
  const [category, setCategory] = useState<string>('all');
  const [completionFilter, setCompletionFilter] = useState<CompletionFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('grouped');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [papers, setPapers] = useState<ScannedPaperItem[]>([]);
  const [groupedPapers, setGroupedPapers] = useState<GroupedPaperItem[]>([]);
  const [facets, setFacets] = useState<NonNullable<PapersApiResponse['facets']>>({
    subjects: ['9709', '9702', '9701', '9700', '9708', '9609', '9706', '9618', '9608', '9231'],
    years: [],
    sessions: ['Spring', 'Summer', 'Winter'],
    variants: ['1', '2', '3'],
    categories: [
      'Question Papers',
      'Mark Schemes',
      'Examiner Reports',
      'Grade Thresholds',
      'Inserts',
      'Confidential Instructions',
    ],
  });
  const [totalIndexed, setTotalIndexed] = useState(0);
  const [totalMatched, setTotalMatched] = useState(0);
  const [sourceFound, setSourceFound] = useState(true);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [rescanning, setRescanning] = useState(false);
  const [loadError, setLoadError] = useState('');
  const didValidateDefaultSubject = useRef(false);

  const buildQueryUrl = useCallback(
    (opts: {
      subj?: string;
      yr?: string;
      sess?: string;
      varnt?: string;
      cat?: string;
      q?: string;
      offset?: number;
      refresh?: boolean;
      random?: boolean;
      mode?: ViewMode;
    }) => {
      const qs = new URLSearchParams();
      qs.set('subject', opts.subj ?? subject);
      qs.set('year', opts.yr ?? year);
      qs.set('session', opts.sess ?? session);
      qs.set('variant', opts.varnt ?? variant);
      qs.set('category', opts.cat ?? category);
      if (studyLevel !== 'ALL') {
        qs.set('study_level', studyLevel);
      }
      if ((opts.q ?? searchQuery).trim()) {
        qs.set('q', (opts.q ?? searchQuery).trim());
      }
      qs.set('limit', String(PAGE_SIZE));
      qs.set('offset', String(opts.offset ?? 0));
      if ((opts.mode ?? viewMode) === 'grouped') qs.set('grouped', '1');
      if (opts.refresh) qs.set('refresh', '1');
      if (opts.random) qs.set('random', '1');
      return `/api/papers?${qs.toString()}`;
    },
    [subject, year, session, variant, category, studyLevel, searchQuery, viewMode]
  );

  const fetchPapers = useCallback(
    async (opts?: { refresh?: boolean; targetPage?: number; subjectOverride?: string }) => {
      const requestedPage = opts?.targetPage ?? page;
      if (opts?.refresh) {
        setRescanning(true);
      } else {
        setLoading(true);
      }
      setLoadError('');

      try {
        const url = buildQueryUrl({
          subj: opts?.subjectOverride,
          offset: requestedPage * PAGE_SIZE,
          refresh: opts?.refresh,
        });
        const res = await apiFetch(url);
        const data = (await res.json().catch(() => ({}))) as PapersApiResponse;
        if (!res.ok) {
          setLoadError(data.error || `Failed to load papers (HTTP ${res.status}).`);
          return;
        }

        setSourceFound(Boolean(data.sourceFound));
        setTotalIndexed(Number(data.totalIndexed || 0));
        setTotalMatched(Number(data.totalMatched || 0));
        if (data.facets) {
          setFacets(data.facets);
          if (
            !didValidateDefaultSubject.current &&
            (opts?.subjectOverride ?? subject) !== 'all' &&
            data.totalIndexed > 0 &&
            data.totalMatched === 0
          ) {
            didValidateDefaultSubject.current = true;
            setSubject('all');
            return;
          }
          didValidateDefaultSubject.current = true;
        }

        if (viewMode === 'grouped') {
          setGroupedPapers(data.groupedPapers || []);
        } else {
          setPapers(data.papers || []);
        }
      } catch {
        setLoadError('Unable to reach server paper index.');
      } finally {
        setLoading(false);
        setRescanning(false);
      }
    },
    [buildQueryUrl, page, subject, viewMode]
  );

  useEffect(() => {
    setPage(0);
  }, [subject, year, session, variant, category, studyLevel, searchQuery, viewMode]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchPapers({ targetPage: page });
    }, searchQuery ? 200 : 0);
    return () => window.clearTimeout(timer);
  }, [fetchPapers, page, searchQuery]);

  const matchesLog = useCallback(
    (itemName: string, itemCode: string, altCodes?: string[]) => {
      return logs.some((l) => {
        if (l.name === itemName || l.name.startsWith(itemName) || l.name.includes(itemCode)) {
          return true;
        }
        return (altCodes || []).some((c) => c && l.name.includes(c));
      });
    },
    [logs]
  );

  const visibleGroups = useMemo(() => {
    return groupedPapers.filter((g) => {
      const done = matchesLog(g.name, g.code, [g.qp?.code || '', g.ms?.code || '']);
      if (completionFilter === 'unattempted' && done) return false;
      if (completionFilter === 'completed' && !done) return false;
      return true;
    });
  }, [groupedPapers, matchesLog, completionFilter]);

  const visiblePapers = useMemo(() => {
    return papers.filter((p) => {
      const done = matchesLog(p.name, p.code);
      if (completionFilter === 'unattempted' && done) return false;
      if (completionFilter === 'completed' && !done) return false;
      return true;
    });
  }, [papers, matchesLog, completionFilter]);

  const handleRoulette = async () => {
    try {
      const res = await apiFetch(buildQueryUrl({ random: true }));
      const data = (await res.json().catch(() => ({}))) as PapersApiResponse;
      if (viewMode === 'grouped') {
        const picked = data.randomGroup;
        if (!picked) {
          onNotify('No past papers available in resources folder yet.');
          return;
        }
        if (picked.subject) setSubject(picked.subject);
        if (picked.year) setYear(picked.year);
        if (picked.session) setSession(picked.session);
        if (picked.variant) setVariant(picked.variant);
        onNotify(`Roulette picked: ${picked.name} (${picked.code})`);
        return;
      }

      const picked = data.randomPaper;
      if (!picked) {
        onNotify('No past papers available in resources folder yet.');
        return;
      }
      if (picked.subject) setSubject(picked.subject);
      if (picked.year) setYear(picked.year);
      if (picked.session) setSession(picked.session);
      if (picked.variant) setVariant(picked.variant);
      if (picked.category) setCategory(picked.category);
      onNotify(`Roulette picked: ${picked.name} (${picked.code})`);
    } catch {
      onNotify('Could not pick a random paper right now.');
    }
  };

  const resetFilters = () => {
    setSubject('all');
    setYear('all');
    setSession('all');
    setVariant('all');
    setCategory('all');
    setCompletionFilter('all');
  };

  const activeCount = viewMode === 'grouped' ? visibleGroups.length : visiblePapers.length;
  const activeFilterCount = [
    subject !== 'all',
    year !== 'all',
    session !== 'all',
    variant !== 'all',
    category !== 'all',
  ].filter(Boolean).length;
  const totalPages = Math.max(1, Math.ceil(totalMatched / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const startRow = totalMatched === 0 ? 0 : safePage * PAGE_SIZE + 1;
  const endRow = Math.min(totalMatched, (safePage + 1) * PAGE_SIZE);

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-stone-200 dark:border-stone-800 pb-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-stone-500 dark:text-stone-400">
            Resources Archive · {totalIndexed.toLocaleString()} PDFs Indexed
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-stone-900 dark:text-stone-50 mt-0.5">
            Past Paper Practice
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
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
          <span className="text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
            {totalMatched === 0
              ? '0 results'
              : `${startRow}–${endRow} of ${totalMatched.toLocaleString()} ${
                  viewMode === 'grouped' ? 'sets' : 'files'
                }`}
          </span>
          {totalPages > 1 && (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 0 || loading}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                aria-label="Previous page"
                className="p-1.5 bg-white dark:bg-[#14171D] border border-stone-300 dark:border-stone-700 rounded-lg text-stone-700 dark:text-stone-300 disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 text-xs font-mono tabular-nums text-stone-700 dark:text-stone-300">
                {safePage + 1}/{totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages - 1 || loading}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                aria-label="Next page"
                className="p-1.5 bg-white dark:bg-[#14171D] border border-stone-300 dark:border-stone-700 rounded-lg text-stone-700 dark:text-stone-300 disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {recentPapers.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pb-1">
          <span className="text-xs font-medium text-stone-500 dark:text-stone-400 inline-flex items-center gap-1.5 mr-1">
            <History className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
            Recent:
          </span>
          {recentPapers.map((p) => (
            <button
              key={p.code}
              type="button"
              onClick={() => onOpenPdf(p.path, p.name, p.code)}
              className="px-3 py-1 bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 hover:border-[var(--accent-solid)] rounded-lg text-xs text-stone-800 dark:text-stone-200 inline-flex items-center gap-1.5 transition-colors truncate max-w-xs cursor-pointer"
            >
              <FileText className="w-3 h-3 text-[var(--accent-ink)] shrink-0" />
              <span className="truncate">{p.name}</span>
            </button>
          ))}
        </div>
      )}

      {/* Mobile Quick Filter Bar + Roulette */}
      <div className="sm:hidden flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMobileFiltersOpen((o) => !o)}
          className="flex-1 min-h-[42px] px-3.5 py-2 bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-semibold text-stone-800 dark:text-stone-200 flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[var(--accent-ink)]" />
            <span>{mobileFiltersOpen ? 'Hide Filters' : 'Filters'}</span>
          </span>
          <span className="font-mono text-[11px] text-stone-500 dark:text-stone-400">
            {subject !== 'all' ? subject : 'All'}
            {activeFilterCount > 0 ? ` · ${activeFilterCount} active` : ''}
          </span>
        </button>
        <button
          type="button"
          onClick={handleRoulette}
          className="min-h-[42px] px-3.5 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <Dices className="w-4 h-4" />
          <span>Roulette</span>
        </button>
      </div>

      <div
        className={`bg-white dark:bg-[#14171D] p-4 rounded-xl border border-stone-200 dark:border-stone-800 ${
          mobileFiltersOpen ? 'grid' : 'hidden'
        } sm:grid grid-cols-2 sm:grid-cols-6 gap-3`}
      >
        <div>
          <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
            Subject
          </label>
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-xs rounded-lg px-2.5 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]"
          >
            <option value="all">All Subjects</option>
            {facets.subjects.map((sub) => (
              <option key={sub} value={sub}>
                {SUBJECT_LABELS[sub] || sub}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
            Year
          </label>
          <select
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-xs rounded-lg px-2.5 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]"
          >
            <option value="all">All Years</option>
            {facets.years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
            Session
          </label>
          <select
            value={session}
            onChange={(e) => setSession(e.target.value)}
            className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-xs rounded-lg px-2.5 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]"
          >
            <option value="all">All Sessions</option>
            {facets.sessions.map((s) => (
              <option key={s} value={s}>
                {SESSION_LABELS[s] || s}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
            Variant
          </label>
          <select
            value={variant}
            onChange={(e) => setVariant(e.target.value)}
            className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-xs rounded-lg px-2.5 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]"
          >
            <option value="all">All Variants</option>
            {facets.variants.map((v) => (
              <option key={v} value={v}>
                Variant {v}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
            Document
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-xs rounded-lg px-2.5 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]"
          >
            <option value="all">All Documents</option>
            {facets.categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col justify-end">
          <button
            type="button"
            onClick={handleRoulette}
            className="w-full py-2 px-3 bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-90 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Dices className="w-3.5 h-3.5" />
            <span>Roulette</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-white dark:bg-[#14171D] p-1 rounded-lg border border-stone-200 dark:border-stone-800 gap-1">
            {(['grouped', 'files'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  viewMode === m
                    ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                {m === 'grouped' ? 'Grouped (QP + MS)' : 'All PDFs'}
              </button>
            ))}
          </div>

          <div className="inline-flex bg-white dark:bg-[#14171D] p-1 rounded-lg border border-stone-200 dark:border-stone-800 gap-1">
            {(['all', 'unattempted', 'completed'] as const).map((filter) => (
              <button
                key={filter}
                type="button"
                onClick={() => setCompletionFilter(filter)}
                className={`px-3 py-1 text-xs font-semibold rounded-md capitalize transition-colors cursor-pointer ${
                  completionFilter === filter
                    ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                {filter}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {(subject !== 'all' ||
            year !== 'all' ||
            session !== 'all' ||
            variant !== 'all' ||
            category !== 'all') && (
            <button
              type="button"
              onClick={resetFilters}
              className="px-3 py-1.5 bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 hover:border-stone-400 text-stone-700 dark:text-stone-300 text-xs font-medium rounded-lg cursor-pointer"
            >
              Reset Filters
            </button>
          )}
          <button
            type="button"
            disabled={rescanning}
            onClick={() => void fetchPapers({ refresh: true })}
            className="px-3 py-1.5 bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 hover:border-[var(--accent-solid)] text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent-ink)] ${rescanning ? 'animate-spin' : ''}`} />
            <span>{rescanning ? 'Scanning...' : 'Rescan Resources'}</span>
          </button>
        </div>
      </div>

      {!sourceFound && !loading && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-3">
          <FolderSearch className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">Resources folder not detected on this server yet</p>
            <p className="opacity-90 leading-relaxed">
              The portal automatically checks <code className="font-mono">resources/Alevel/</code> inside your site folder as well as <code className="font-mono">almeharconstruction.com/public_html/resources/Alevel/</code>. If your files live elsewhere, set <code className="font-mono">RESOURCES_DIR</code> in <code className="font-mono">api/config.php</code> and click <strong>Rescan Resources</strong>.
            </p>
          </div>
        </div>
      )}

      {loadError && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {loadError}
        </div>
      )}

      {/* Tabular Paper Ledger */}
      <div className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-xl divide-y divide-stone-200 dark:divide-stone-800 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-stone-500 dark:text-stone-400">
            Scanning past papers from resources folder...
          </div>
        ) : activeCount === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500 dark:text-stone-400 space-y-2">
            <p>No past papers match the current filter.</p>
            {totalIndexed > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-3 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 rounded-lg text-xs font-semibold text-stone-800 dark:text-stone-200 cursor-pointer"
              >
                Show All {totalIndexed.toLocaleString()} Files
              </button>
            )}
          </div>
        ) : viewMode === 'grouped' ? (
          visibleGroups.map((g) => {
            const isFlagged = flagged.some((f) => f.code === g.code);
            const hasMcqSolver = Boolean(g.isMcq ?? (g.isChemOrPhys && g.isP1));
            const paperLogs = logs.filter(
              (l) =>
                l.name === g.name ||
                l.name.startsWith(g.name) ||
                l.name.includes(g.code) ||
                (g.qp?.code && l.name.includes(g.qp.code))
            );
            let bestLog: PaperLog | null = null;
            let bestPct = -1;
            paperLogs.forEach((l) => {
              const pct = Math.round((l.marks / l.total) * 100);
              if (pct > bestPct) {
                bestPct = pct;
                bestLog = l;
              }
            });
            const pbEval = bestLog
              ? evaluateCambridgeGrade({
                  marks: (bestLog as PaperLog).marks,
                  total: (bestLog as PaperLog).total,
                  subject: g.subject,
                  paper: g.paper,
                  paperName: (bestLog as PaperLog).name,
                  customCutoffA: (bestLog as PaperLog).cutoffA,
                })
              : null;

            const hasSplitPair = Boolean(g.qp && (g.ms || g.er || g.gt || g.ins || g.ci));
            const logTargetName =
              g.subject && g.subject !== 'other' ? `${g.name} · ${g.subject}` : g.name;

            return (
              <div
                key={g.groupKey}
                className={`${
                  compact ? 'px-4 py-2.5' : 'px-4 py-3.5'
                } flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[#FAF8F4] dark:hover:bg-[#181C24] transition-colors`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => onToggleFlag(g.code, logTargetName)}
                    aria-label={isFlagged ? 'Unflag paper' : 'Flag paper for review'}
                    className={`p-1 cursor-pointer transition-colors ${
                      isFlagged
                        ? 'text-amber-500'
                        : 'text-stone-300 dark:text-stone-600 hover:text-amber-500'
                    }`}
                  >
                    <Star className={`w-4 h-4 ${isFlagged ? 'fill-amber-500' : ''}`} />
                  </button>
                  <FileText className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {g.name}
                    </h4>
                    <p className="text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums flex flex-wrap items-center gap-2">
                      <span>{SUBJECT_LABELS[g.subject] || g.subject || 'General'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{g.code}</span>
                      {pbEval && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${pbEval.colorClass}`}>
                            PB: {bestPct}% ({pbEval.grade})
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {hasSplitPair && (
                    <button
                      type="button"
                      onClick={() => onOpenSplit(g)}
                      className="min-h-[38px] sm:min-h-0 px-3 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-90 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Columns2 className="w-3.5 h-3.5" />
                      <span>Split Solve</span>
                    </button>
                  )}

                  {g.qp && (
                    <button
                      type="button"
                      onClick={() => onOpenPdf(g.qp!.fullPath, g.qp!.name, g.qp!.code)}
                      className={`min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 text-xs font-mono font-semibold rounded-lg cursor-pointer ${
                        hasSplitPair
                          ? 'bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 hover:border-[var(--accent-solid)]'
                          : 'bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-90'
                      }`}
                    >
                      QP
                    </button>
                  )}

                  {g.ms && (
                    <button
                      type="button"
                      onClick={() => onOpenPdf(g.ms!.fullPath, g.ms!.name, g.ms!.code)}
                      className="min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 hover:border-[var(--accent-solid)] text-stone-800 dark:text-stone-200 text-xs font-mono font-semibold rounded-lg cursor-pointer"
                    >
                      MS
                    </button>
                  )}

                  {g.er && (
                    <button
                      type="button"
                      onClick={() => onOpenPdf(g.er!.fullPath, g.er!.name, g.er!.code)}
                      className="min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 hover:border-[var(--accent-solid)] text-stone-700 dark:text-stone-300 text-xs font-mono font-semibold rounded-lg cursor-pointer"
                    >
                      ER
                    </button>
                  )}

                  {g.gt && (
                    <button
                      type="button"
                      onClick={() => onOpenPdf(g.gt!.fullPath, g.gt!.name, g.gt!.code)}
                      className="min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 hover:border-[var(--accent-solid)] text-stone-700 dark:text-stone-300 text-xs font-mono font-semibold rounded-lg cursor-pointer"
                    >
                      GT
                    </button>
                  )}

                  {g.ins && (
                    <button
                      type="button"
                      title="Open Insert PDF"
                      onClick={() => onOpenPdf(g.ins!.fullPath, g.ins!.name, g.ins!.code)}
                      className="min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 hover:border-[var(--accent-solid)] text-stone-700 dark:text-stone-300 text-xs font-mono font-semibold rounded-lg cursor-pointer"
                    >
                      IN
                    </button>
                  )}

                  {g.ci && (
                    <button
                      type="button"
                      title="Open Confidential Instructions PDF"
                      onClick={() => onOpenPdf(g.ci!.fullPath, g.ci!.name, g.ci!.code)}
                      className="min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 hover:border-[var(--accent-solid)] text-stone-700 dark:text-stone-300 text-xs font-mono font-semibold rounded-lg cursor-pointer"
                    >
                      CI
                    </button>
                  )}

                  {hasMcqSolver && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenMcq(
                          g.vCode,
                          logTargetName,
                          g.qp?.fullPath || null,
                          g.ms?.fullPath || null
                        )
                      }
                      className="min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 hover:border-[var(--accent-solid)] text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                      <span>MCQ</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenLog(logTargetName)}
                    className="min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 hover:border-stone-500 text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                    <span>Log</span>
                  </button>
                </div>
              </div>
            );
          })
        ) : (
          visiblePapers.map((p) => {
            const isFlagged = flagged.some((f) => f.code === p.code);
            const hasMcqSolver = Boolean(p.isMcq ?? (p.isChemOrPhys && p.isP1));
            const paperLogs = logs.filter((l) => l.name === p.name || l.name.includes(p.code));
            let bestLog: PaperLog | null = null;
            let maxPct = -1;
            paperLogs.forEach((l) => {
              const pct = Math.round((l.marks / l.total) * 100);
              if (pct > maxPct) {
                maxPct = pct;
                bestLog = l;
              }
            });
            const pbInfo = bestLog
              ? evaluateCambridgeGrade({
                  marks: (bestLog as PaperLog).marks,
                  total: (bestLog as PaperLog).total,
                  subject: p.subject,
                  paper: p.paper,
                  paperName: (bestLog as PaperLog).name,
                  customCutoffA: (bestLog as PaperLog).cutoffA,
                })
              : null;

            return (
              <div
                key={p.fullPath}
                className={`${
                  compact ? 'px-4 py-2.5' : 'px-4 py-3.5'
                } flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF8F4] dark:hover:bg-[#181C24] transition-colors`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => onToggleFlag(p.code, p.name)}
                    aria-label={isFlagged ? 'Unflag paper' : 'Flag paper for review'}
                    className={`p-1 cursor-pointer transition-colors ${
                      isFlagged
                        ? 'text-amber-500'
                        : 'text-stone-300 dark:text-stone-600 hover:text-amber-500'
                    }`}
                  >
                    <Star className={`w-4 h-4 ${isFlagged ? 'fill-amber-500' : ''}`} />
                  </button>
                  <FileText className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {p.name}
                    </h4>
                    <p className="text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums flex flex-wrap items-center gap-2">
                      <span>{p.code}</span>
                      {p.subject !== 'other' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{p.subject}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{p.category}</span>
                      {pbInfo && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${pbInfo.colorClass}`}>
                            PB: {maxPct}% ({pbInfo.grade})
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenPdf(p.fullPath, p.name, p.code)}
                    className="min-h-[38px] sm:min-h-0 px-3.5 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-90 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>Open</span>
                  </button>
                  {hasMcqSolver && (
                    <button
                      type="button"
                      onClick={() => {
                        const matchGroup = groupedPapers.find((g) => g.vCode === p.vCode);
                        const qpPath =
                          p.category === 'Question Papers'
                            ? p.fullPath
                            : matchGroup?.qp?.fullPath || null;
                        const msPath =
                          p.category === 'Mark Schemes'
                            ? p.fullPath
                            : matchGroup?.ms?.fullPath || null;
                        onOpenMcq(p.vCode, p.name, qpPath, msPath);
                      }}
                      className="min-h-[38px] sm:min-h-0 px-3.5 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 hover:border-[var(--accent-solid)] text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                      <span>Solver</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenLog(p.name)}
                    className="min-h-[38px] sm:min-h-0 px-3.5 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 hover:border-stone-500 text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                    <span>Log</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 px-4 py-2.5 rounded-xl">
          <span className="text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
            Page {safePage + 1} of {totalPages} · {totalMatched.toLocaleString()} total
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 0 || loading}
              onClick={() => {
                setPage(0);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="px-2.5 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 text-xs font-semibold rounded-lg disabled:opacity-40 cursor-pointer disabled:cursor-default"
            >
              First
            </button>
            <button
              type="button"
              disabled={safePage <= 0 || loading}
              onClick={() => {
                setPage((p) => Math.max(0, p - 1));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="px-3 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer disabled:cursor-default"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages - 1 || loading}
              onClick={() => {
                setPage((p) => Math.min(totalPages - 1, p + 1));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="px-3 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer disabled:cursor-default"
            >
              <span>Next</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
