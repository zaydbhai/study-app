import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Printer,
  RefreshCw,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { GENERATOR_TOPICS, PAPER_COMPONENTS } from '../../data/studyData';
import type { QuestionItem, ReviewQuestionItem } from '../../types/portal';
import { apiFetch } from '../../utils/api';
import { AuthenticatedImage } from '../Modals';

interface GeneratorTabProps {
  defaultSubjectCode?: string;
  completedQuestionIds: string[];
  reviewQuestions: ReviewQuestionItem[];
  onToggleCompleted: (questionId: string) => void;
  onToggleReview: (question: QuestionItem) => void;
  onMergeLocalCompleted: (localIds: string[]) => void;
  onLogWorksheet: (marks: number, total: number, paperName: string, subjectCode: string) => void;
  onNotify: (msg: string) => void;
}

interface QuestionsResponsePayload {
  questions?: QuestionItem[];
  datasetAvailable?: boolean;
  sourceMode?: 'dataset' | 'directory_scan' | 'sample' | 'none';
  availableSubjects?: string[];
  availableTopics?: string[];
  totalForSubject?: number;
  totalMatched?: number;
  withMarkSchemeCount?: number;
  message?: string;
}

const COMPLETED_IDS_STORAGE_KEY = 'portal_completed_ids';

export const GeneratorTab: React.FC<GeneratorTabProps> = ({
  defaultSubjectCode,
  completedQuestionIds,
  reviewQuestions,
  onToggleCompleted,
  onToggleReview,
  onMergeLocalCompleted,
  onLogWorksheet,
  onNotify,
}) => {
  const initialSubject =
    defaultSubjectCode && GENERATOR_TOPICS[defaultSubjectCode] ? defaultSubjectCode : '9701';

  const [subject, setSubject] = useState(initialSubject);
  const [component, setComponent] = useState('all');
  const [topic, setTopic] = useState('all');
  const [mode, setMode] = useState<'unseen' | 'random' | 'review'>('unseen');
  const [count, setCount] = useState('10');

  const [localDataset, setLocalDataset] = useState<QuestionItem[] | null>(null);
  const [missingServerDataset, setMissingServerDataset] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [rescanning, setRescanning] = useState(false);

  const [serverMeta, setServerMeta] = useState<{
    loaded: boolean;
    datasetAvailable: boolean;
    sourceMode: 'dataset' | 'directory_scan' | 'sample' | 'none';
    availableSubjects: string[];
    availableTopics: string[];
    totalForSubject: number;
    totalMatched: number;
    withMarkSchemeCount: number;
  }>({
    loaded: false,
    datasetAvailable: false,
    sourceMode: 'none',
    availableSubjects: [],
    availableTopics: [],
    totalForSubject: 0,
    totalMatched: 0,
    withMarkSchemeCount: 0,
  });

  const [generatedQuestions, setGeneratedQuestions] = useState<QuestionItem[]>([]);
  const [currentQ, setCurrentQ] = useState(1);
  const [revealedMs, setRevealedMs] = useState<Record<string, boolean>>({});
  const [worksheetScore, setWorksheetScore] = useState('');
  const [worksheetLogged, setWorksheetLogged] = useState(false);

  const migratedLocalRef = useRef(false);
  useEffect(() => {
    if (migratedLocalRef.current) return;
    migratedLocalRef.current = true;
    try {
      const raw = localStorage.getItem(COMPLETED_IDS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed) && parsed.length > 0) {
        onMergeLocalCompleted(parsed.map(String).filter(Boolean));
      }
    } catch {
      // Ignore invalid local storage cache
    }
  }, [onMergeLocalCompleted]);

  const completedSet = useMemo(
    () => new Set(completedQuestionIds.map(String)),
    [completedQuestionIds]
  );

  const reviewSet = useMemo(
    () => new Set(reviewQuestions.map((r) => String(r.id))),
    [reviewQuestions]
  );

  const componentOptions = useMemo(() => PAPER_COMPONENTS[subject] || [], [subject]);

  const filterMatchesComponent = useCallback(
    (q: Pick<QuestionItem, 'paper' | 'paper_no' | 'paper_code'>, comp: string) => {
      if (comp === 'all') return true;
      if (q.paper !== undefined && String(q.paper) === String(comp)) return true;
      if (q.paper_no !== undefined && String(q.paper_no) === String(comp)) return true;
      const match = /_(\d)\d$/.exec(String(q.paper_code ?? ''));
      return match ? match[1] === String(comp) : false;
    },
    []
  );

  const subjectReviewDeck = useMemo(() => {
    return reviewQuestions.filter((r) => String(r.subject_code) === String(subject));
  }, [reviewQuestions, subject]);

  const filteredReviewDeck = useMemo(() => {
    return subjectReviewDeck.filter((r) => {
      if (!filterMatchesComponent(r, component)) return false;
      if (topic !== 'all') {
        if (String(r.topic ?? '').trim().toLowerCase() !== topic.trim().toLowerCase()) {
          return false;
        }
      }
      return true;
    });
  }, [component, filterMatchesComponent, subjectReviewDeck, topic]);

  const localStats = useMemo(() => {
    if (!localDataset) return null;
    const forSubject = localDataset.filter((q) => String(q.subject_code) === String(subject));
    const forComponent = forSubject.filter((q) => filterMatchesComponent(q, component));
    const topicSet = new Set(
      forComponent.map((q) => String(q.topic ?? '').trim()).filter(Boolean)
    );
    const availableTopics = Array.from(topicSet).sort((a, b) => {
      if (a.toLowerCase() === 'unclassified') return 1;
      if (b.toLowerCase() === 'unclassified') return -1;
      return a.localeCompare(b);
    });
    const matched = forComponent.filter((q) => {
      if (topic === 'all') return true;
      return String(q.topic ?? '').trim().toLowerCase() === topic.trim().toLowerCase();
    });
    return {
      totalForSubject: forSubject.length,
      totalMatched: matched.length,
      withMarkSchemeCount: matched.filter((q) => Boolean(q.ms_image_path)).length,
      availableTopics,
    };
  }, [component, filterMatchesComponent, localDataset, subject, topic]);

  const fetchServerSummary = useCallback(
    async (forceRefresh = false) => {
      if (localDataset) return;
      if (forceRefresh) {
        setRescanning(true);
      }
      try {
        const params = new URLSearchParams({
          subject_code: subject,
          component,
          topic,
          summary: '1',
        });
        if (forceRefresh) {
          params.set('refresh', '1');
        }
        const response = await apiFetch(`/api/questions?${params.toString()}`);
        if (!response.ok) return;
        const payload = (await response.json()) as QuestionsResponsePayload;
        const nextAvailable = payload.datasetAvailable !== false;
        setMissingServerDataset(!nextAvailable);
        setServerMeta({
          loaded: true,
          datasetAvailable: nextAvailable,
          sourceMode: payload.sourceMode ?? (nextAvailable ? 'dataset' : 'none'),
          availableSubjects: payload.availableSubjects ?? [],
          availableTopics: payload.availableTopics ?? [],
          totalForSubject: payload.totalForSubject ?? 0,
          totalMatched: payload.totalMatched ?? 0,
          withMarkSchemeCount: payload.withMarkSchemeCount ?? 0,
        });
        if (forceRefresh) {
          if (nextAvailable) {
            onNotify(
              `Indexed ${payload.totalMatched ?? 0} question(s) for ${subject} (${payload.withMarkSchemeCount ?? 0} paired with mark schemes).`
            );
          } else {
            onNotify('No PNG question bank found in resources/Alevel/questions yet.');
          }
        }
      } catch {
        if (forceRefresh) {
          onNotify('Could not rescan question resources.');
        }
      } finally {
        if (forceRefresh) {
          setRescanning(false);
        }
      }
    },
    [component, localDataset, onNotify, subject, topic]
  );

  useEffect(() => {
    void fetchServerSummary(false);
  }, [fetchServerSummary]);

  const activeTopics = useMemo(() => {
    if (localStats) {
      return localStats.availableTopics.length > 0
        ? localStats.availableTopics
        : GENERATOR_TOPICS[subject] || [];
    }
    if (serverMeta.loaded && serverMeta.datasetAvailable) {
      return serverMeta.availableTopics;
    }
    return GENERATOR_TOPICS[subject] || [];
  }, [localStats, serverMeta, subject]);

  const isFlatUnclassified =
    activeTopics.length === 1 && activeTopics[0].toLowerCase() === 'unclassified';

  const selectableTopics = useMemo(() => {
    if (isFlatUnclassified) return [];
    return activeTopics;
  }, [activeTopics, isFlatUnclassified]);

  useEffect(() => {
    if (topic !== 'all' && !selectableTopics.some((t) => t.toLowerCase() === topic.toLowerCase())) {
      setTopic('all');
    }
  }, [selectableTopics, topic]);

  const handleSubjectChange = (newSub: string) => {
    setSubject(newSub);
    setComponent('all');
    setTopic('all');
  };

  const selectQuestionsFromPool = (
    poolInput: QuestionItem[],
    selectionMode: 'unseen' | 'random' | 'review'
  ) => {
    const targetCount = parseInt(count, 10) || 10;
    let pool = [...poolInput];

    if (selectionMode === 'unseen') {
      const unseen = pool.filter((q) => !completedSet.has(String(q.id)));
      pool =
        unseen.length < targetCount
          ? unseen.concat(pool.filter((q) => completedSet.has(String(q.id))))
          : unseen;
    }

    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    const selected = pool.slice(0, targetCount);
    setGeneratedQuestions(selected);
    setCurrentQ(1);
    setRevealedMs({});
    setWorksheetScore('');
    setWorksheetLogged(false);
  };

  const filterLocalDataset = (data: QuestionItem[]): QuestionItem[] => {
    return data.filter((q) => {
      if (String(q.subject_code) !== String(subject)) return false;
      if (topic !== 'all') {
        if (String(q.topic ?? '').trim().toLowerCase() !== topic.trim().toLowerCase()) {
          return false;
        }
      }
      return filterMatchesComponent(q, component);
    });
  };

  const startReviewDrill = (preferFiltered: boolean) => {
    const sourceItems =
      preferFiltered && filteredReviewDeck.length > 0 ? filteredReviewDeck : subjectReviewDeck;
    if (sourceItems.length === 0) {
      onNotify(`No questions flagged for review in ${subject} yet.`);
      return;
    }
    const mapped: QuestionItem[] = sourceItems.map((item) => ({
      id: item.id,
      subject_code: item.subject_code,
      ...(item.paper !== undefined ? { paper: item.paper } : {}),
      ...(item.paper_code ? { paper_code: item.paper_code } : {}),
      ...(item.topic ? { topic: item.topic } : {}),
      ...(item.q_image_path ? { q_image_path: item.q_image_path } : {}),
      ...(item.ms_image_path ? { ms_image_path: item.ms_image_path } : {}),
      ...(item.answer ? { answer: item.answer } : {}),
    }));
    selectQuestionsFromPool(mapped, 'review');
  };

  const handleGenerate = async () => {
    if (mode === 'review') {
      startReviewDrill(true);
      return;
    }

    setGenerating(true);
    setMissingServerDataset(false);

    try {
      if (localDataset) {
        const filtered = filterLocalDataset(localDataset);
        if (filtered.length === 0) {
          onNotify('No questions matched that filter in the loaded JSON.');
          return;
        }
        selectQuestionsFromPool(filtered, mode);
        return;
      }

      const url = `/api/questions?subject_code=${encodeURIComponent(subject)}&component=${encodeURIComponent(
        component
      )}&topic=${encodeURIComponent(topic)}`;

      const response = await apiFetch(url);

      if (!response.ok) {
        onNotify('Could not load questions from /api/questions.');
        return;
      }

      const payload = (await response.json()) as QuestionsResponsePayload;

      if (payload.datasetAvailable === false) {
        setMissingServerDataset(true);
        onNotify('No PNG questions found in resources/Alevel/questions or questions.json.');
        return;
      }

      setServerMeta({
        loaded: true,
        datasetAvailable: true,
        sourceMode: payload.sourceMode ?? 'dataset',
        availableSubjects: payload.availableSubjects ?? [],
        availableTopics: payload.availableTopics ?? [],
        totalForSubject: payload.totalForSubject ?? (payload.questions?.length ?? 0),
        totalMatched: payload.totalMatched ?? (payload.questions?.length ?? 0),
        withMarkSchemeCount: payload.withMarkSchemeCount ?? 0,
      });

      const questions = payload.questions || [];
      if (questions.length === 0) {
        onNotify('No questions found matching this component/topic filter.');
        return;
      }

      selectQuestionsFromPool(questions, mode);
    } catch {
      onNotify('Error fetching questions dataset.');
    } finally {
      setGenerating(false);
    }
  };

  const handleUploadLocalQuestions = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || '[]'));
        if (!Array.isArray(parsed)) {
          onNotify('questions.json must contain a JSON array.');
          return;
        }
        setLocalDataset(parsed as QuestionItem[]);
        setMissingServerDataset(false);
        onNotify(`Loaded ${parsed.length} questions from ${file.name}.`);
      } catch {
        onNotify('Invalid JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const scrollToQuestion = (qNum: number) => {
    if (qNum < 1 || qNum > generatedQuestions.length) return;
    setCurrentQ(qNum);
    const el = document.getElementById(`q-card-${qNum}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmitWorksheetScore = (e: React.FormEvent) => {
    e.preventDefault();
    if (generatedQuestions.length === 0 || worksheetLogged) return;
    const marksVal = parseFloat(worksheetScore);
    const totalQuestions = generatedQuestions.length;
    if (Number.isNaN(marksVal) || marksVal < 0 || marksVal > totalQuestions) {
      onNotify(`Enter a self-score between 0 and ${totalQuestions}.`);
      return;
    }
    const modeLabel = mode === 'review' ? 'Review Deck' : 'Topical Drill';
    const topicLabel = topic !== 'all' ? ` · ${topic}` : '';
    const compLabel = component !== 'all' ? ` P${component}` : '';
    const drillTitle = `${modeLabel}: ${subject}${compLabel}${topicLabel} (${totalQuestions} Qs)`;
    onLogWorksheet(marksVal, totalQuestions, drillTitle, subject);
    setWorksheetLogged(true);
  };

  const selectClass =
    'w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-xs rounded-lg px-2.5 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]';

  const activeMatchedCount = localStats ? localStats.totalMatched : serverMeta.totalMatched;
  const activeMsCount = localStats ? localStats.withMarkSchemeCount : serverMeta.withMarkSchemeCount;
  const sourceLabel = localDataset
    ? 'Local questions.json override'
    : serverMeta.sourceMode === 'directory_scan'
      ? 'resources/Alevel/questions & mark_schemes'
      : serverMeta.sourceMode === 'dataset'
        ? 'questions.json'
        : serverMeta.sourceMode === 'sample'
          ? 'Sample preview'
          : 'Not loaded';

  return (
    <section className="space-y-6">
      <div className="border-b border-stone-200 dark:border-stone-800 pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-stone-500 dark:text-stone-400">
            Custom Worksheets &amp; Mistake Deck
          </p>
          <h2 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-50 mt-0.5">
            Topical Past Paper Generator
          </h2>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-1">
            Builds printable drills from <code className="font-mono text-[var(--accent-ink)]">resources/Alevel/questions</code> &amp; <code className="font-mono text-[var(--accent-ink)]">mark_schemes</code> with cloud-synced solved &amp; review history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!localDataset && (
            <button
              type="button"
              disabled={rescanning}
              onClick={() => void fetchServerSummary(true)}
              className="px-3.5 py-2 bg-white dark:bg-[#14171D] hover:border-[var(--accent-solid)] text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg border border-stone-300 dark:border-stone-700 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent-ink)] ${rescanning ? 'animate-spin' : ''}`} />
              <span>{rescanning ? 'Rescanning...' : 'Rescan Resources'}</span>
            </button>
          )}

          {localDataset && (
            <button
              type="button"
              onClick={() => setLocalDataset(null)}
              className="px-3 py-2 bg-white dark:bg-[#14171D] hover:border-rose-400 text-stone-700 dark:text-stone-300 text-xs font-semibold rounded-lg border border-stone-300 dark:border-stone-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Use Server PNGs</span>
            </button>
          )}

          <label className="px-3.5 py-2 bg-white dark:bg-[#14171D] hover:border-[var(--accent-solid)] text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg border border-stone-300 dark:border-stone-700 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
            <span>{localDataset ? `Loaded (${localDataset.length} Qs)` : 'Load questions.json'}</span>
            <input type="file" accept=".json" onChange={handleUploadLocalQuestions} className="hidden" />
          </label>
        </div>
      </div>

      {missingServerDataset && mode !== 'review' && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 p-4 rounded-xl text-xs text-amber-900 dark:text-amber-200 no-print">
          No question bank was found on the server yet. Place your exam PNGs in <code className="font-mono">resources/Alevel/questions/</code> and mark schemes in <code className="font-mono">resources/Alevel/mark_schemes/</code> (or upload <code className="font-mono">questions.json</code> using <strong>Load questions.json</strong> above).
        </div>
      )}

      <div className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 p-5 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 no-print">
        <div>
          <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
            Subject
          </label>
          <select
            value={subject}
            onChange={(e) => handleSubjectChange(e.target.value)}
            className={selectClass}
          >
            <option value="9701">Chemistry (9701)</option>
            <option value="9702">Physics (9702)</option>
            <option value="9709">Mathematics (9709)</option>
            <option value="9608">Computer Science (9608)</option>
            <option value="9618">Computer Science (9618)</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
            Paper / Component
          </label>
          <select
            value={component}
            onChange={(e) => setComponent(e.target.value)}
            className={selectClass}
          >
            <option value="all">All Papers / Components</option>
            {componentOptions.map((opt) => (
              <option key={opt.val} value={opt.val}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
            Topic
          </label>
          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className={selectClass}
          >
            <option value="all">
              {isFlatUnclassified ? 'All Topics (All Scanned PNGs)' : 'All Topics'}
            </option>
            {selectableTopics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
            Selection Mode
          </label>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as 'unseen' | 'random' | 'review')}
            className={selectClass}
          >
            <option value="unseen">Unseen Questions First</option>
            <option value="random">Random Roulette Mix</option>
            <option value="review">
              Missed / Review Deck ({subjectReviewDeck.length})
            </option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
            Question Count
          </label>
          <select
            value={count}
            onChange={(e) => setCount(e.target.value)}
            className={selectClass}
          >
            <option value="5">5 Questions (Quick Drill)</option>
            <option value="10">10 Questions</option>
            <option value="20">20 Questions</option>
            <option value="40">40 Questions (Full Paper Style)</option>
          </select>
        </div>

        <div className="sm:col-span-2 lg:col-span-5 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-stone-200 dark:border-stone-800">
          <div className="text-xs text-stone-500 dark:text-stone-400 flex flex-wrap items-center gap-x-3 gap-y-1">
            {mode === 'review' ? (
              <span>
                <strong className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  {filteredReviewDeck.length}
                </strong>{' '}
                flagged review question{filteredReviewDeck.length === 1 ? '' : 's'} matching filter ({subjectReviewDeck.length} total in {subject})
              </span>
            ) : localDataset || serverMeta.loaded ? (
              <>
                <span>
                  <strong className="font-mono tabular-nums text-stone-800 dark:text-stone-200">
                    {activeMatchedCount}
                  </strong>{' '}
                  matching question{activeMatchedCount === 1 ? '' : 's'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {activeMsCount}
                  </strong>{' '}
                  paired mark scheme{activeMsCount === 1 ? '' : 's'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[11px]">{sourceLabel}</span>
              </>
            ) : (
              <span>Checking question bank...</span>
            )}
            <span aria-hidden="true">·</span>
            <span>
              <strong className="font-mono tabular-nums text-[var(--accent-ink)]">
                {completedQuestionIds.length}
              </strong>{' '}
              solved synced
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                {subjectReviewDeck.length}
              </strong>{' '}
              in {subject} review deck
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {subjectReviewDeck.length > 0 && mode !== 'review' && (
              <button
                type="button"
                onClick={() => {
                  setMode('review');
                  startReviewDrill(false);
                }}
                className="px-3.5 py-2 bg-amber-50 dark:bg-amber-950/30 hover:border-amber-500 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-700/50 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>Drill Review Deck ({subjectReviewDeck.length})</span>
              </button>
            )}

            <button
              type="button"
              disabled={generating}
              onClick={handleGenerate}
              className="px-5 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-90 disabled:opacity-60 font-semibold text-xs rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>
                {generating
                  ? 'Generating...'
                  : mode === 'review'
                    ? 'Start Review Drill'
                    : 'Generate Worksheet'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {generatedQuestions.length > 0 && (
        <div className="space-y-5">
          <div className="sticky top-16 z-30 flex flex-wrap justify-between items-center gap-3 bg-white/95 dark:bg-[#14171D]/95 backdrop-blur border border-stone-200 dark:border-stone-800 px-4 py-2.5 rounded-xl shadow-sm no-print">
            <div className="flex items-center gap-3 text-xs">
              <span className="font-semibold text-stone-900 dark:text-stone-100">
                {mode === 'review' ? 'Review Deck' : 'Worksheet'} ({generatedQuestions.length} Questions)
              </span>
              <span className="font-mono tabular-nums text-[var(--accent-ink)]">
                Q{currentQ} / {generatedQuestions.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <form onSubmit={handleSubmitWorksheetScore} className="flex items-center gap-1.5">
                <label className="text-[11px] text-stone-500 dark:text-stone-400">
                  Self-Score:
                </label>
                <input
                  type="number"
                  min={0}
                  max={generatedQuestions.length}
                  step="any"
                  disabled={worksheetLogged}
                  value={worksheetScore}
                  onChange={(e) => setWorksheetScore(e.target.value)}
                  placeholder={`0-${generatedQuestions.length}`}
                  className="w-16 bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-xs font-mono tabular-nums rounded-lg px-2 py-1 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)] disabled:opacity-60"
                />
                <span className="text-xs font-mono text-stone-500">/ {generatedQuestions.length}</span>
                <button
                  type="submit"
                  disabled={worksheetLogged}
                  className="px-2.5 py-1.5 bg-white dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 hover:border-[var(--accent-solid)] text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <ClipboardCheck className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                  <span>{worksheetLogged ? 'Logged' : 'Log Score'}</span>
                </button>
              </form>

              <button
                type="button"
                onClick={() => scrollToQuestion(Math.max(1, currentQ - 1))}
                className="px-3 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  scrollToQuestion(Math.min(generatedQuestions.length, currentQ + 1))
                }
                className="px-3 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <span>Next</span>
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / PDF</span>
              </button>
            </div>
          </div>

          <div className="space-y-5 max-w-4xl mx-auto">
            {generatedQuestions.map((q, idx) => {
              const qNum = idx + 1;
              const qKey = String(q.id);
              const isDone = completedSet.has(qKey);
              const isInReview = reviewSet.has(qKey);
              const isRevealed = Boolean(revealedMs[qKey]);
              const isLast = qNum === generatedQuestions.length;

              return (
                <div
                  key={`${qKey}-${idx}`}
                  id={`q-card-${qNum}`}
                  className="question-card scroll-mt-32 bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 p-5 rounded-xl space-y-4"
                >
                  <div className="flex flex-wrap justify-between items-center gap-2 border-b border-stone-200 dark:border-stone-800 pb-3">
                    <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                      <span className="font-mono font-bold text-[var(--accent-ink)]">
                        Q{qNum}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{q.paper_code || 'A-Level'}</span>
                      {q.topic && q.topic.toLowerCase() !== 'unclassified' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-stone-800 dark:text-stone-200">{q.topic}</span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setRevealedMs((prev) => ({ ...prev, [qKey]: !prev[qKey] }))
                      }
                      className="no-print px-3 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 text-[var(--accent-ink)] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>
                        {isRevealed
                          ? q.ms_image_path
                            ? 'Hide Mark Scheme'
                            : 'Hide Answer'
                          : q.ms_image_path
                            ? 'Show Mark Scheme'
                            : 'Show Answer'}
                      </span>
                    </button>
                  </div>

                  <div className="bg-[#FAF8F4] dark:bg-[#0D1015] p-3 rounded-lg border border-stone-200 dark:border-stone-800 flex justify-center">
                    <AuthenticatedImage
                      filePath={q.q_image_path || ''}
                      alt={`Question ${qNum}`}
                      zoomable
                    />
                  </div>

                  {isRevealed && (
                    <div className="no-print space-y-2 pt-2 border-t border-stone-200 dark:border-stone-800">
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {q.ms_image_path ? 'Mark Scheme Solution' : 'Verified Answer'}
                      </p>
                      {q.ms_image_path ? (
                        <div className="bg-[#FAF8F4] dark:bg-[#0D1015] p-3 rounded-lg border border-stone-200 dark:border-stone-800 flex justify-center">
                          <AuthenticatedImage
                            filePath={q.ms_image_path}
                            alt={`Mark Scheme ${qNum}`}
                            zoomable
                          />
                        </div>
                      ) : q.answer ? (
                        <div className="bg-emerald-50 dark:bg-emerald-950/25 p-4 rounded-lg border border-emerald-200 dark:border-emerald-700/40 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <span className="text-xs text-stone-600 dark:text-stone-400 font-medium">
                              Correct Answer:
                            </span>
                            <span className="font-mono text-base font-bold text-emerald-800 dark:text-emerald-400">
                              {q.answer}
                            </span>
                          </div>
                          {q.answer_status && (
                            <span className="text-xs font-mono text-stone-500">
                              {q.answer_status}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="bg-[#FAF8F4] dark:bg-[#0D1015] p-3 rounded-lg border border-stone-200 dark:border-stone-800 text-xs text-stone-500 text-center">
                          No mark scheme or answer recorded for this question yet.
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap justify-between items-center gap-2 pt-1 no-print">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleCompleted(qKey)}
                        className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                          isDone
                            ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                            : 'bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200'
                        }`}
                      >
                        {isDone ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Solved &amp; Synced</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                            <span>Mark Solved</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onToggleReview(q);
                          if (!isInReview) {
                            onNotify('Added question to your Review Deck.');
                          } else {
                            onNotify('Removed question from your Review Deck.');
                          }
                        }}
                        className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                          isInReview
                            ? 'bg-amber-600 text-white border border-amber-600'
                            : 'bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:border-amber-500'
                        }`}
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                        <span>{isInReview ? 'In Review Deck' : 'Review Later'}</span>
                      </button>
                    </div>

                    {!isLast && (
                      <button
                        type="button"
                        onClick={() => scrollToQuestion(qNum + 1)}
                        className="px-3.5 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 text-[var(--accent-ink)] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <span>Next Question</span>
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="print-only print-page-break max-w-4xl mx-auto space-y-4 pt-4">
            <div className="border-b-2 border-stone-300 pb-2 mb-4">
              <h2 className="text-lg font-bold text-black">
                Mark Schemes &amp; Verified Answers
              </h2>
            </div>
            <div className="space-y-4">
              {generatedQuestions.map((q, idx) => (
                <div
                  key={`print-ms-${q.id}-${idx}`}
                  className="question-card p-3 rounded-lg border border-stone-300 space-y-2"
                >
                  <div className="text-xs font-mono font-bold text-black border-b border-stone-200 pb-1">
                    Q{idx + 1} · {q.paper_code || 'A-Level'}
                  </div>
                  {q.ms_image_path ? (
                    <AuthenticatedImage
                      filePath={q.ms_image_path}
                      alt={`Mark Scheme ${idx + 1}`}
                      className="max-w-2xl mx-auto"
                    />
                  ) : q.answer ? (
                    <p className="text-sm font-mono font-bold text-black">
                      Answer: {q.answer}
                    </p>
                  ) : (
                    <p className="text-xs text-stone-600">No mark scheme available.</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
