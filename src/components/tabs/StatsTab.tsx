import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Clock,
  Copy,
  Download,
  FileInput,
  Flame,
  Grid2x2,
  Pencil,
  Plus,
  Star,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  evaluateCambridgeGrade,
  getGradeColorClass,
  parsePaperIdentity,
  SUBJECT_NAMES,
} from '../../data/gradeThresholds';
import { SUBJECT_CATALOG } from '../../data/subjects';
import { getLetterGrade } from '../../data/studyData';
import type {
  FlaggedPaper,
  MistakeTag,
  PaperLog,
  TopicConfidence,
  UserPortalCache,
} from '../../types/portal';
import { apiFetch } from '../../utils/api';
import { ArenaPanel } from '../ArenaPanel';
import { PromptModal } from '../Modals';

interface StatsTabProps {
  currentUserName: string;
  cache: UserPortalCache;
  onUpdateGoal: (goal: string) => void;
  onAddStudyMinutes: (minutes: number, dateKey?: string) => void;
  onDeleteLog: (id: number) => void;
  onToggleFlag: (code: string, name: string) => void;
  onImportPeer: (peerUser: string, peerLogs: PaperLog[]) => void;
  onRestoreBackup: (data: UserPortalCache) => void;
  onDrillWeakTopics?: (subjectCode: string, topics: string[]) => void;
  onNotify: (msg: string, soundKind?: 'success' | 'timer') => void;
}

const MISTAKE_LABELS: Record<MistakeTag, string> = {
  concept_gap: 'Concept Gap',
  missing_keyword: 'Missing MS Keyword',
  calculation_slip: 'Calculation Slip',
  misread_question: 'Misread Question',
};

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatMinutesLabel(totalMinutes: number): string {
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hrs = Math.floor(totalMinutes / 60);
  const rem = totalMinutes % 60;
  return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
}

function encodeSnippet(payload: unknown): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

function decodeSnippet(raw: string): unknown {
  const binary = atob(raw.trim());
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const json = new TextDecoder().decode(bytes);
  return JSON.parse(json);
}

export const StatsTab: React.FC<StatsTabProps> = ({
  currentUserName,
  cache,
  onUpdateGoal,
  onAddStudyMinutes,
  onDeleteLog,
  onToggleFlag,
  onImportPeer,
  onRestoreBackup,
  onDrillWeakTopics,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'arena' | 'mastery' | 'activity' | 'review'>('arena');
  const [heatPage, setHeatPage] = useState(0);
  const [historyPage, setHistoryPage] = useState(0);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [snippetModalOpen, setSnippetModalOpen] = useState(false);
  const [logMinutes, setLogMinutes] = useState('45');
  const [logDateKey, setLogDateKey] = useState(() => toLocalDateKey(new Date()));
  const [heatSubject, setHeatSubject] = useState('9701');
  const [heatMaps, setHeatMaps] = useState<
    Record<
      string,
      {
        topicCounts: Record<string, number>;
        idTopics: Record<string, string>;
        availableSubjects: string[];
      }
    >
  >({});

  useEffect(() => {
    if (heatMaps[heatSubject]) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(
          `/api/questions?subject_code=${encodeURIComponent(
            heatSubject
          )}&component=all&topic=all&summary=1&include_id_map=1`
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          topicCounts?: Record<string, number>;
          idTopics?: Record<string, string>;
          availableSubjects?: string[];
        };
        if (cancelled) return;
        setHeatMaps((prev) => ({
          ...prev,
          [heatSubject]: {
            topicCounts: data.topicCounts || {},
            idTopics: data.idTopics || {},
            availableSubjects: data.availableSubjects || [],
          },
        }));
      } catch {
        // Ignore network error for optional heatmap
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [heatMaps, heatSubject]);

  const logs: PaperLog[] = cache.logs || [];
  const flagged: FlaggedPaper[] = cache.flagged || [];
  const topics = cache.topics || {};
  const goalTarget = parseInt(cache.goal || '5', 10) || 5;
  const streak = cache.streak || 0;
  const peerData = cache.peer_data || {};
  const studyMinutesMap = cache.study_minutes || {};
  const completedSet = useMemo(
    () => new Set((cache.completed_questions || []).map(String)),
    [cache.completed_questions]
  );
  const reviewQuestions = cache.review_questions || [];
  const mistakeTags = cache.mistake_tags || {};

  const last7Days = useMemo(() => {
    const out: Array<{
      dateKey: string;
      shortDay: string;
      fullLabel: string;
      minutes: number;
    }> = [];
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date();
      d.setDate(d.getDate() - offset);
      const dateKey = toLocalDateKey(d);
      const shortDay = d.toLocaleDateString(undefined, { weekday: 'short' });
      const fullLabel = d.toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
      out.push({
        dateKey,
        shortDay,
        fullLabel,
        minutes: Number(studyMinutesMap[dateKey] || 0),
      });
    }
    return out;
  }, [studyMinutesMap]);

  const total7dMinutes = useMemo(
    () => last7Days.reduce((acc, item) => acc + item.minutes, 0),
    [last7Days]
  );
  const avg7dMinutes = Math.round(total7dMinutes / 7);

  const avgPct =
    logs.length > 0
      ? Math.round(
          (logs.reduce((acc, l) => acc + (l.total > 0 ? l.marks / l.total : 0), 0) / logs.length) *
            100
        )
      : 0;
  const gradeInfo = logs.length > 0 ? getLetterGrade(avgPct) : null;

  const subjectSummaries = useMemo(() => {
    const groups: Record<
      string,
      { subject: string; count: number; pctSum: number; gradePts: number }
    > = {};
    const gradeScoreMap: Record<string, number> = {
      'A*': 6,
      A: 5,
      B: 4,
      C: 3,
      D: 2,
      E: 1,
      U: 0,
    };
    const ptsToGrade = (pts: number): string => {
      if (pts >= 5.5) return 'A*';
      if (pts >= 4.5) return 'A';
      if (pts >= 3.5) return 'B';
      if (pts >= 2.5) return 'C';
      if (pts >= 1.5) return 'D';
      if (pts >= 0.6) return 'E';
      return 'U';
    };

    logs.forEach((l) => {
      const parsed = parsePaperIdentity(l.name);
      const sub = l.subject || parsed.subject;
      if (!sub) return;
      const evalRes = evaluateCambridgeGrade({
        marks: l.marks,
        total: l.total,
        subject: sub,
        paper: l.paper || parsed.paper,
        paperName: l.name,
        customCutoffA: l.cutoffA,
      });
      const pct = l.total > 0 ? (l.marks / l.total) * 100 : 0;
      if (!groups[sub]) {
        groups[sub] = { subject: sub, count: 0, pctSum: 0, gradePts: 0 };
      }
      groups[sub].count += 1;
      groups[sub].pctSum += pct;
      groups[sub].gradePts += gradeScoreMap[evalRes.grade] ?? 0;
    });

    return Object.values(groups)
      .sort((a, b) => a.subject.localeCompare(b.subject))
      .map((g) => {
        const avg = Math.round(g.pctSum / g.count);
        const estGrade = ptsToGrade(g.gradePts / g.count);
        return {
          subject: g.subject,
          label: SUBJECT_NAMES[g.subject] || g.subject,
          count: g.count,
          avgPct: avg,
          grade: estGrade,
          colorClass: getGradeColorClass(estGrade),
        };
      });
  }, [logs]);

  const weakTopics: string[] = [];
  Object.entries(topics).forEach(([sub, map]) => {
    Object.entries(map).forEach(([topic, status]) => {
      if ((status as TopicConfidence) === 'weak') {
        weakTopics.push(`[${sub}] ${topic}`);
      }
    });
  });

  const logsWithNotes = logs.filter((l) => l.notes && l.notes.trim() !== '');

  const heatmapRows = useMemo(() => {
    const subMap = heatMaps[heatSubject];
    if (!subMap) return [];
    const solvedByTopic: Record<string, number> = {};
    for (const qId of completedSet) {
      const t = subMap.idTopics[qId];
      if (t) {
        solvedByTopic[t] = (solvedByTopic[t] || 0) + 1;
      }
    }
    const reviewByTopic: Record<string, number> = {};
    for (const rq of reviewQuestions) {
      if (String(rq.subject_code) === heatSubject && rq.topic) {
        reviewByTopic[rq.topic] = (reviewByTopic[rq.topic] || 0) + 1;
      }
    }
    return Object.entries(subMap.topicCounts)
      .filter(([topic]) => topic.toLowerCase() !== 'unclassified')
      .map(([topic, total]) => {
        const solved = Math.min(total, solvedByTopic[topic] || 0);
        const flaggedCount = reviewByTopic[topic] || 0;
        const pct = total > 0 ? Math.round((solved / total) * 100) : 0;
        return { topic, total, solved, flaggedCount, pct };
      })
      .sort((a, b) => a.topic.localeCompare(b.topic));
  }, [completedSet, heatMaps, heatSubject, reviewQuestions]);

  const weakestHeatmapTopics = useMemo(() => {
    if (heatmapRows.length === 0) return [];
    return [...heatmapRows]
      .filter((r) => r.total > 0)
      .sort((a, b) => {
        if (b.flaggedCount !== a.flaggedCount) return b.flaggedCount - a.flaggedCount;
        if (a.pct !== b.pct) return a.pct - b.pct;
        return b.total - a.total;
      })
      .slice(0, 4)
      .map((r) => r.topic);
  }, [heatmapRows]);

  const mistakeBreakdown = useMemo(() => {
    const counts: Record<MistakeTag, number> = {
      concept_gap: 0,
      missing_keyword: 0,
      calculation_slip: 0,
      misread_question: 0,
    };
    let totalTagged = 0;
    for (const entry of Object.values(mistakeTags)) {
      if (entry && counts[entry.tag] !== undefined) {
        counts[entry.tag] += 1;
        totalTagged += 1;
      }
    }
    return {
      totalTagged,
      items: (Object.keys(MISTAKE_LABELS) as MistakeTag[]).map((id) => ({
        id,
        label: MISTAKE_LABELS[id],
        count: counts[id],
        pct: totalTagged > 0 ? Math.round((counts[id] / totalTagged) * 100) : 0,
      })),
    };
  }, [mistakeTags]);

  const handleLogDurationSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(logMinutes, 10);
    if (Number.isNaN(parsed) || parsed <= 0 || parsed > 720) {
      onNotify('Enter a study session duration between 1 and 720 minutes.');
      return;
    }
    onAddStudyMinutes(parsed, logDateKey);
  };

  const handleCopySnippet = async () => {
    const snippet = encodeSnippet({ user: currentUserName, logs });
    try {
      await navigator.clipboard.writeText(snippet);
      onNotify('Copied your score snippet to clipboard.');
    } catch {
      onNotify('Could not copy automatically. Please allow clipboard access.');
    }
  };

  const handleImportSnippet = (rawInput: string) => {
    setSnippetModalOpen(false);
    if (!rawInput.trim()) return;
    try {
      const parsed = decodeSnippet(rawInput) as { user?: string; logs?: PaperLog[] };
      if (parsed && parsed.user && Array.isArray(parsed.logs)) {
        onImportPeer(parsed.user, parsed.logs);
        onNotify(`Imported stats for ${parsed.user}.`);
      } else {
        onNotify('Invalid snippet format.');
      }
    } catch {
      onNotify('Invalid snippet code.');
    }
  };

  const handleExportBackup = () => {
    const backupData = {
      user: currentUserName,
      logs,
      flagged,
      topics,
      study_minutes: studyMinutesMap,
      goal: String(goalTarget),
    };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alevel_portal_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(String(e.target?.result || '{}')) as UserPortalCache;
        onRestoreBackup(parsed);
        onNotify('Successfully restored portal progress from backup.');
      } catch {
        onNotify('Invalid backup JSON file.');
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const HEAT_PAGE_SIZE = 12;
  const heatTotalPages = Math.max(1, Math.ceil(heatmapRows.length / HEAT_PAGE_SIZE));
  const safeHeatPage = Math.min(heatPage, heatTotalPages - 1);
  const pagedHeatmapRows = heatmapRows.slice(
    safeHeatPage * HEAT_PAGE_SIZE,
    (safeHeatPage + 1) * HEAT_PAGE_SIZE
  );

  const HISTORY_PAGE_SIZE = 8;
  const historyTotalPages = Math.max(1, Math.ceil(logs.length / HISTORY_PAGE_SIZE));
  const safeHistoryPage = Math.min(historyPage, historyTotalPages - 1);
  const pagedLogs = logs.slice(
    safeHistoryPage * HISTORY_PAGE_SIZE,
    (safeHistoryPage + 1) * HISTORY_PAGE_SIZE
  );

  return (
    <section className="space-y-5">
      <div className="border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-3 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-[#5A5F58] dark:text-[#9C9F97]">
            Performance Ledger
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6] mt-0.5">
            Study Progress &amp; Analytics
          </h2>
        </div>

        <div className="inline-flex flex-wrap bg-[#EDEBE4] dark:bg-[#141615] p-1 rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] gap-1 shrink-0">
          {(
            [
              { id: 'arena', label: 'Daily Arena & Grades' },
              { id: 'mastery', label: 'Heatmap & Mistakes' },
              { id: 'activity', label: 'Study Time & History' },
              { id: 'review', label: 'Journal & Backup' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                subTab === item.id
                  ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                  : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Single-elevation unified KPI strip */}
      <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E4E2DA] dark:divide-[#2B2F2C] shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none">
        <div className="p-4">
          <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">Attempted Papers</p>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#1E211E] dark:text-[#ECEBE6] mt-1">
            {logs.length}
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">Average Score &amp; Grade</p>
          <div className="flex items-baseline gap-2.5 mt-1">
            <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[var(--accent-ink)]">
              {avgPct}%
            </p>
            <span
              className={`text-xs font-mono font-bold ${
                gradeInfo ? gradeInfo.colorClass : 'text-[#7A7E75] dark:text-[#7E8279]'
              }`}
            >
              {gradeInfo ? `Grade ${gradeInfo.grade}` : 'No data'}
            </span>
          </div>
        </div>

        <div className="p-4">
          <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">Weekly Paper Goal</p>
          <div className="flex items-center justify-between mt-1">
            <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#1E211E] dark:text-[#ECEBE6]">
              {logs.length} / {goalTarget}
            </p>
            <button
              type="button"
              onClick={() => setGoalModalOpen(true)}
              aria-label="Edit weekly paper goal"
              className="p-1 text-[#7A7E75] dark:text-[#7E8279] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="p-4">
          <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">Study Streak</p>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#B4690E] dark:text-[#E3A04F] mt-1">
            {streak} {streak === 1 ? 'Day' : 'Days'}
          </p>
        </div>
      </div>

      {/* Sub-tab 1: Verified Daily MCQ Sprints & Subject Grades */}
      {subTab === 'arena' && (
        <div className="space-y-5">
          <ArenaPanel onNotify={onNotify} />
          {subjectSummaries.length > 0 && (
            <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-5 space-y-3 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                  Estimated Cambridge Grades by Subject
                </h3>
                <span className="text-xs font-mono text-[#5A5F58] dark:text-[#9C9F97]">
                  Component Threshold Weighted
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {subjectSummaries.map((item) => (
                  <div
                    key={item.subject}
                    className="bg-[#FAF9F5] dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[10px] px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#1E211E] dark:text-[#ECEBE6] truncate">
                        {item.label}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-[#5A5F58] dark:text-[#9C9F97] mt-0.5">
                        {item.count} paper{item.count === 1 ? '' : 's'} · Avg {item.avgPct}%
                      </p>
                    </div>
                    <span className={`text-lg font-bold font-mono tabular-nums shrink-0 ${item.colorClass}`}>
                      {item.grade}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 2: Topic Mastery Heatmap & Mistake Pattern Breakdown */}
      {subTab === 'mastery' && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-5 space-y-4 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-3">
            <div>
              <h3 className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6] flex items-center gap-2">
                <Grid2x2 className="w-4 h-4 text-[var(--accent-ink)]" />
                <span>Topic Mastery Heatmap</span>
              </h3>
              <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] mt-0.5">
                Live question bank coverage across syllabus topics · solved vs. flagged for review.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={heatSubject}
                onChange={(e) => {
                  setHeatSubject(e.target.value);
                  setHeatPage(0);
                }}
                aria-label="Heatmap subject"
                className="bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs rounded-lg px-2.5 py-1.5 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
              >
                {SUBJECT_CATALOG.map((sub) => (
                  <option key={sub.code} value={sub.code}>
                    {sub.label}
                  </option>
                ))}
              </select>
              {onDrillWeakTopics && weakestHeatmapTopics.length > 0 && (
                <button
                  type="button"
                  onClick={() => onDrillWeakTopics(heatSubject, weakestHeatmapTopics)}
                  className="px-3 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Drill Weakest Topics</span>
                </button>
              )}
            </div>
          </div>

          {heatmapRows.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#5A5F58] dark:text-[#9C9F97]">
              Loading {heatSubject} topic coverage...
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {pagedHeatmapRows.map((row) => {
                let heatSurface =
                  'bg-[#FAF9F5] dark:bg-[#141615] border-[#E4E2DA] dark:border-[#2B2F2C]';
                if (row.pct >= 75) {
                  heatSurface =
                    'bg-[#E7F1EC] dark:bg-[#13261E] border-[#B9D9C8] dark:border-[#234A38]';
                } else if (row.pct >= 30) {
                  heatSurface =
                    'bg-[#FDF8EE] dark:bg-[#281F12] border-[#E5CFA8] dark:border-[#533D1B]';
                } else if (row.flaggedCount > 0) {
                  heatSurface =
                    'bg-[#FDF2F2] dark:bg-[#2A1515] border-[#E8C5C5] dark:border-[#522727]';
                }
                return (
                  <button
                    key={row.topic}
                    type="button"
                    onClick={() => onDrillWeakTopics?.(heatSubject, [row.topic])}
                    title={`Drill ${row.topic} in Generator`}
                    className={`p-3 rounded-[10px] border text-left space-y-1.5 hover:border-[var(--accent-solid)] transition-colors cursor-pointer ${heatSurface}`}
                  >
                    <p className="text-xs font-medium text-[#1E211E] dark:text-[#ECEBE6] line-clamp-2 leading-snug">
                      {row.topic}
                    </p>
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#5A5F58] dark:text-[#9C9F97]">
                      <span>
                        {row.solved}/{row.total} ({row.pct}%)
                      </span>
                      {row.flaggedCount > 0 && (
                        <span className="text-[#B4690E] dark:text-[#E3A04F]">
                          {row.flaggedCount} review
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
              </div>
              {heatTotalPages > 1 && (
                <div className="flex items-center justify-between pt-2 border-t border-[#E4E2DA] dark:border-[#2B2F2C] text-xs font-mono">
                  <span className="text-[#5A5F58] dark:text-[#9C9F97]">
                    Page {safeHeatPage + 1} of {heatTotalPages} · {heatmapRows.length} topics
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeHeatPage <= 0}
                      onClick={() => setHeatPage((p) => Math.max(0, p - 1))}
                      className="px-2.5 py-1 bg-[#FFFFFF] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] rounded-md inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer disabled:cursor-default"
                    >
                      <ArrowLeft className="w-3 h-3" />
                      <span>Prev</span>
                    </button>
                    <button
                      type="button"
                      disabled={safeHeatPage >= heatTotalPages - 1}
                      onClick={() => setHeatPage((p) => Math.min(heatTotalPages - 1, p + 1))}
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

        <div className="lg:col-span-4 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-5 space-y-4 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none">
          <div className="border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-3">
            <h3 className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6] flex items-center gap-2">
              <Flame className="w-4 h-4 text-[#B83232] dark:text-[#F28B82]" />
              <span>Mistake Pattern Breakdown</span>
            </h3>
            <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] mt-0.5 tabular-nums">
              {mistakeBreakdown.totalTagged} tagged question{mistakeBreakdown.totalTagged === 1 ? '' : 's'} across drills
            </p>
          </div>

          {mistakeBreakdown.totalTagged === 0 ? (
            <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] leading-relaxed">
              Reveal a mark scheme or miss an MCQ in the Generator to tag errors as Concept Gap, Missing MS Keyword, Calculation Slip, or Misread Question.
            </p>
          ) : (
            <div className="space-y-3">
              {mistakeBreakdown.items.map((item) => (
                <div key={item.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#1E211E] dark:text-[#ECEBE6] font-medium">
                      {item.label}
                    </span>
                    <span className="font-mono tabular-nums text-[#5A5F58] dark:text-[#9C9F97]">
                      {item.count} ({item.pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-sm bg-[#EDEBE4] dark:bg-[#141615] overflow-hidden">
                    <div
                      className="h-full bg-[#B83232] dark:bg-[#F28B82] transition-[width] duration-300"
                      style={{ width: `${item.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      )}

      {/* Sub-tab 3: 7-Day Daily Study Duration Chart + Progress History */}
      {subTab === 'activity' && (
      <div className="space-y-5">
      <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-5 sm:p-6 space-y-5 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[var(--accent-ink)]" />
              <h3 className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                Daily Study Duration (Last 7 Days)
              </h3>
            </div>
            <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] font-mono tabular-nums">
              7-Day Total:{' '}
              <strong className="text-[var(--accent-ink)]">
                {formatMinutesLabel(total7dMinutes)}
              </strong>{' '}
              · Daily Avg:{' '}
              <strong className="text-[#1E211E] dark:text-[#ECEBE6]">
                {formatMinutesLabel(avg7dMinutes)}
              </strong>{' '}
              · Recorded automatically by the header timer or logged manually.
            </p>
          </div>

          <form
            onSubmit={handleLogDurationSubmit}
            className="flex flex-wrap items-center gap-2 shrink-0"
          >
            <select
              value={logDateKey}
              onChange={(e) => setLogDateKey(e.target.value)}
              aria-label="Study session date"
              className="bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs rounded-lg px-2.5 py-1.5 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
            >
              {last7Days.map((day) => (
                <option key={day.dateKey} value={day.dateKey}>
                  {day.fullLabel}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              max={720}
              value={logMinutes}
              onChange={(e) => setLogMinutes(e.target.value)}
              aria-label="Study duration in minutes"
              className="w-20 bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs font-mono rounded-lg px-2.5 py-1.5 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
            />
            <button
              type="submit"
              className="px-3 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Mins</span>
            </button>
          </form>
        </div>

        <div className="w-full h-64 min-w-0">
          <ResponsiveContainer
            width="100%"
            height="100%"
            minWidth={0}
            minHeight={240}
            initialDimension={{ width: 640, height: 256 }}
          >
            <LineChart data={last7Days} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="currentColor"
                className="text-[#E4E2DA] dark:text-[#2B2F2C]"
              />
              <XAxis
                dataKey="shortDay"
                tickLine={false}
                axisLine={false}
                tick={{ fill: '#7A7E75', fontSize: 11, fontFamily: 'var(--font-mono)' }}
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                unit="m"
                tick={{ fill: '#7A7E75', fontSize: 11, fontFamily: 'var(--font-mono)' }}
              />
              <Tooltip
                cursor={{ stroke: 'var(--accent-solid)', strokeOpacity: 0.35 }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const item = payload[0].payload as {
                    fullLabel: string;
                    minutes: number;
                  };
                  return (
                    <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-lg px-3 py-2 shadow-lg text-xs">
                      <p className="text-[#5A5F58] dark:text-[#9C9F97]">{item.fullLabel}</p>
                      <p className="font-mono font-bold text-[var(--accent-ink)] mt-0.5">
                        {formatMinutesLabel(item.minutes)} ({item.minutes} min)
                      </p>
                    </div>
                  );
                }}
              />
              <Line
                type="monotone"
                dataKey="minutes"
                stroke="var(--accent-solid)"
                strokeWidth={2.5}
                dot={{
                  r: 4,
                  fill: 'var(--accent-solid)',
                  strokeWidth: 2,
                  stroke: '#FFFFFF',
                }}
                activeDot={{
                  r: 6,
                  fill: 'var(--accent-ink)',
                }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Progress History Ledger (Paginated) */}
      <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] overflow-hidden shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none">
        <div className="px-5 py-3 bg-[#FAF9F5] dark:bg-[#171A18] border-b border-[#E4E2DA] dark:border-[#2B2F2C] flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
            Progress History ({logs.length})
          </span>
          {historyTotalPages > 1 && (
            <div className="flex items-center gap-1.5 text-xs font-mono">
              <span className="text-[#5A5F58] dark:text-[#9C9F97]">
                {safeHistoryPage + 1}/{historyTotalPages}
              </span>
              <button
                type="button"
                disabled={safeHistoryPage <= 0}
                onClick={() => setHistoryPage((p) => Math.max(0, p - 1))}
                className="p-1 bg-[#FFFFFF] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] rounded disabled:opacity-40 cursor-pointer"
                aria-label="Previous history page"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={safeHistoryPage >= historyTotalPages - 1}
                onClick={() => setHistoryPage((p) => Math.min(historyTotalPages - 1, p + 1))}
                className="p-1 bg-[#FFFFFF] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] rounded disabled:opacity-40 cursor-pointer"
                aria-label="Next history page"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
        {logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#5A5F58] dark:text-[#9C9F97]">
            No practice papers completed yet. Log a score from the Practice tab to track your progress.
          </div>
        ) : (
          <div className="divide-y divide-[#E4E2DA] dark:divide-[#2B2F2C]">
            {pagedLogs.map((l) => {
              const pct = l.total > 0 ? Math.round((l.marks / l.total) * 100) : 0;
              const g = evaluateCambridgeGrade({
                marks: l.marks,
                total: l.total,
                subject: l.subject,
                paper: l.paper,
                paperName: l.name,
                customCutoffA: l.cutoffA,
              });
              return (
                <div key={l.id} className="px-5 py-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[#1E211E] dark:text-[#ECEBE6] truncate">
                        {l.name}
                      </p>
                      <p className="text-[#5A5F58] dark:text-[#9C9F97]">
                        Completed on {l.date}
                        {g.cutoffA !== undefined && (
                          <span className="font-mono"> · Grade A cutoff &ge; {g.cutoffA}</span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                      <span className="text-[#1E211E] dark:text-[#ECEBE6] font-semibold">
                        {l.marks} / {l.total} ({pct}%)
                      </span>
                      <span className={`font-bold ${g.colorClass}`}>Grade {g.grade}</span>
                      <button
                        type="button"
                        onClick={() => onDeleteLog(l.id)}
                        aria-label={`Delete log for ${l.name}`}
                        className="text-[#7A7E75] dark:text-[#7E8279] hover:text-[#B83232] dark:hover:text-[#F28B82] p-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {l.notes && (
                    <p className="text-[#5A5F58] dark:text-[#9C9F97] pt-1">{l.notes}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      </div>
      )}

      {/* Sub-tab 4: Peer Comparison, Flagged Papers, Weak Topics, Journal & Backup */}
      {subTab === 'review' && (
      <div className="space-y-5">
      <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] p-5 rounded-[12px] space-y-4 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
              Peer Comparison &amp; JSON Backup
            </h3>
            <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">
              Share score snippets with classmates or restore from a saved JSON archive.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopySnippet}
              className="px-3 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Snippet</span>
            </button>
            <button
              type="button"
              onClick={() => setSnippetModalOpen(true)}
              className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileInput className="w-3.5 h-3.5" />
              <span>Import Peer</span>
            </button>
            <button
              type="button"
              onClick={handleExportBackup}
              className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Backup JSON</span>
            </button>
            <label className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Restore JSON</span>
              <input
                type="file"
                accept=".json"
                onChange={handleRestoreFile}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {Object.keys(peerData).length > 0 && (
          <div className="divide-y divide-[#E4E2DA] dark:divide-[#2B2F2C] pt-2 border-t border-[#E4E2DA] dark:border-[#2B2F2C]">
            {Object.entries(peerData).map(([peerUser, pLogs]) => {
              const pAvg =
                pLogs.length > 0
                  ? Math.round(
                      (pLogs.reduce((a, l) => a + (l.total > 0 ? l.marks / l.total : 0), 0) /
                        pLogs.length) *
                        100
                    )
                  : 0;
              const pGrade = getLetterGrade(pAvg);
              return (
                <div
                  key={peerUser}
                  className="py-2.5 flex justify-between items-center text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#1E211E] dark:text-[#ECEBE6] capitalize">
                      {peerUser}
                    </span>
                    <span className="text-[#5A5F58] dark:text-[#9C9F97] font-mono ml-2">
                      · {pLogs.length} papers
                    </span>
                  </div>
                  <span className={`font-mono tabular-nums font-bold ${pGrade.colorClass}`}>
                    {pAvg}% · Grade {pGrade.grade}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-5 space-y-3 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none">
          <h4 className="text-xs font-semibold text-[#B4690E] dark:text-[#E3A04F] flex items-center gap-1.5 border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-2.5">
            <Star className="w-3.5 h-3.5" />
            <span>Flagged for Review</span>
          </h4>
          {flagged.length === 0 ? (
            <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">
              No papers flagged for review yet.
            </p>
          ) : (
            <div className="divide-y divide-[#E4E2DA] dark:divide-[#2B2F2C] text-xs">
              {flagged.map((f) => (
                <div
                  key={f.code}
                  className="py-2.5 flex justify-between items-center gap-2"
                >
                  <span className="text-[#1E211E] dark:text-[#ECEBE6] truncate">{f.name}</span>
                  <button
                    type="button"
                    onClick={() => onToggleFlag(f.code, f.name)}
                    aria-label={`Remove ${f.name} from review list`}
                    className="text-[#B83232] dark:text-[#F28B82] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-5 space-y-3 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none">
          <h4 className="text-xs font-semibold text-[#B83232] dark:text-[#F28B82] flex items-center gap-1.5 border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-2.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Focus Priority (Weak Topics)</span>
          </h4>
          {weakTopics.length === 0 ? (
            <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">
              No weak topics rated yet. Rate topics in the Topics tab.
            </p>
          ) : (
            <div className="divide-y divide-[#E4E2DA] dark:divide-[#2B2F2C]">
              {weakTopics.map((wt) => (
                <div
                  key={wt}
                  className="py-2 font-mono text-xs text-[#B83232] dark:text-[#F28B82]"
                >
                  {wt}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mistakes Journal */}
      <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-5 space-y-3 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none">
        <h4 className="text-xs font-semibold text-[var(--accent-ink)] flex items-center gap-1.5 border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-2.5">
          <BookMarked className="w-3.5 h-3.5" />
          <span>Mistakes &amp; Revision Journal</span>
        </h4>
        {logsWithNotes.length === 0 ? (
          <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">
            No revision notes added yet. Add notes when logging your scores.
          </p>
        ) : (
          <div className="divide-y divide-[#E4E2DA] dark:divide-[#2B2F2C] text-xs">
            {logsWithNotes.map((l) => (
              <div key={l.id} className="py-3 space-y-1">
                <div className="flex justify-between font-semibold text-[#1E211E] dark:text-[#ECEBE6] gap-3">
                  <span>{l.name}</span>
                  <span className="text-[#5A5F58] dark:text-[#9C9F97] font-mono tabular-nums shrink-0">{l.date}</span>
                </div>
                <p className="text-[#5A5F58] dark:text-[#9C9F97] leading-relaxed">{l.notes}</p>
              </div>
            ))}
          </div>
        )}
      </div>
      </div>
      )}

      <PromptModal
        open={goalModalOpen}
        title="Weekly Paper Goal"
        label="Set your weekly paper completion target:"
        placeholder="e.g. 5"
        defaultValue={String(goalTarget)}
        inputType="number"
        onClose={() => setGoalModalOpen(false)}
        onConfirm={(val) => {
          setGoalModalOpen(false);
          const parsed = parseInt(val, 10);
          if (!Number.isNaN(parsed) && parsed > 0) {
            onUpdateGoal(String(parsed));
          }
        }}
      />

      <PromptModal
        open={snippetModalOpen}
        title="Import Friend's Score Snippet"
        label="Paste your friend's exported snippet code:"
        placeholder="Paste base64 snippet..."
        onClose={() => setSnippetModalOpen(false)}
        onConfirm={handleImportSnippet}
      />
    </section>
  );
};
