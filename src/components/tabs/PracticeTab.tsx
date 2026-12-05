import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Dices,
  FileText,
  History,
  Star,
  Zap,
} from 'lucide-react';
import { getLetterGrade } from '../../data/studyData';
import type { FlaggedPaper, PaperLog, RecentPaper } from '../../types/portal';

interface PracticeTabProps {
  searchQuery: string;
  defaultSubjectCode?: string;
  compact?: boolean;
  logs: PaperLog[];
  flagged: FlaggedPaper[];
  recentPapers: RecentPaper[];
  onToggleFlag: (code: string, name: string) => void;
  onOpenPdf: (path: string, name: string, code: string) => void;
  onOpenMcq: (vCode: string, name: string) => void;
  onOpenLog: (name: string) => void;
  onNotify: (msg: string) => void;
}

type CompletionFilter = 'all' | 'unattempted' | 'completed';

const SUBJECT_OPTIONS = [
  { value: '9701_Chemistry', label: 'Chemistry (9701)' },
  { value: '9702_Physics', label: 'Physics (9702)' },
  { value: '9709_Mathematics', label: 'Mathematics (9709)' },
  { value: '9608_Computer Science', label: 'Computer Science (9608)' },
];

const YEARS = Array.from({ length: 11 }, (_, i) => String(2026 - i));

export const PracticeTab: React.FC<PracticeTabProps> = ({
  searchQuery,
  defaultSubjectCode,
  compact = false,
  logs,
  flagged,
  recentPapers,
  onToggleFlag,
  onOpenPdf,
  onOpenMcq,
  onOpenLog,
  onNotify,
}) => {
  const initialSubject =
    SUBJECT_OPTIONS.find((s) => s.value.startsWith(defaultSubjectCode || ''))?.value ||
    '9701_Chemistry';

  const [subject, setSubject] = useState(initialSubject);
  const [year, setYear] = useState('2026');
  const [session, setSession] = useState('Summer');
  const [variant, setVariant] = useState('2');
  const [category, setCategory] = useState('Question Papers');
  const [completionFilter, setCompletionFilter] = useState<CompletionFilter>('all');

  const papers = useMemo(() => {
    const prefix = subject.split('_')[0];
    const yrShort = year.slice(2);
    const sessChar = session.toLowerCase()[0];
    const subFolder = `resources/Alevel/Alevel Past Papers/${subject}/${year}/${session}/${category}`;

    let typeCode = 'qp';
    let typeLabel = 'Question Paper';
    if (category === 'Mark Schemes') {
      typeCode = 'ms';
      typeLabel = 'Mark Scheme';
    } else if (category === 'Examiner Reports') {
      typeCode = 'er';
      typeLabel = 'Examiner Report';
    } else if (category === 'Grade Thresholds') {
      typeCode = 'gt';
      typeLabel = 'Grade Thresholds';
    }

    const baseList =
      typeCode === 'gt'
        ? [
            {
              code: `${prefix}_${sessChar}${yrShort}_gt.pdf`,
              name: `Grade Thresholds (${year} ${session})`,
              isP1: false,
              vCode: '',
            },
          ]
        : [1, 2, 3, 4, 5].map((num) => ({
            code: `${prefix}_${sessChar}${yrShort}_${typeCode}_${num}${variant}.pdf`,
            name: `Paper ${num}${variant} - ${typeLabel} (${year} ${session})`,
            isP1: num === 1,
            vCode: `${prefix}_${sessChar}${yrShort}_ms_1${variant}`,
          }));

    return baseList.map((p) => ({
      ...p,
      fullPath: `${subFolder}/${p.code}`,
      isChemOrPhys: prefix === '9701' || prefix === '9702',
    }));
  }, [subject, year, session, variant, category]);

  const filteredPapers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return papers.filter((p) => {
      const isCompleted = logs.some((l) => l.name === p.name || l.name.includes(p.code));
      if (completionFilter === 'unattempted' && isCompleted) return false;
      if (completionFilter === 'completed' && !isCompleted) return false;
      if (q && !`${p.name} ${p.code}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [papers, logs, completionFilter, searchQuery]);

  const handleRoulette = () => {
    const pickSubject = SUBJECT_OPTIONS[Math.floor(Math.random() * SUBJECT_OPTIONS.length)].value;
    const pickYear = String(Math.floor(Math.random() * (2026 - 2018 + 1)) + 2018);
    const sessions = ['Spring', 'Summer', 'Winter'];
    const pickSession = sessions[Math.floor(Math.random() * sessions.length)];
    const variants = ['1', '2', '3'];
    const pickVariant = variants[Math.floor(Math.random() * variants.length)];
    const categories = ['Question Papers', 'Mark Schemes', 'Examiner Reports'];
    const pickCategory = categories[Math.floor(Math.random() * categories.length)];

    setSubject(pickSubject);
    setYear(pickYear);
    setSession(pickSession);
    setVariant(pickVariant);
    setCategory(pickCategory);
    onNotify(
      `Roulette picked ${pickSubject.split('_')[1]} (${pickYear} ${pickSession}) · Var ${pickVariant} · ${pickCategory}`
    );
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-stone-200 dark:border-stone-800 pb-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-stone-500 dark:text-stone-400">
            Examination Archive · 2016–2026
          </p>
          <h2 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-50 mt-0.5">
            Past Paper Practice
          </h2>
        </div>
        <span className="text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
          {filteredPapers.length} of {papers.length} papers shown
        </span>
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

      <div className="bg-white dark:bg-[#14171D] p-4 rounded-xl border border-stone-200 dark:border-stone-800 grid grid-cols-2 sm:grid-cols-6 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
            Subject
          </label>
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-xs rounded-lg px-2.5 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]"
          >
            {SUBJECT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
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
            {YEARS.map((y) => (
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
            <option value="Spring">Spring (Feb/Mar)</option>
            <option value="Summer">Summer (May/June)</option>
            <option value="Winter">Winter (Oct/Nov)</option>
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
            <option value="1">Variant 1 (11, 21...)</option>
            <option value="2">Variant 2 (12, 22...)</option>
            <option value="3">Variant 3 (13, 23...)</option>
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
            <option value="Question Papers">Question Papers</option>
            <option value="Mark Schemes">Mark Schemes</option>
            <option value="Examiner Reports">Examiner Reports</option>
            <option value="Grade Thresholds">Grade Thresholds</option>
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

        <button
          type="button"
          onClick={() =>
            onOpenPdf(
              'resources/Alevel/samples/sample_syllabus_paper.pdf',
              'Sample Test Paper PDF (9701 Chemistry)',
              'sample_syllabus_paper'
            )
          }
          className="px-3 py-1.5 bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 hover:border-[var(--accent-solid)] text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
        >
          <FileText className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
          <span>Preview Sample PDF</span>
        </button>
      </div>

      {/* Tabular Paper Ledger */}
      <div className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-xl divide-y divide-stone-200 dark:divide-stone-800 overflow-hidden">
        {filteredPapers.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500 dark:text-stone-400">
            No papers match the current filter.
          </div>
        ) : (
          filteredPapers.map((p) => {
            const isFlagged = flagged.some((f) => f.code === p.code);
            const hasMcqSolver = p.isChemOrPhys && p.isP1;
            const paperLogs = logs.filter((l) => l.name === p.name || l.name.includes(p.code));
            let maxPct = -1;
            paperLogs.forEach((l) => {
              const pct = Math.round((l.marks / l.total) * 100);
              if (pct > maxPct) maxPct = pct;
            });
            const pbInfo = maxPct >= 0 ? getLetterGrade(maxPct) : null;

            return (
              <div
                key={p.code}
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

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenPdf(p.fullPath, p.name, p.code)}
                    className="px-3.5 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-90 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>Open</span>
                  </button>
                  {hasMcqSolver && (
                    <button
                      type="button"
                      onClick={() => onOpenMcq(p.vCode, p.name)}
                      className="px-3.5 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 hover:border-[var(--accent-solid)] text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                      <span>Solver</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenLog(p.name)}
                    className="px-3.5 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 hover:border-stone-500 text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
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
    </section>
  );
};
