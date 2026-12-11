import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Flag,
  LogOut,
  Plus,
  Send,
  ShieldCheck,
  Timer,
  Trophy,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { SUBJECT_NAMES } from '../data/gradeThresholds';
import { apiFetch } from '../utils/api';
import { AuthenticatedImage } from './Modals';

interface AvailableSubject {
  code: string;
  count: number;
}

interface CircleSummary {
  id: string;
  name: string;
  code: string;
  memberCount: number;
  isOwner: boolean;
}

interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  sprintsCompleted: number;
  totalCorrect: number;
  totalQuestions: number;
  accuracy: number;
  avgSeconds: number;
  lastSprintDate: string;
  isSelf: boolean;
}

interface OverviewPayload {
  dateKey: string;
  availableSubjects: AvailableSubject[];
  todayStatus: Record<string, { done: boolean; correct: number; total: number }>;
  circles: CircleSummary[];
  activeCircleId: string;
  leaderboard: LeaderboardEntry[];
  selfRank: number | null;
}

interface SprintQuestion {
  id: string;
  subject_code: string;
  paper_code?: string;
  topic?: string;
  q_image_path?: string;
  ms_image_path?: string;
  correctAnswer?: string;
  userAnswer?: string;
  isCorrect?: boolean;
}

interface SprintPayload {
  dateKey: string;
  subjectCode: string;
  availableSubjects: AvailableSubject[];
  completedToday: boolean;
  submission: {
    id: string;
    correct: number;
    total: number;
    elapsedSec: number;
    submittedAt: string;
  } | null;
  questions: SprintQuestion[];
}

interface ArenaPanelProps {
  onNotify: (msg: string, soundKind?: 'success' | 'timer') => void;
}

function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}

export const ArenaPanel: React.FC<ArenaPanelProps> = ({ onNotify }) => {
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [circleId, setCircleId] = useState<string>('global');

  // Create / Join Circle forms
  const [circleMode, setCircleMode] = useState<'none' | 'create' | 'join'>('none');
  const [circleNameInput, setCircleNameInput] = useState('');
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [circleBusy, setCircleBusy] = useState(false);

  // Active Daily Sprint Modal
  const [sprintOpen, setSprintOpen] = useState(false);
  const [sprintLoading, setSprintLoading] = useState(false);
  const [sprintData, setSprintData] = useState<SprintPayload | null>(null);
  const [sprintIdx, setSprintIdx] = useState(0);
  const [sprintChoices, setSprintChoices] = useState<Record<string, string>>({});
  const [sprintElapsedSec, setSprintElapsedSec] = useState(0);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submittingSprint, setSubmittingSprint] = useState(false);

  const loadOverview = useCallback(async (subj: string, cid: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        action: 'overview',
        subject: subj,
        circleId: cid,
      });
      const res = await apiFetch(`/api/arena?${params.toString()}`);
      if (!res.ok) return;
      const data = (await res.json()) as OverviewPayload;
      setOverview(data);
      if (data.activeCircleId && data.activeCircleId !== cid) {
        setCircleId(data.activeCircleId);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview(subjectFilter, circleId);
  }, [circleId, loadOverview, subjectFilter]);

  useEffect(() => {
    if (!sprintOpen || !sprintData || sprintData.completedToday) return;
    const id = window.setInterval(() => {
      setSprintElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [sprintData, sprintOpen]);

  const openSprint = async (subjectCode: string) => {
    setSprintOpen(true);
    setSprintLoading(true);
    setSprintData(null);
    setSprintIdx(0);
    setSprintChoices({});
    setSprintElapsedSec(0);
    setConfirmSubmitOpen(false);
    try {
      const res = await apiFetch(
        `/api/arena?action=sprint&subject=${encodeURIComponent(subjectCode)}`
      );
      if (!res.ok) {
        onNotify('Could not load today’s daily sprint.');
        setSprintOpen(false);
        return;
      }
      const payload = (await res.json()) as SprintPayload;
      setSprintData(payload);
    } catch {
      onNotify('Network error loading daily sprint.');
      setSprintOpen(false);
    } finally {
      setSprintLoading(false);
    }
  };

  const handleSubmitSprint = async () => {
    if (!sprintData || sprintData.completedToday || submittingSprint) return;
    setConfirmSubmitOpen(false);
    setSubmittingSprint(true);
    try {
      const res = await apiFetch('/api/arena', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_sprint',
          subjectCode: sprintData.subjectCode,
          answers: sprintChoices,
          elapsedSec: Math.max(1, sprintElapsedSec),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        submission?: SprintPayload['submission'];
        breakdown?: Array<{
          id: string;
          userAnswer: string | null;
          correctAnswer: string;
          isCorrect: boolean;
          ms_image_path?: string;
        }>;
        error?: string;
      };

      if (!res.ok || !data.submission || !data.breakdown) {
        onNotify(data.error || 'Could not submit sprint.');
        return;
      }

      const byId = new Map(data.breakdown.map((b) => [b.id, b]));
      setSprintData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          completedToday: true,
          submission: data.submission || null,
          questions: prev.questions.map((q) => {
            const b = byId.get(q.id);
            return {
              ...q,
              correctAnswer: b?.correctAnswer,
              userAnswer: b?.userAnswer || undefined,
              isCorrect: b?.isCorrect,
              ms_image_path: b?.ms_image_path,
            };
          }),
        };
      });
      setSprintIdx(0);
      onNotify(
        `Ranked Sprint graded: ${data.submission.correct}/${data.submission.total} verified!`,
        'success'
      );
      void loadOverview(subjectFilter, circleId);
    } catch {
      onNotify('Failed to submit sprint.');
    } finally {
      setSubmittingSprint(false);
    }
  };

  const handleCreateCircle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!circleNameInput.trim() || circleBusy) return;
    setCircleBusy(true);
    try {
      const res = await apiFetch('/api/arena', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create_circle', name: circleNameInput.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        circle?: CircleSummary;
        error?: string;
      };
      if (!res.ok || !data.circle) {
        onNotify(data.error || 'Could not create study circle.');
        return;
      }
      setCircleNameInput('');
      setCircleMode('none');
      setCircleId(data.circle.id);
      onNotify(`Created "${data.circle.name}" · Invite code: ${data.circle.code}`, 'success');
      void loadOverview(subjectFilter, data.circle.id);
    } finally {
      setCircleBusy(false);
    }
  };

  const handleJoinCircle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCodeInput.trim() || circleBusy) return;
    setCircleBusy(true);
    try {
      const res = await apiFetch('/api/arena', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'join_circle', code: inviteCodeInput.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        circle?: CircleSummary;
        error?: string;
      };
      if (!res.ok || !data.circle) {
        onNotify(data.error || 'Could not join study circle.');
        return;
      }
      setInviteCodeInput('');
      setCircleMode('none');
      setCircleId(data.circle.id);
      onNotify(`Joined "${data.circle.name}"!`, 'success');
      void loadOverview(subjectFilter, data.circle.id);
    } finally {
      setCircleBusy(false);
    }
  };

  const handleLeaveCircle = async (targetId: string) => {
    const res = await apiFetch('/api/arena', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'leave_circle', circleId: targetId }),
    });
    if (res.ok) {
      setCircleId('global');
      onNotify('Left study circle.');
      void loadOverview(subjectFilter, 'global');
    }
  };

  const activeCircle = overview?.circles.find((c) => c.id === circleId) || null;
  const availableSubjects = overview?.availableSubjects || [];
  const activeQuestion = sprintData?.questions[sprintIdx] || null;
  const answeredCount = sprintData
    ? sprintData.questions.filter((q) => Boolean(sprintChoices[q.id])).length
    : 0;

  return (
    <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[10px] shadow-[0_2px_8px_rgba(24,24,21,0.04)] p-5 sm:p-6 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--accent-ink)]" />
            <h3 className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
              Verified Daily MCQ Sprint &amp; Study Circles
            </h3>
          </div>
          <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">
            Anti-cheat leaderboard ranked strictly on server-graded 10-question Paper 1 daily sprints (one ranked run per subject each day).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCircleMode((m) => (m === 'create' ? 'none' : 'create'))}
            className="px-3 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Circle</span>
          </button>
          <button
            type="button"
            onClick={() => setCircleMode((m) => (m === 'join' ? 'none' : 'join'))}
            className="px-3 py-1.5 bg-[#FAF9F5] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
            <span>Join with Code</span>
          </button>
        </div>
      </div>

      {circleMode === 'create' && (
        <form
          onSubmit={handleCreateCircle}
          className="bg-[#FAF9F5] dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-lg p-3.5 flex flex-wrap items-center gap-2.5"
        >
          <input
            type="text"
            value={circleNameInput}
            onChange={(e) => setCircleNameInput(e.target.value)}
            placeholder="Circle name (e.g. A2 Chemistry Squad)"
            maxLength={40}
            className="flex-1 min-w-[200px] bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] rounded-lg px-3 py-1.5 text-xs text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
          />
          <button
            type="submit"
            disabled={circleBusy}
            className="px-3.5 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {circleBusy ? 'Creating...' : 'Create & Get Code'}
          </button>
          <button
            type="button"
            onClick={() => setCircleMode('none')}
            className="px-2.5 py-1.5 text-xs text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      {circleMode === 'join' && (
        <form
          onSubmit={handleJoinCircle}
          className="bg-[#FAF9F5] dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-lg p-3.5 flex flex-wrap items-center gap-2.5"
        >
          <input
            type="text"
            value={inviteCodeInput}
            onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
            placeholder="Enter 6-character invite code (e.g. CHEM27)"
            maxLength={12}
            className="flex-1 min-w-[200px] bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] rounded-lg px-3 py-1.5 text-xs font-mono uppercase text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
          />
          <button
            type="submit"
            disabled={circleBusy}
            className="px-3.5 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {circleBusy ? 'Joining...' : 'Join Circle'}
          </button>
          <button
            type="button"
            onClick={() => setCircleMode('none')}
            className="px-2.5 py-1.5 text-xs text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Daily Sprint Launch Cards */}
      {availableSubjects.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {availableSubjects.map((subj) => {
            const st = overview?.todayStatus?.[subj.code];
            const done = Boolean(st?.done);
            return (
              <div
                key={subj.code}
                className="bg-[#FAF9F5] dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-lg p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1E211E] dark:text-[#ECEBE6] truncate">
                    {SUBJECT_NAMES[subj.code] || `Subject ${subj.code}`}
                  </p>
                  <p className="text-[11px] font-mono text-[#5A5F58] dark:text-[#9C9F97] mt-0.5 tabular-nums">
                    {subj.code} Paper 1 · {subj.count} MCQs in pool
                  </p>
                  {done && st && (
                    <p className="text-xs font-mono font-semibold text-[#157A4B] dark:text-[#57C49B] mt-1 tabular-nums">
                      Today: {st.correct}/{st.total} verified
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void openSprint(subj.code)}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                    done
                      ? 'bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] hover:border-[var(--accent-solid)]'
                      : 'bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-95'
                  }`}
                >
                  {done ? 'Review Sprint' : 'Start 10-Q Sprint'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Scope & Subject Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCircleId('global')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer border ${
              circleId === 'global'
                ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)] border-transparent'
                : 'bg-[#FAF9F5] dark:bg-[#141615] border-[#E4E2DA] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97]'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>Global Top 25</span>
          </button>

          {(overview?.circles || []).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCircleId(c.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer border ${
                circleId === c.id
                  ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)] border-transparent'
                  : 'bg-[#FAF9F5] dark:bg-[#141615] border-[#E4E2DA] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{c.name}</span>
              <span className="font-mono text-[10px] opacity-80">({c.memberCount})</span>
            </button>
          ))}
        </div>

        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          aria-label="Filter leaderboard by subject"
          className="bg-[#EDEBE4]/70 dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs rounded-lg px-2.5 py-1.5 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
        >
          <option value="all">All Subjects Combined</option>
          {availableSubjects.map((s) => (
            <option key={s.code} value={s.code}>
              {s.code} · {SUBJECT_NAMES[s.code] || s.code}
            </option>
          ))}
        </select>
      </div>

      {activeCircle && (
        <div className="bg-[#FAF9F5] dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-[#5A5F58] dark:text-[#9C9F97]">
            <span className="font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
              {activeCircle.name}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Invite Code:{' '}
              <strong className="font-mono text-[var(--accent-ink)] tracking-wider">
                {activeCircle.code}
              </strong>
            </span>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(activeCircle.code);
                  onNotify(`Copied invite code ${activeCircle.code}.`);
                } catch {
                  onNotify(`Invite code: ${activeCircle.code}`);
                }
              }}
              className="px-2 py-0.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              <span>Copy</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => void handleLeaveCircle(activeCircle.id)}
            className="text-[#B83232] dark:text-[#F28B82] hover:underline inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
          >
            <LogOut className="w-3 h-3" />
            <span>Leave Circle</span>
          </button>
        </div>
      )}

      {/* Leaderboard Table */}
      <div className="border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-lg overflow-hidden">
        {loading && !overview ? (
          <div className="p-6 text-center text-xs text-[#5A5F58] dark:text-[#9C9F97]">Loading verified rankings...</div>
        ) : !overview || overview.leaderboard.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#5A5F58] dark:text-[#9C9F97]">
            No ranked Paper 1 sprints submitted yet for this filter. Complete a 10-Q Daily Sprint above to claim #1!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAF9F5] dark:bg-[#141615] border-b border-[#E4E2DA] dark:border-[#2B2F2C] text-[11px] font-mono uppercase text-[#5A5F58] dark:text-[#9C9F97]">
                  <th className="py-2.5 px-3.5">Rank</th>
                  <th className="py-2.5 px-3.5">Student</th>
                  <th className="py-2.5 px-3.5 text-right">Sprints</th>
                  <th className="py-2.5 px-3.5 text-right">Verified Score</th>
                  <th className="py-2.5 px-3.5 text-right">Accuracy</th>
                  <th className="py-2.5 px-3.5 text-right">Avg Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E2DA] dark:divide-[#2B2F2C]">
                {overview.leaderboard.map((row) => (
                  <tr
                    key={row.userId}
                    className={
                      row.isSelf
                        ? 'bg-[var(--accent-wash)] font-medium text-[#1E211E] dark:text-[#ECEBE6]'
                        : 'text-[#5A5F58] dark:text-[#9C9F97]'
                    }
                  >
                    <td className="py-2.5 px-3.5 font-mono tabular-nums font-bold">
                      #{row.rank}
                    </td>
                    <td className="py-2.5 px-3.5">
                      <span>{row.name}</span>
                      {row.isSelf && (
                        <span className="ml-1.5 text-[11px] font-mono text-[var(--accent-ink)]">
                          (You)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums">
                      {row.sprintsCompleted}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-semibold">
                      {row.totalCorrect}/{row.totalQuestions}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-[var(--accent-ink)] font-semibold">
                      {row.accuracy}%
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-[#5A5F58] dark:text-[#9C9F97]">
                      {formatDuration(row.avgSeconds)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Interactive Daily Sprint Modal */}
      {sprintOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#141615]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Daily Ranked Paper 1 MCQ Sprint"
        >
          <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-[#E4E2DA] dark:border-[#2B2F2C] flex items-center justify-between gap-4 shrink-0 bg-[#FAF9F5] dark:bg-[#171A18]">
              <div className="min-w-0">
                <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent-ink)]">
                  Daily Verified Sprint · {sprintData?.dateKey || ''}
                </p>
                <h3 className="text-sm sm:text-base font-semibold text-[#1E211E] dark:text-[#ECEBE6] truncate">
                  {sprintData
                    ? `${sprintData.subjectCode} ${SUBJECT_NAMES[sprintData.subjectCode] || ''} Paper 1`
                    : 'Loading Sprint...'}
                </h3>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {sprintData && !sprintData.completedToday && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-[#5A5F58] dark:text-[#9C9F97]">
                    <Timer className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                    <span>{formatDuration(sprintElapsedSec)}</span>
                  </span>
                )}
                {sprintData?.completedToday && sprintData.submission && (
                  <span className="text-xs font-mono font-bold text-[#157A4B] dark:text-[#57C49B] tabular-nums">
                    Score: {sprintData.submission.correct}/{sprintData.submission.total} ·{' '}
                    {formatDuration(sprintData.submission.elapsedSec)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setConfirmSubmitOpen(false);
                    setSprintOpen(false);
                  }}
                  aria-label="Close sprint"
                  className="p-1.5 rounded-lg text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {sprintLoading || !sprintData ? (
              <div className="p-10 text-center text-xs text-[#5A5F58] dark:text-[#9C9F97]">
                Preparing today&rsquo;s 10 verified Paper 1 questions...
              </div>
            ) : sprintData.questions.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#5A5F58] dark:text-[#9C9F97]">
                No verified MCQ questions found for this subject.
              </div>
            ) : (
              <>
                {/* Question index stepper */}
                <div className="px-5 py-2.5 border-b border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#FAF9F5] dark:bg-[#141615] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
                  {sprintData.questions.map((q, idx) => {
                    const active = idx === sprintIdx;
                    const chosen = sprintData.completedToday ? q.userAnswer : sprintChoices[q.id];
                    let tone =
                      'bg-[#FFFFFF] dark:bg-[#1B1E1C] border-[#D8D5CB] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97]';
                    if (sprintData.completedToday) {
                      tone = q.isCorrect
                        ? 'bg-[#157A4B] border-[#157A4B] text-white'
                        : 'bg-[#B83232] border-[#B83232] text-white';
                    } else if (chosen) {
                      tone =
                        'bg-[var(--accent-wash)] border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] font-semibold';
                    }
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setSprintIdx(idx)}
                        className={`w-8 h-8 rounded-lg border text-xs font-mono tabular-nums shrink-0 cursor-pointer ${tone} ${
                          active ? 'ring-2 ring-[var(--accent-solid)] ring-offset-1 dark:ring-offset-[#141615]' : ''
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                  <span className="ml-auto text-[11px] font-mono text-[#5A5F58] dark:text-[#9C9F97] whitespace-nowrap pl-3">
                    {sprintData.completedToday
                      ? `${sprintData.submission?.correct || 0}/${sprintData.questions.length} correct`
                      : `${answeredCount}/${sprintData.questions.length} answered`}
                  </span>
                </div>

                {/* Question Body */}
                <div className="flex-1 overflow-y-auto p-5 space-y-5">
                  {activeQuestion && (
                    <>
                      <div className="flex items-center justify-between text-xs text-[#5A5F58] dark:text-[#9C9F97]">
                        <span className="font-mono font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                          Question {sprintIdx + 1} of {sprintData.questions.length}
                          {activeQuestion.paper_code ? ` · ${activeQuestion.paper_code}` : ''}
                        </span>
                        {activeQuestion.topic && (
                          <span className="truncate max-w-xs">{activeQuestion.topic}</span>
                        )}
                      </div>

                      <div className="bg-[#EAE8E1]/65 dark:bg-[#101211] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-lg p-3 flex justify-center">
                        <AuthenticatedImage
                          filePath={activeQuestion.q_image_path || ''}
                          alt={`Sprint Question ${sprintIdx + 1}`}
                          zoomable
                          priority
                        />
                      </div>

                      <div className="grid grid-cols-4 gap-3">
                        {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                          const selected = sprintData.completedToday
                            ? activeQuestion.userAnswer === opt
                            : sprintChoices[activeQuestion.id] === opt;
                          const isCorrectAnswer =
                            sprintData.completedToday && activeQuestion.correctAnswer === opt;

                          let btnClass =
                            'bg-[#FAF9F5] dark:bg-[#141615] border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] hover:border-[var(--accent-solid)]';
                          if (sprintData.completedToday) {
                            if (isCorrectAnswer) {
                              btnClass =
                                'bg-[#157A4B] border-[#157A4B] text-white font-bold';
                            } else if (selected && !isCorrectAnswer) {
                              btnClass = 'bg-[#B83232] border-[#B83232] text-white font-bold';
                            }
                          } else if (selected) {
                            btnClass =
                              'bg-[var(--accent-solid)] border-[var(--accent-solid)] text-[var(--accent-fg)] font-bold';
                          }

                          return (
                            <button
                              key={opt}
                              type="button"
                              disabled={sprintData.completedToday}
                              onClick={() => {
                                setSprintChoices((prev) => ({
                                  ...prev,
                                  [activeQuestion.id]: opt,
                                }));
                              }}
                              className={`h-11 rounded-lg border font-mono text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-default ${btnClass}`}
                            >
                              <span>{opt}</span>
                              {sprintData.completedToday && isCorrectAnswer && (
                                <CheckCircle2 className="w-4 h-4" />
                              )}
                              {sprintData.completedToday && selected && !isCorrectAnswer && (
                                <XCircle className="w-4 h-4" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {sprintData.completedToday && (
                        <div className="space-y-3 pt-2 border-t border-[#E4E2DA] dark:border-[#2B2F2C]">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#157A4B] dark:text-[#57C49B]">
                              Verified Answer: {activeQuestion.correctAnswer}
                            </span>
                            <span className="font-mono text-[#5A5F58] dark:text-[#9C9F97]">
                              Your choice: {activeQuestion.userAnswer || 'Skipped'}
                            </span>
                          </div>
                          {activeQuestion.ms_image_path && (
                            <div className="bg-[#EAE8E1]/65 dark:bg-[#101211] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-lg p-3 flex justify-center">
                              <AuthenticatedImage
                                filePath={activeQuestion.ms_image_path}
                                alt={`Sprint Mark Scheme ${sprintIdx + 1}`}
                                zoomable
                                priority
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Confirmation Banner */}
                {!sprintData.completedToday && confirmSubmitOpen && (
                  <div className="px-5 py-3 border-t border-[#EAD4B0] dark:border-[#594322] bg-[#FDF8EE] dark:bg-[#281F12] flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <div className="text-xs text-[#1E211E] dark:text-[#ECEBE6] space-y-0.5">
                      <p className="font-semibold">
                        Confirm ranked submission? Once submitted, today&rsquo;s sprint cannot be retaken.
                      </p>
                      <p className="font-mono text-[11px] text-[#B4690E] dark:text-[#E3A04F] tabular-nums">
                        {answeredCount}/{sprintData.questions.length} answered ·{' '}
                        {formatDuration(sprintElapsedSec)} elapsed
                        {answeredCount < sprintData.questions.length
                          ? ` · ${sprintData.questions.length - answeredCount} unanswered question(s)`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={submittingSprint}
                        onClick={() => setConfirmSubmitOpen(false)}
                        className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Go Back
                      </button>
                      <button
                        type="button"
                        disabled={submittingSprint}
                        onClick={() => void handleSubmitSprint()}
                        className="px-4 py-1.5 bg-[#157A4B] hover:opacity-95 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{submittingSprint ? 'Grading...' : 'Confirm & Submit'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Footer Controls */}
                <div className="px-5 py-3 border-t border-[#E4E2DA] dark:border-[#2B2F2C] flex items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={sprintIdx === 0}
                      onClick={() => setSprintIdx((i) => Math.max(0, i - 1))}
                      className="px-3 py-1.5 bg-[#FAF9F5] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs font-semibold rounded-lg disabled:opacity-40 cursor-pointer"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={sprintIdx >= sprintData.questions.length - 1}
                      onClick={() =>
                        setSprintIdx((i) => Math.min(sprintData.questions.length - 1, i + 1))
                      }
                      className="px-3 py-1.5 bg-[#FAF9F5] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs font-semibold rounded-lg disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>

                  {!sprintData.completedToday ? (
                    <button
                      type="button"
                      disabled={submittingSprint || confirmSubmitOpen}
                      onClick={() => setConfirmSubmitOpen(true)}
                      className="px-4 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {submittingSprint
                          ? 'Grading on Server...'
                          : answeredCount < sprintData.questions.length
                            ? `Submit Sprint (${answeredCount}/${sprintData.questions.length})`
                            : 'Submit Ranked Sprint'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmSubmitOpen(false);
                        setSprintOpen(false);
                      }}
                      className="px-4 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>Done</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
