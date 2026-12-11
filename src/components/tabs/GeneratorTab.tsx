import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Eye,
  LayoutList,
  Printer,
  RefreshCw,
  SlidersHorizontal,
  Square,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {
  GENERATOR_TOPICS,
  getAllowedComponentsForQuery,
  getComponentsForCurriculum,
  groupAndFilterGeneratorTopics,
} from '../../data/studyData';
import { SUBJECT_CATALOG, SUBJECT_NAMES } from '../../data/subjects';
import type {
  MistakeTag,
  MistakeTagEntry,
  QuestionItem,
  ReviewQuestionItem,
  StudyLevel,
} from '../../types/portal';
import { apiFetch } from '../../utils/api';
import { AuthenticatedImage } from '../Modals';

export interface GeneratorPresetDrill {
  subject: string;
  topics: string[];
  nonce: number;
}

const MISTAKE_TAG_OPTIONS: Array<{ id: MistakeTag; label: string }> = [
  { id: 'concept_gap', label: 'Concept Gap' },
  { id: 'missing_keyword', label: 'Missing MS Keyword' },
  { id: 'calculation_slip', label: 'Calculation Slip' },
  { id: 'misread_question', label: 'Misread Question' },
];

interface GeneratorTabProps {
  defaultSubjectCode?: string;
  studyLevel?: StudyLevel;
  onChangeStudyLevel?: (level: StudyLevel) => void;
  presetDrill?: GeneratorPresetDrill | null;
  completedQuestionIds: string[];
  reviewQuestions: ReviewQuestionItem[];
  mistakeTags: Record<string, MistakeTagEntry>;
  onToggleCompleted: (questionId: string) => void;
  onMarkCompleted: (questionId: string) => void;
  onToggleReview: (question: QuestionItem) => void;
  onAddReview: (question: QuestionItem) => void;
  onSetMistakeTag: (
    questionId: string,
    tag: MistakeTag | null,
    subjectCode: string,
    topic?: string
  ) => void;
  onMergeLocalCompleted: (localIds: string[]) => void;
  onLogWorksheet: (marks: number, total: number, paperName: string, subjectCode: string) => void;
  onNotify: (msg: string, soundKind?: 'success' | 'timer') => void;
}

interface QuestionsResponsePayload {
  questions?: QuestionItem[];
  datasetAvailable?: boolean;
  sourceMode?: 'dataset' | 'directory_scan' | 'sample' | 'none';
  availableSubjects?: string[];
  availableTopics?: string[];
  topicCounts?: Record<string, number>;
  topicMsCounts?: Record<string, number>;
  totalForSubject?: number;
  totalMatched?: number;
  withMarkSchemeCount?: number;
  message?: string;
}

interface ServerMetaState {
  loaded: boolean;
  datasetAvailable: boolean;
  sourceMode: 'dataset' | 'directory_scan' | 'sample' | 'none';
  availableSubjects: string[];
  availableTopics: string[];
  topicCounts: Record<string, number>;
  topicMsCounts: Record<string, number>;
  totalForSubject: number;
  totalMatched: number;
  withMarkSchemeCount: number;
}

const COMPLETED_IDS_STORAGE_KEY = 'portal_completed_ids';

export const GeneratorTab: React.FC<GeneratorTabProps> = ({
  defaultSubjectCode,
  studyLevel = 'ALL',
  onChangeStudyLevel,
  presetDrill,
  completedQuestionIds,
  reviewQuestions,
  mistakeTags,
  onToggleCompleted,
  onMarkCompleted,
  onToggleReview,
  onAddReview,
  onSetMistakeTag,
  onMergeLocalCompleted,
  onLogWorksheet,
  onNotify,
}) => {
  const initialSubject =
    defaultSubjectCode && GENERATOR_TOPICS[defaultSubjectCode] ? defaultSubjectCode : '9701';

  const [subject, setSubject] = useState(initialSubject);
  const [component, setComponent] = useState('all');
  const [includeMathMechanics, setIncludeMathMechanics] = useState(false);
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [topicPickerOpen, setTopicPickerOpen] = useState(false);
  const [topicSearch, setTopicSearch] = useState('');
  const topicPickerRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<'unseen' | 'random' | 'review'>('unseen');
  const [count, setCount] = useState('10');

  const [localDataset, setLocalDataset] = useState<QuestionItem[] | null>(null);
  const [missingServerDataset, setMissingServerDataset] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [rescanning, setRescanning] = useState(false);

  const summaryCacheRef = useRef<Map<string, ServerMetaState>>(new Map());
  const [serverMeta, setServerMeta] = useState<ServerMetaState>({
    loaded: false,
    datasetAvailable: false,
    sourceMode: 'none',
    availableSubjects: [],
    availableTopics: [],
    topicCounts: {},
    topicMsCounts: {},
    totalForSubject: 0,
    totalMatched: 0,
    withMarkSchemeCount: 0,
  });

  const [generatedQuestions, setGeneratedQuestions] = useState<QuestionItem[]>([]);
  const [currentQ, setCurrentQ] = useState(1);
  const [viewMode, setViewMode] = useState<'focus' | 'sheet'>('focus');
  const [filtersExpanded, setFiltersExpanded] = useState(true);
  const [revealedMs, setRevealedMs] = useState<Record<string, boolean>>({});
  const [mcqChoices, setMcqChoices] = useState<Record<string, string>>({});
  const [worksheetScore, setWorksheetScore] = useState('');
  const [worksheetLogged, setWorksheetLogged] = useState(false);
  const [printArmed, setPrintArmed] = useState(false);

  useEffect(() => {
    if (generatedQuestions.length === 0) return;
    const handleKeyNav = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentQ((prev) => Math.max(1, prev - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentQ((prev) => Math.min(generatedQuestions.length, prev + 1));
      }
    };
    window.addEventListener('keydown', handleKeyNav);
    return () => window.removeEventListener('keydown', handleKeyNav);
  }, [generatedQuestions.length]);

  const lastPresetNonceRef = useRef<number>(0);
  useEffect(() => {
    if (!presetDrill || presetDrill.nonce === lastPresetNonceRef.current) return;
    lastPresetNonceRef.current = presetDrill.nonce;
    setSubject(presetDrill.subject || '9701');
    setComponent('all');
    setSelectedTopics(presetDrill.topics || []);
    setMode('unseen');
    setTopicSearch('');
    setTopicPickerOpen(false);
  }, [presetDrill]);

  useEffect(() => {
    if (!topicPickerOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (topicPickerRef.current && !topicPickerRef.current.contains(event.target as Node)) {
        setTopicPickerOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setTopicPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [topicPickerOpen]);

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

  const componentOptions = useMemo(
    () => getComponentsForCurriculum(subject, studyLevel),
    [subject, studyLevel]
  );

  useEffect(() => {
    if (component !== 'all' && !componentOptions.some((opt) => opt.val === component)) {
      setComponent('all');
    }
  }, [component, componentOptions]);

  const allowedComponents = useMemo(() => {
    if (component !== 'all') return null;
    return getAllowedComponentsForQuery(subject, studyLevel, includeMathMechanics);
  }, [component, includeMathMechanics, studyLevel, subject]);

  const extractPaperNumber = useCallback(
    (q: Pick<QuestionItem, 'paper' | 'paper_no' | 'paper_code'>): string => {
      if (q.paper !== undefined && String(q.paper).trim()) return String(q.paper).trim();
      if (q.paper_no !== undefined && String(q.paper_no).trim()) return String(q.paper_no).trim();
      const match = /_(\d)\d?$/.exec(String(q.paper_code ?? ''));
      return match ? match[1] : '';
    },
    []
  );

  const filterMatchesComponent = useCallback(
    (q: Pick<QuestionItem, 'paper' | 'paper_no' | 'paper_code'>, comp: string) => {
      const paperNum = extractPaperNumber(q);
      if (comp !== 'all') {
        return paperNum === String(comp);
      }
      if (allowedComponents && paperNum) {
        return allowedComponents.includes(paperNum);
      }
      return true;
    },
    [allowedComponents, extractPaperNumber]
  );

  const subjectReviewDeck = useMemo(() => {
    return reviewQuestions.filter((r) => String(r.subject_code) === String(subject));
  }, [reviewQuestions, subject]);

  const selectedTopicSet = useMemo(
    () => new Set(selectedTopics.map((t) => t.trim().toLowerCase())),
    [selectedTopics]
  );

  const filteredReviewDeck = useMemo(() => {
    return subjectReviewDeck.filter((r) => {
      if (!filterMatchesComponent(r, component)) return false;
      if (selectedTopicSet.size > 0) {
        const qTopic = String(r.topic ?? '').trim().toLowerCase();
        if (!selectedTopicSet.has(qTopic)) {
          return false;
        }
      }
      return true;
    });
  }, [component, filterMatchesComponent, selectedTopicSet, subjectReviewDeck]);

  const localStats = useMemo(() => {
    if (!localDataset) return null;
    const forSubject = localDataset.filter((q) => String(q.subject_code) === String(subject));
    const forComponent = forSubject.filter((q) => filterMatchesComponent(q, component));
    const topicCounts: Record<string, number> = {};
    for (const q of forComponent) {
      const t = String(q.topic ?? '').trim();
      if (t) {
        topicCounts[t] = (topicCounts[t] ?? 0) + 1;
      }
    }
    const availableTopics = Object.keys(topicCounts).sort((a, b) => {
      if (a.toLowerCase() === 'unclassified') return 1;
      if (b.toLowerCase() === 'unclassified') return -1;
      return a.localeCompare(b);
    });
    const matched = forComponent.filter((q) => {
      if (selectedTopicSet.size === 0) return true;
      return selectedTopicSet.has(String(q.topic ?? '').trim().toLowerCase());
    });
    return {
      totalForSubject: forSubject.length,
      totalMatched: matched.length,
      withMarkSchemeCount: matched.filter((q) => Boolean(q.ms_image_path || q.answer)).length,
      availableTopics,
      topicCounts,
    };
  }, [component, filterMatchesComponent, localDataset, selectedTopicSet, subject]);

  const fetchServerSummary = useCallback(
    async (forceRefresh = false) => {
      if (localDataset) return;
      if (component !== 'all' && !componentOptions.some((opt) => opt.val === component)) {
        return;
      }
      const cacheKey = `${subject}|${component}|${studyLevel}|${includeMathMechanics ? '1' : '0'}`;
      if (!forceRefresh) {
        const cached = summaryCacheRef.current.get(cacheKey);
        if (cached) {
          setMissingServerDataset(!cached.datasetAvailable);
          setServerMeta(cached);
          return;
        }
      } else {
        summaryCacheRef.current.clear();
        setRescanning(true);
      }

      try {
        const params = new URLSearchParams({
          subject_code: subject,
          component,
          topic: 'all',
          summary: '1',
        });
        if (allowedComponents && allowedComponents.length > 0) {
          params.set('components', allowedComponents.join(','));
        }
        if (forceRefresh) {
          params.set('refresh', '1');
        }
        const response = await apiFetch(`/api/questions?${params.toString()}`);
        if (!response.ok) return;
        const payload = (await response.json()) as QuestionsResponsePayload;
        const nextAvailable = payload.datasetAvailable !== false;
        const nextMeta: ServerMetaState = {
          loaded: true,
          datasetAvailable: nextAvailable,
          sourceMode: payload.sourceMode ?? (nextAvailable ? 'dataset' : 'none'),
          availableSubjects: Array.from(
            new Set((payload.availableSubjects ?? []).map((c) => String(c).trim()).filter(Boolean))
          ),
          availableTopics: payload.availableTopics ?? [],
          topicCounts: payload.topicCounts ?? {},
          topicMsCounts: payload.topicMsCounts ?? {},
          totalForSubject: payload.totalForSubject ?? 0,
          totalMatched: payload.totalMatched ?? 0,
          withMarkSchemeCount: payload.withMarkSchemeCount ?? 0,
        };
        summaryCacheRef.current.set(cacheKey, nextMeta);
        setMissingServerDataset(!nextAvailable);
        setServerMeta(nextMeta);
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
    [allowedComponents, component, componentOptions, includeMathMechanics, localDataset, onNotify, studyLevel, subject]
  );

  useEffect(() => {
    void fetchServerSummary(false);
  }, [fetchServerSummary]);

  useEffect(() => {
    const onBeforePrint = () => setPrintArmed(true);
    const onAfterPrint = () => setPrintArmed(false);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, []);

  const activeTopics = useMemo(() => {
    if (localStats) {
      return localStats.availableTopics.length > 0
        ? localStats.availableTopics
        : GENERATOR_TOPICS[subject] || [];
    }
    if (serverMeta.loaded && serverMeta.datasetAvailable) {
      return serverMeta.availableTopics.length > 0
        ? serverMeta.availableTopics
        : GENERATOR_TOPICS[subject] || [];
    }
    return GENERATOR_TOPICS[subject] || [];
  }, [localStats, serverMeta, subject]);

  const activeTopicCounts = useMemo(() => {
    if (localStats) return localStats.topicCounts;
    if (serverMeta.loaded && serverMeta.datasetAvailable) return serverMeta.topicCounts;
    return {};
  }, [localStats, serverMeta]);

  const isFlatUnclassified =
    activeTopics.length === 1 && activeTopics[0].toLowerCase() === 'unclassified';

  const selectableTopics = useMemo(() => {
    if (isFlatUnclassified) return [];
    return activeTopics;
  }, [activeTopics, isFlatUnclassified]);

  const groupedSections = useMemo(
    () =>
      groupAndFilterGeneratorTopics(subject, selectableTopics, {
        studyLevel,
        component,
        includeMathMechanics,
      }),
    [component, includeMathMechanics, selectableTopics, studyLevel, subject]
  );

  const visibleGroupedSections = useMemo(() => {
    const query = topicSearch.trim().toLowerCase();
    if (!query) return groupedSections;
    return groupedSections
      .map((sec) => ({
        section: sec.section,
        topics: sec.topics.filter((t) => t.toLowerCase().includes(query)),
      }))
      .filter((sec) => sec.topics.length > 0);
  }, [groupedSections, topicSearch]);

  const allowedCurriculumTopics = useMemo(
    () => groupedSections.flatMap((sec) => sec.topics),
    [groupedSections]
  );

  const allowedCurriculumTopicSet = useMemo(
    () => new Set(allowedCurriculumTopics.map((t) => t.trim().toLowerCase())),
    [allowedCurriculumTopics]
  );

  const filteredTopicOptions = useMemo(
    () => visibleGroupedSections.flatMap((sec) => sec.topics),
    [visibleGroupedSections]
  );

  useEffect(() => {
    setSelectedTopics((prev) => {
      if (prev.length === 0) return prev;
      const selectableMap = new Map(allowedCurriculumTopics.map((t) => [t.toLowerCase(), t]));
      const next = prev
        .map((t) => selectableMap.get(t.toLowerCase()))
        .filter((t): t is string => Boolean(t));
      return next.length === prev.length ? prev : next;
    });
  }, [allowedCurriculumTopics]);

  const handleSubjectChange = (newSub: string) => {
    setSubject(newSub);
    setComponent('all');
    setSelectedTopics([]);
    setTopicSearch('');
    setTopicPickerOpen(false);
  };

  const toggleTopicSelection = (topicName: string) => {
    const targetLower = topicName.trim().toLowerCase();
    setSelectedTopics((prev) => {
      const exists = prev.some((t) => t.trim().toLowerCase() === targetLower);
      if (exists) {
        return prev.filter((t) => t.trim().toLowerCase() !== targetLower);
      }
      return [...prev, topicName];
    });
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
    setFiltersExpanded(false);
    setRevealedMs({});
    setMcqChoices({});
    setWorksheetScore('');
    setWorksheetLogged(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filterLocalDataset = (data: QuestionItem[]): QuestionItem[] => {
    return data.filter((q) => {
      if (String(q.subject_code) !== String(subject)) return false;
      const qTopicLower = String(q.topic ?? '').trim().toLowerCase();
      if (selectedTopicSet.size > 0) {
        if (!selectedTopicSet.has(qTopicLower)) {
          return false;
        }
      } else if (!isFlatUnclassified && allowedCurriculumTopicSet.size > 0) {
        if (qTopicLower && !allowedCurriculumTopicSet.has(qTopicLower)) {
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

      const effectiveTopicsFilter =
        selectedTopics.length > 0
          ? selectedTopics
          : !isFlatUnclassified &&
              (studyLevel !== 'ALL' || (subject === '9709' && !includeMathMechanics))
            ? allowedCurriculumTopics
            : [];

      if (
        selectedTopics.length === 0 &&
        !isFlatUnclassified &&
        studyLevel !== 'ALL' &&
        allowedCurriculumTopics.length === 0
      ) {
        onNotify(`No ${studyLevel} topics/questions are indexed for ${subject} yet.`);
        return;
      }

      const targetCount = parseInt(count, 10) || 10;
      const serverLimit = Math.min(200, Math.max(targetCount + 15, targetCount * 2));
      const params = new URLSearchParams({
        subject_code: subject,
        component,
        topic: effectiveTopicsFilter.length === 1 ? effectiveTopicsFilter[0] : 'all',
        limit: String(serverLimit),
        selection_mode: mode === 'unseen' ? 'unseen' : 'random',
      });
      if (allowedComponents && allowedComponents.length > 0) {
        params.set('components', allowedComponents.join(','));
      }
      if (effectiveTopicsFilter.length > 0) {
        params.set('topics', JSON.stringify(effectiveTopicsFilter));
      }
      const url = `/api/questions?${params.toString()}`;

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

      if (!serverMeta.loaded || selectedTopics.length === 0) {
        const nextTopicCounts = payload.topicCounts ?? serverMeta.topicCounts;
        const nextTopicMsCounts = payload.topicMsCounts ?? serverMeta.topicMsCounts;
        const componentTotal =
          selectedTopics.length === 0
            ? (payload.totalMatched ?? (payload.questions?.length ?? 0))
            : Object.values(nextTopicCounts).reduce((sum, n) => sum + n, 0);
        const componentMsTotal =
          selectedTopics.length === 0
            ? (payload.withMarkSchemeCount ?? 0)
            : Object.values(nextTopicMsCounts).reduce((sum, n) => sum + n, 0);
        const updatedMeta: ServerMetaState = {
          loaded: true,
          datasetAvailable: true,
          sourceMode: payload.sourceMode ?? 'dataset',
          availableSubjects: Array.from(
            new Set((payload.availableSubjects ?? []).map((c) => String(c).trim()).filter(Boolean))
          ),
          availableTopics: payload.availableTopics ?? [],
          topicCounts: nextTopicCounts,
          topicMsCounts: nextTopicMsCounts,
          totalForSubject: payload.totalForSubject ?? componentTotal,
          totalMatched: componentTotal,
          withMarkSchemeCount: componentMsTotal,
        };
        const cacheKey = `${subject}|${component}|${studyLevel}|${includeMathMechanics ? '1' : '0'}`;
        summaryCacheRef.current.set(cacheKey, updatedMeta);
        setServerMeta(updatedMeta);
      }

      const questions = payload.questions || [];
      if (questions.length === 0) {
        onNotify('No questions found matching this component/topic filter.');
        return;
      }

      setPrintArmed(false);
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
    if (viewMode === 'focus') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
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
    const topicLabel =
      selectedTopics.length === 1
        ? ` · ${selectedTopics[0]}`
        : selectedTopics.length > 1
          ? ` · ${selectedTopics.length} topics`
          : '';
    const compLabel = component !== 'all' ? ` P${component}` : '';
    const drillTitle = `${modeLabel}: ${subject}${compLabel}${topicLabel} (${totalQuestions} Qs)`;
    onLogWorksheet(marksVal, totalQuestions, drillTitle, subject);
    setWorksheetLogged(true);
  };

  const selectClass =
    'w-full bg-[#EDEBE4]/70 dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs rounded-lg px-2.5 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/35 focus:border-[var(--accent-solid)]';

  const serverFilteredStats = useMemo(() => {
    const activeSet =
      selectedTopicSet.size > 0
        ? selectedTopicSet
        : !isFlatUnclassified &&
            (studyLevel !== 'ALL' || (subject === '9709' && !includeMathMechanics))
          ? allowedCurriculumTopicSet
          : null;

    if (!activeSet) {
      return {
        matched: serverMeta.totalMatched,
        ms: serverMeta.withMarkSchemeCount,
      };
    }
    if (activeSet.size === 0) {
      return { matched: 0, ms: 0 };
    }
    let matched = 0;
    let ms = 0;
    for (const [topicName, topicTotal] of Object.entries(serverMeta.topicCounts)) {
      if (activeSet.has(topicName.trim().toLowerCase())) {
        matched += topicTotal;
        ms += serverMeta.topicMsCounts[topicName] ?? 0;
      }
    }
    return { matched, ms };
  }, [allowedCurriculumTopicSet, includeMathMechanics, isFlatUnclassified, selectedTopicSet, serverMeta, studyLevel, subject]);

  const activeMatchedCount = localStats ? localStats.totalMatched : serverFilteredStats.matched;
  const activeMsCount = localStats ? localStats.withMarkSchemeCount : serverFilteredStats.ms;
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
    <section className="space-y-4">
      <div className="border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-3 flex flex-col sm:flex-row sm:items-end justify-between gap-3 no-print">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-[#5A5F58] dark:text-[#9C9F97]">
            Custom Worksheets &amp; Mistake Deck
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6] mt-0.5">
            Topical Past Paper Generator
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onChangeStudyLevel && (
            <div
              role="group"
              aria-label="Curriculum track filter"
              className="inline-flex bg-[#EDEBE4] dark:bg-[#141615] p-0.5 rounded-lg border border-[#E4E2DA] dark:border-[#2B2F2C] gap-0.5"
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
                      ? 'bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[var(--accent-ink)] shadow-xs'
                      : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {generatedQuestions.length > 0 && (
            <button
              type="button"
              onClick={() => setFiltersExpanded((prev) => !prev)}
              className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              <span>{filtersExpanded ? 'Hide Setup' : 'Edit Filters'}</span>
            </button>
          )}

          {!localDataset && (
            <button
              type="button"
              disabled={rescanning}
              onClick={() => void fetchServerSummary(true)}
              className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent-ink)] ${rescanning ? 'animate-spin' : ''}`} />
              <span>{rescanning ? 'Rescanning...' : 'Rescan Resources'}</span>
            </button>
          )}

          {localDataset && (
            <button
              type="button"
              onClick={() => setLocalDataset(null)}
              className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] hover:border-[#B83232] text-[#5A5F58] dark:text-[#9C9F97] text-xs font-semibold rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Use Server PNGs</span>
            </button>
          )}

          <label className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
            <span>{localDataset ? `Loaded (${localDataset.length} Qs)` : 'Load questions.json'}</span>
            <input type="file" accept=".json" onChange={handleUploadLocalQuestions} className="hidden" />
          </label>
        </div>
      </div>

      {missingServerDataset && mode !== 'review' && (
        <div className="bg-[#FDF8EE] dark:bg-[#281F12] border border-[#EAD4B0] dark:border-[#594322] p-4 rounded-[10px] text-xs text-[#B4690E] dark:text-[#E3A04F] no-print">
          No question bank was found on the server yet. Place your exam PNGs in <code className="font-mono">resources/Alevel/questions/</code> and mark schemes in <code className="font-mono">resources/Alevel/mark_schemes/</code> (or upload <code className="font-mono">questions.json</code> using <strong>Load questions.json</strong> above).
        </div>
      )}

      {(filtersExpanded || generatedQuestions.length === 0) && (
        <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] shadow-[0_2px_8px_rgba(24,24,21,0.04)] p-4 sm:p-5 rounded-[10px] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 no-print">
        <div>
          <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
            Subject
          </label>
          <select
            value={subject}
            onChange={(e) => handleSubjectChange(e.target.value)}
            className={selectClass}
          >
            {SUBJECT_CATALOG.map((s) => (
              <option key={s.code} value={s.code}>
                {s.label}
              </option>
            ))}
            {Array.from(
              new Set(
                serverMeta.availableSubjects
                  .map((c) => String(c).trim())
                  .filter(
                    (code) =>
                      Boolean(code) &&
                      code !== '9990' &&
                      code !== '9093' &&
                      !SUBJECT_CATALOG.some((s) => s.code === code)
                  )
              )
            ).map((code) => (
              <option key={code} value={code}>
                {SUBJECT_NAMES[code] || `Subject ${code}`}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
            Paper / Component {studyLevel !== 'ALL' ? `(${studyLevel})` : ''}
          </label>
          <select
            value={component}
            onChange={(e) => setComponent(e.target.value)}
            className={selectClass}
          >
            <option value="all">
              {studyLevel === 'ALL'
                ? 'All Papers / Components'
                : `All ${studyLevel} Papers`}
            </option>
            {componentOptions.map((opt) => (
              <option key={opt.val} value={opt.val}>
                {opt.label}
              </option>
            ))}
          </select>
          {subject === '9709' && component === 'all' && studyLevel !== 'A2' && (
            <label className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-stone-600 dark:text-stone-400 cursor-pointer">
              <input
                type="checkbox"
                checked={includeMathMechanics}
                onChange={(e) => setIncludeMathMechanics(e.target.checked)}
                className="w-3.5 h-3.5 accent-[var(--accent-solid)]"
              />
              <span>Include Paper 4 (Mechanics)</span>
            </label>
          )}
        </div>

        <div className="relative" ref={topicPickerRef}>
          <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
            Topics {selectedTopics.length > 0 ? `(${selectedTopics.length} selected)` : ''}
          </label>
          <button
            type="button"
            disabled={isFlatUnclassified}
            onClick={() => setTopicPickerOpen((prev) => !prev)}
            className={`${selectClass} flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-60`}
          >
            <span className="truncate">
              {selectedTopics.length === 0
                ? isFlatUnclassified
                  ? 'All Topics (All Scanned PNGs)'
                  : 'All Topics'
                : selectedTopics.length === 1
                  ? selectedTopics[0]
                  : `${selectedTopics.length} topics selected`}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 shrink-0 text-stone-400 transition-transform ${
                topicPickerOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {topicPickerOpen && (
            <div className="absolute left-0 w-full sm:w-80 top-full mt-1.5 z-40 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] rounded-[10px] shadow-lg overflow-hidden">
              <div className="p-2.5 border-b border-[#E4E2DA] dark:border-[#2B2F2C] space-y-2">
                <input
                  type="text"
                  value={topicSearch}
                  onChange={(e) => setTopicSearch(e.target.value)}
                  placeholder="Filter topics..."
                  className="w-full bg-[#EDEBE4]/70 dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs rounded-lg px-2.5 py-1.5 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
                />
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSelectedTopics([])}
                    className="px-2 py-1 rounded-md border border-[#E4E2DA] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97] hover:border-[var(--accent-solid)] cursor-pointer"
                  >
                    All Topics (Clear)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = Array.from(
                        new Set([...selectedTopics, ...filteredTopicOptions])
                      );
                      setSelectedTopics(next);
                    }}
                    className="px-2 py-1 rounded-md border border-[#E4E2DA] dark:border-[#2B2F2C] text-[var(--accent-ink)] hover:border-[var(--accent-solid)] cursor-pointer"
                  >
                    Select {topicSearch.trim() ? 'Filtered' : 'All'} ({filteredTopicOptions.length})
                  </button>
                </div>
              </div>

              <div className="max-h-72 overflow-y-auto">
                {!topicSearch.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTopics([]);
                      setTopicPickerOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 border-b border-[#E4E2DA] dark:border-[#2B2F2C] hover:bg-[#FAF9F5] dark:hover:bg-[#222623] cursor-pointer ${
                      selectedTopics.length === 0
                        ? 'font-semibold text-[var(--accent-ink)] bg-[var(--accent-wash)]'
                        : 'text-[#5A5F58] dark:text-[#9C9F97]'
                    }`}
                  >
                    <span>All Topics ({allowedCurriculumTopics.length})</span>
                    {selectedTopics.length === 0 && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                )}

                {visibleGroupedSections.length === 0 ? (
                  <div className="px-3 py-4 text-xs text-[#5A5F58] dark:text-[#9C9F97] text-center">
                    No topics match &ldquo;{topicSearch}&rdquo;
                  </div>
                ) : (
                  visibleGroupedSections.map((sec) => (
                    <div key={sec.section}>
                      <div className="px-3 py-1.5 text-[10px] font-mono uppercase tracking-wider text-[#5A5F58] dark:text-[#9C9F97] bg-[#FAF9F5] dark:bg-[#171A18] border-y border-[#E4E2DA] dark:border-[#2B2F2C] sticky top-0">
                        {sec.section}
                      </div>
                      <div className="divide-y divide-[#E4E2DA]/60 dark:divide-[#2B2F2C]/60">
                        {sec.topics.map((t) => {
                          const isChecked = selectedTopicSet.has(t.trim().toLowerCase());
                          const topicCount = activeTopicCounts[t];
                          return (
                            <button
                              key={t}
                              type="button"
                              onClick={() => toggleTopicSelection(t)}
                              className={`w-full px-3 py-2 text-left text-xs flex items-center gap-2.5 hover:bg-[#FAF9F5] dark:hover:bg-[#222623] cursor-pointer ${
                                isChecked
                                  ? 'bg-[var(--accent-wash)] text-[#1E211E] dark:text-[#ECEBE6] font-medium'
                                  : 'text-[#5A5F58] dark:text-[#9C9F97]'
                              }`}
                            >
                              <span
                                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                  isChecked
                                    ? 'bg-[var(--accent-solid)] border-[var(--accent-solid)] text-[var(--accent-fg)]'
                                    : 'border-[#D8D5CB] dark:border-[#2B2F2C] bg-[#FFFFFF] dark:bg-[#141615]'
                                }`}
                              >
                                {isChecked && <Check className="w-3 h-3" />}
                              </span>
                              <span className="flex-1 leading-snug">{t}</span>
                              {topicCount !== undefined && (
                                <span className="text-[11px] font-mono tabular-nums text-[#7B8077] shrink-0">
                                  {topicCount}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="px-3 py-2 border-t border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#FAF9F5] dark:bg-[#171A18] flex items-center justify-between text-[11px] text-[#5A5F58] dark:text-[#9C9F97]">
                <span>
                  {selectedTopics.length === 0
                    ? 'Including all topics'
                    : `${selectedTopics.length} topic${selectedTopics.length === 1 ? '' : 's'} active`}
                </span>
                <button
                  type="button"
                  onClick={() => setTopicPickerOpen(false)}
                  className="px-2.5 py-1 rounded-md bg-[var(--accent-solid)] text-[var(--accent-fg)] font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}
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

        {selectedTopics.length > 0 && (
          <div className="sm:col-span-2 lg:col-span-5 flex flex-wrap items-center gap-1.5 pt-1">
            {selectedTopics.map((t) => {
              const topicCount = activeTopicCounts[t];
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => toggleTopicSelection(t)}
                  className="px-2.5 py-1 bg-[#FAF9F5] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[#B83232] text-[#1E211E] dark:text-[#ECEBE6] text-[11px] font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{t}</span>
                  {topicCount !== undefined && (
                    <span className="font-mono text-[10px] text-[#5A5F58] dark:text-[#9C9F97]">({topicCount})</span>
                  )}
                  <X className="w-3 h-3 text-[#7B8077]" />
                </button>
              );
            })}
            {selectedTopics.length > 1 && (
              <button
                type="button"
                onClick={() => setSelectedTopics([])}
                className="px-2 py-1 text-[11px] font-medium text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>
        )}

        <div className="sm:col-span-2 lg:col-span-5 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E4E2DA] dark:border-[#2B2F2C]">
          <div className="text-xs text-[#5A5F58] dark:text-[#9C9F97] flex flex-wrap items-center gap-x-3 gap-y-1">
            {mode === 'review' ? (
              <span>
                <strong className="font-mono tabular-nums text-[#B4690E] dark:text-[#E3A04F]">
                  {filteredReviewDeck.length}
                </strong>{' '}
                flagged review question{filteredReviewDeck.length === 1 ? '' : 's'} matching filter ({subjectReviewDeck.length} total in {subject})
              </span>
            ) : localDataset || serverMeta.loaded ? (
              <>
                <span>
                  <strong className="font-mono tabular-nums text-[#1E211E] dark:text-[#ECEBE6]">
                    {activeMatchedCount}
                  </strong>{' '}
                  matching question{activeMatchedCount === 1 ? '' : 's'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="font-mono tabular-nums text-[#157A4B] dark:text-[#57C49B]">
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
              <strong className="font-mono tabular-nums text-[#B4690E] dark:text-[#E3A04F]">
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
                className="px-3.5 py-2 bg-[#FDF8EE] dark:bg-[#281F12] hover:border-[#B4690E] text-[#B4690E] dark:text-[#E3A04F] border border-[#EAD4B0] dark:border-[#594322] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>Drill Review Deck ({subjectReviewDeck.length})</span>
              </button>
            )}

            <button
              type="button"
              disabled={generating}
              onClick={handleGenerate}
              className="px-5 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-95 disabled:opacity-60 font-semibold text-xs rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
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
      )}

      {generatedQuestions.length > 0 && (() => {
        const mcqItems = generatedQuestions.filter((q) =>
          Boolean(q.answer && /^[A-D]$/i.test(q.answer.trim()))
        );
        const mcqAttempted = mcqItems.filter((q) => Boolean(mcqChoices[String(q.id)]));
        const mcqCorrectCount = mcqAttempted.filter(
          (q) => mcqChoices[String(q.id)] === String(q.answer).trim().toUpperCase()
        ).length;

        const visibleEntries =
          viewMode === 'focus'
            ? (() => {
                const idx = Math.max(0, Math.min(generatedQuestions.length - 1, currentQ - 1));
                const item = generatedQuestions[idx];
                return item ? [{ q: item, qNum: idx + 1 }] : [];
              })()
            : generatedQuestions.map((q, idx) => ({ q, qNum: idx + 1 }));

        return (
        <div className="space-y-3.5">
          {/* Drill Control + Clickable Question Jumper */}
          <div className="lg:sticky lg:top-3 z-30 bg-[#FFFFFF]/95 dark:bg-[#1B1E1C]/95 backdrop-blur border border-[#E4E2DA] dark:border-[#2B2F2C] px-3.5 py-2.5 rounded-[10px] shadow-[0_2px_8px_rgba(24,24,21,0.04)] space-y-2.5 no-print">
            <div className="flex flex-wrap justify-between items-center gap-2.5">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <div className="inline-flex bg-[#EDEBE4] dark:bg-[#141615] p-0.5 rounded-lg border border-[#E4E2DA] dark:border-[#2B2F2C] gap-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('focus')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                      viewMode === 'focus'
                        ? 'bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[var(--accent-ink)] shadow-xs'
                        : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                    }`}
                  >
                    <Square className="w-3 h-3" />
                    <span>Focus (1 Q)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('sheet')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                      viewMode === 'sheet'
                        ? 'bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[var(--accent-ink)] shadow-xs'
                        : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                    }`}
                  >
                    <LayoutList className="w-3 h-3" />
                    <span>Full Sheet</span>
                  </button>
                </div>

                <span className="font-mono tabular-nums font-semibold text-[var(--accent-ink)]">
                  Q{currentQ} / {generatedQuestions.length}
                </span>
                {mcqAttempted.length > 0 && (
                  <span className="font-mono tabular-nums text-[#157A4B] dark:text-[#57C49B]">
                    · MCQ: {mcqCorrectCount}/{mcqAttempted.length}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <form onSubmit={handleSubmitWorksheetScore} className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={generatedQuestions.length}
                    step="any"
                    disabled={worksheetLogged}
                    value={worksheetScore}
                    onChange={(e) => setWorksheetScore(e.target.value)}
                    placeholder={`Score/${generatedQuestions.length}`}
                    aria-label="Worksheet self-score"
                    className="w-20 bg-[#EDEBE4]/70 dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs font-mono tabular-nums rounded-lg px-2 py-1 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)] disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={worksheetLogged}
                    className="px-2.5 py-1.5 bg-[#FAF9F5] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                    <span>{worksheetLogged ? 'Logged' : 'Log'}</span>
                  </button>
                </form>

                <button
                  type="button"
                  disabled={currentQ <= 1}
                  onClick={() => scrollToQuestion(Math.max(1, currentQ - 1))}
                  className="px-2.5 py-1.5 bg-[#FAF9F5] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  {viewMode === 'focus' ? (
                    <ArrowLeft className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowUp className="w-3.5 h-3.5" />
                  )}
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={currentQ >= generatedQuestions.length}
                  onClick={() =>
                    scrollToQuestion(Math.min(generatedQuestions.length, currentQ + 1))
                  }
                  className="px-2.5 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  <span>Next</span>
                  {viewMode === 'focus' ? (
                    <ArrowRight className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDown className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPrintArmed(true);
                    window.setTimeout(() => window.print(), 250);
                  }}
                  className="px-2.5 py-1.5 bg-[#FAF9F5] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Print</span>
                </button>
              </div>
            </div>

            {/* Direct 1-click question number strip */}
            <div className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1.5 sm:gap-1 pt-2 border-t border-[#E4E2DA] dark:border-[#2B2F2C]">
              {generatedQuestions.map((gq, i) => {
                const n = i + 1;
                const k = String(gq.id);
                const isActive = n === currentQ;
                const done = completedSet.has(k);
                const rev = reviewSet.has(k);
                const chosen = mcqChoices[k];
                const ans =
                  typeof gq.answer === 'string' && /^[A-D]$/i.test(gq.answer.trim())
                    ? gq.answer.trim().toUpperCase()
                    : '';
                const wrongMcq = Boolean(ans && chosen && chosen !== ans);

                let btnClass =
                  'bg-[#FAF9F5] dark:bg-[#141615] border-[#E4E2DA] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97] hover:border-[var(--accent-solid)]';
                if (isActive) {
                  btnClass =
                    'bg-[var(--accent-solid)] border-[var(--accent-solid)] text-[var(--accent-fg)] font-bold';
                } else if (wrongMcq) {
                  btnClass =
                    'bg-[#FDF2F2] dark:bg-[#2A1515] border-[#EBCBCB] dark:border-[#5C2929] text-[#B83232] dark:text-[#F28B82]';
                } else if (rev) {
                  btnClass =
                    'bg-[#FDF8EE] dark:bg-[#281F12] border-[#EAD4B0] dark:border-[#594322] text-[#B4690E] dark:text-[#E3A04F]';
                } else if (done) {
                  btnClass =
                    'bg-[#E7F1EC] dark:bg-[#13261E] border-[#C3DEC9] dark:border-[#24493A] text-[#157A4B] dark:text-[#57C49B]';
                }

                return (
                  <button
                    key={`${k}-jump-${n}`}
                    type="button"
                    onClick={() => scrollToQuestion(n)}
                    aria-label={`Jump to question ${n}`}
                    className={`w-9 h-9 sm:w-7 sm:h-7 shrink-0 rounded-md border text-xs sm:text-[11px] font-mono tabular-nums transition-colors cursor-pointer ${btnClass}`}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </div>

          <div className={viewMode === 'focus' ? 'space-y-4' : 'space-y-5 max-w-4xl mx-auto'}>
            {visibleEntries.map(({ q, qNum }) => {
              const qKey = String(q.id);
              const isDone = completedSet.has(qKey);
              const isInReview = reviewSet.has(qKey);
              const isRevealed = Boolean(revealedMs[qKey]);
              const isLast = qNum === generatedQuestions.length;
              const verifiedMcqAnswer =
                typeof q.answer === 'string' && /^[A-D]$/i.test(q.answer.trim())
                  ? q.answer.trim().toUpperCase()
                  : '';
              const chosenMcq = mcqChoices[qKey];
              const mcqRight = Boolean(verifiedMcqAnswer && chosenMcq === verifiedMcqAnswer);
              const mcqWrong = Boolean(verifiedMcqAnswer && chosenMcq && chosenMcq !== verifiedMcqAnswer);
              const activeTag = mistakeTags[qKey]?.tag;
              const sideBySide = viewMode === 'focus' && isRevealed;

              return (
                <div
                  key={`${qKey}-${qNum}`}
                  id={`q-card-${qNum}`}
                  className="question-card scroll-mt-32 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] p-4 sm:p-5 rounded-[10px] shadow-[0_2px_8px_rgba(24,24,21,0.04)] space-y-3.5"
                >
                  <div className="flex flex-wrap justify-between items-center gap-2 border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-2.5">
                    <div className="flex items-center gap-2 text-xs text-[#5A5F58] dark:text-[#9C9F97]">
                      <span className="font-mono font-bold text-[var(--accent-ink)]">
                        Q{qNum}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{q.paper_code || 'A-Level'}</span>
                      {q.topic && q.topic.toLowerCase() !== 'unclassified' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#1E211E] dark:text-[#ECEBE6]">{q.topic}</span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setRevealedMs((prev) => ({ ...prev, [qKey]: !prev[qKey] }))
                      }
                      className="no-print px-3 py-1.5 bg-[#FAF9F5] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[var(--accent-ink)] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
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

                  {/* Warm Exam Studio Surround Framing Question / MS Sheets */}
                  <div className={sideBySide ? 'grid grid-cols-1 lg:grid-cols-2 gap-4 items-start' : 'space-y-3.5'}>
                    <div className="bg-[#EAE8E1]/65 dark:bg-[#101211] p-3 sm:p-4 rounded-lg border border-[#E4E2DA] dark:border-[#2B2F2C] flex justify-center">
                      <AuthenticatedImage
                        filePath={q.q_image_path || ''}
                        alt={`Question ${qNum}`}
                        zoomable
                        className={viewMode === 'focus' ? 'max-h-[54vh] w-auto object-contain rounded' : 'rounded'}
                        priority={viewMode === 'focus' || qNum <= 3}
                      />
                    </div>

                    {isRevealed && (
                      <div className="no-print space-y-2">
                        <p className="text-xs font-semibold text-[#157A4B] dark:text-[#57C49B]">
                          {q.ms_image_path ? 'Mark Scheme Solution' : 'Verified Answer'}
                        </p>
                        {q.ms_image_path ? (
                          <div className="bg-[#EAE8E1]/65 dark:bg-[#101211] p-3 sm:p-4 rounded-lg border border-[#E4E2DA] dark:border-[#2B2F2C] flex justify-center">
                            <AuthenticatedImage
                              filePath={q.ms_image_path}
                              alt={`Mark Scheme ${qNum}`}
                              zoomable
                              className={viewMode === 'focus' ? 'max-h-[54vh] w-auto object-contain rounded' : 'rounded'}
                              priority
                            />
                          </div>
                        ) : q.answer ? (
                          <div className="bg-[#E7F1EC] dark:bg-[#13261E] p-4 rounded-lg border border-[#C3DEC9] dark:border-[#24493A] flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <span className="text-xs text-[#5A5F58] dark:text-[#9C9F97] font-medium">
                                Correct Answer:
                              </span>
                              <span className="font-mono text-base font-bold text-[#157A4B] dark:text-[#57C49B]">
                                {q.answer}
                              </span>
                            </div>
                            {q.answer_status && (
                              <span className="text-xs font-mono text-[#5A5F58] dark:text-[#9C9F97]">
                                {q.answer_status}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="bg-[#FAF9F5] dark:bg-[#141615] p-3 rounded-lg border border-[#E4E2DA] dark:border-[#2B2F2C] text-xs text-[#5A5F58] dark:text-[#9C9F97] text-center">
                            No mark scheme or answer recorded for this question yet.
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {verifiedMcqAnswer && (
                    <div className="no-print flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono uppercase tracking-wider text-[#5A5F58] dark:text-[#9C9F97]">
                          MCQ Answer:
                        </span>
                        {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                          const pickedThis = chosenMcq === letter;
                          const isKey = verifiedMcqAnswer === letter;
                          let cls =
                            'bg-[#FAF9F5] dark:bg-[#141615] border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] hover:border-[var(--accent-solid)]';
                          if (chosenMcq) {
                            if (isKey) {
                              cls = 'bg-[#157A4B] border-[#157A4B] text-white';
                            } else if (pickedThis) {
                              cls = 'bg-[#B83232] border-[#B83232] text-white';
                            }
                          }
                          return (
                            <button
                              key={letter}
                              type="button"
                              disabled={Boolean(chosenMcq)}
                              onClick={() => {
                                setMcqChoices((prev) => ({ ...prev, [qKey]: letter }));
                                if (letter === verifiedMcqAnswer) {
                                  onMarkCompleted(qKey);
                                  onNotify(`Q${qNum}: Correct (${letter}) — marked solved.`, 'success');
                                } else {
                                  onAddReview(q);
                                  setRevealedMs((prev) => ({ ...prev, [qKey]: true }));
                                  onNotify(
                                    `Q${qNum}: Correct answer is ${verifiedMcqAnswer} — added to Review Deck.`
                                  );
                                }
                              }}
                              className={`w-11 h-11 sm:w-10 sm:h-9 rounded-lg border font-mono text-xs font-bold transition-colors cursor-pointer disabled:cursor-default ${cls}`}
                            >
                              {letter}
                            </button>
                          );
                        })}
                      </div>

                      {chosenMcq && (
                        <span
                          className={`text-xs font-mono font-semibold ${
                            mcqRight
                              ? 'text-[#157A4B] dark:text-[#57C49B]'
                              : 'text-[#B83232] dark:text-[#F28B82]'
                          }`}
                        >
                          {mcqRight
                            ? `Verified Correct (${verifiedMcqAnswer}) · Synced Solved`
                            : `Incorrect (Picked ${chosenMcq}, Key ${verifiedMcqAnswer}) · Added to Review Deck`}
                        </span>
                      )}
                    </div>
                  )}

                  {(isRevealed || isInReview || mcqWrong) && (
                    <div className="no-print flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#E4E2DA] dark:border-[#2B2F2C]">
                      <span className="text-[11px] font-mono text-[#5A5F58] dark:text-[#9C9F97] mr-1">
                        Error Tag:
                      </span>
                      {MISTAKE_TAG_OPTIONS.map((opt) => {
                        const active = activeTag === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              onSetMistakeTag(
                                qKey,
                                active ? null : opt.id,
                                String(q.subject_code),
                                q.topic
                              )
                            }
                            className={`px-2.5 py-1 rounded-md border text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#B83232] border-[#B83232] text-white font-semibold'
                                : 'bg-[#FAF9F5] dark:bg-[#141615] border-[#D8D5CB] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97] hover:border-[#B83232]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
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
                            : 'bg-[#FAF9F5] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6]'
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
                            ? 'bg-[#B4690E] text-white border border-[#B4690E]'
                            : 'bg-[#FAF9F5] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97] hover:border-[#B4690E]'
                        }`}
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                        <span>{isInReview ? 'In Review Deck' : 'Review Later'}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {qNum > 1 && (
                        <button
                          type="button"
                          onClick={() => scrollToQuestion(qNum - 1)}
                          className="px-3 py-1.5 bg-[#FAF9F5] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97] text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>Previous</span>
                        </button>
                      )}
                      {!isLast && (
                        <button
                          type="button"
                          onClick={() => scrollToQuestion(qNum + 1)}
                          className="px-3.5 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <span>Next Question</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {printArmed && (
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
                        priority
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
          )}
        </div>
        );
      })()}
    </section>
  );
};
