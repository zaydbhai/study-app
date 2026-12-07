import crypto from 'node:crypto';
import { loadAllQuestionsDataset, type RawQuestionRecord } from './files';
import {
  readStore,
  withStoreLock,
  writeStore,
  type ArenaSubmissionRecord,
  type StudyCircleRecord,
} from './store';

export interface SprintQuestionClient {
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

export interface AvailableSprintSubject {
  code: string;
  count: number;
}

export interface CircleSummary {
  id: string;
  name: string;
  code: string;
  memberCount: number;
  isOwner: boolean;
}

export interface LeaderboardEntry {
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

const VALID_OPTIONS = new Set(['A', 'B', 'C', 'D']);
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function isVerifiedPaper1Mcq(q: RawQuestionRecord): boolean {
  const ans = typeof q.answer === 'string' ? q.answer.trim().toUpperCase() : '';
  return Boolean(ans && VALID_OPTIONS.has(ans) && q.q_image_path);
}

export function getAvailableSprintSubjects(allQuestions: RawQuestionRecord[]): AvailableSprintSubject[] {
  const counts: Record<string, number> = {};
  for (const q of allQuestions) {
    if (!isVerifiedPaper1Mcq(q)) continue;
    const code = String(q.subject_code ?? '').trim();
    if (!code) continue;
    counts[code] = (counts[code] || 0) + 1;
  }
  return Object.entries(counts)
    .filter(([, count]) => count >= 5)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, count]) => ({ code, count }));
}

export function getDailySprintQuestions(
  allQuestions: RawQuestionRecord[],
  subjectCode: string,
  dateKey: string,
  limit = 10
): RawQuestionRecord[] {
  const pool = allQuestions.filter(
    (q) => String(q.subject_code ?? '').trim() === subjectCode && isVerifiedPaper1Mcq(q)
  );
  if (pool.length === 0) return [];

  const withDigest = pool.map((q) => ({
    q,
    digest: sha256Hex(`${dateKey}:${subjectCode}:${q.id}`),
  }));
  withDigest.sort((a, b) => a.digest.localeCompare(b.digest));
  return withDigest.slice(0, Math.min(limit, withDigest.length)).map((item) => item.q);
}

export async function getArenaSprintState(userId: string, requestedSubject: string) {
  const dateKey = getTodayDateKey();
  const { allQuestions } = loadAllQuestionsDataset(false);
  const availableSubjects = getAvailableSprintSubjects(allQuestions);
  const subjectCode = availableSubjects.some((s) => s.code === requestedSubject)
    ? requestedSubject
    : availableSubjects[0]?.code || requestedSubject;

  const dailyRaw = subjectCode ? getDailySprintQuestions(allQuestions, subjectCode, dateKey, 10) : [];
  const store = await readStore();
  const existing = (store.arenaSubmissions || []).find(
    (sub) => sub.userId === userId && sub.dateKey === dateKey && sub.subjectCode === subjectCode
  );

  const completedToday = Boolean(existing);

  const questions: SprintQuestionClient[] = dailyRaw.map((q) => {
    const id = String(q.id);
    if (!completedToday || !existing) {
      // Strictly strip answer & mark scheme image before submission
      return {
        id,
        subject_code: String(q.subject_code),
        paper_code: q.paper_code,
        topic: q.topic,
        q_image_path: q.q_image_path,
      };
    }

    const correctAnswer = String(q.answer ?? '').trim().toUpperCase();
    const userAnswer = String(existing.answers[id] ?? '').trim().toUpperCase();
    return {
      id,
      subject_code: String(q.subject_code),
      paper_code: q.paper_code,
      topic: q.topic,
      q_image_path: q.q_image_path,
      ms_image_path: q.ms_image_path,
      correctAnswer,
      userAnswer: userAnswer || undefined,
      isCorrect: Boolean(userAnswer && userAnswer === correctAnswer),
    };
  });

  return {
    dateKey,
    subjectCode,
    availableSubjects,
    completedToday,
    submission: existing
      ? {
          id: existing.id,
          correct: existing.correct,
          total: existing.total,
          elapsedSec: existing.elapsedSec,
          submittedAt: existing.submittedAt,
        }
      : null,
    questions,
  };
}

export async function submitArenaSprint(
  userId: string,
  input: { subjectCode: string; answers: Record<string, string>; elapsedSec: number }
): Promise<
  | {
      ok: true;
      submission: {
        id: string;
        dateKey: string;
        subjectCode: string;
        correct: number;
        total: number;
        elapsedSec: number;
        submittedAt: string;
      };
      breakdown: Array<{
        id: string;
        userAnswer: string | null;
        correctAnswer: string;
        isCorrect: boolean;
        ms_image_path?: string;
      }>;
    }
  | { ok: false; status: number; error: string }
> {
  const subjectCode = String(input.subjectCode || '').trim().slice(0, 20);
  if (!subjectCode) {
    return { ok: false, status: 400, error: 'Missing subject code.' };
  }

  const dateKey = getTodayDateKey();
  const { allQuestions } = loadAllQuestionsDataset(false);
  const dailyRaw = getDailySprintQuestions(allQuestions, subjectCode, dateKey, 10);
  if (dailyRaw.length === 0) {
    return { ok: false, status: 400, error: 'No verified Paper 1 MCQ sprint available for this subject.' };
  }

  const rawAnswers = input.answers && typeof input.answers === 'object' ? input.answers : {};
  const cleanAnswers: Record<string, string> = {};
  let correctCount = 0;

  const breakdown = dailyRaw.map((q) => {
    const id = String(q.id);
    const correctAnswer = String(q.answer ?? '').trim().toUpperCase();
    const rawChoice = typeof rawAnswers[id] === 'string' ? rawAnswers[id].trim().toUpperCase() : '';
    const userAnswer = VALID_OPTIONS.has(rawChoice) ? rawChoice : '';
    if (userAnswer) {
      cleanAnswers[id] = userAnswer;
    }
    const isCorrect = Boolean(userAnswer && userAnswer === correctAnswer);
    if (isCorrect) correctCount += 1;
    return {
      id,
      userAnswer: userAnswer || null,
      correctAnswer,
      isCorrect,
      ms_image_path: q.ms_image_path,
    };
  });

  const elapsedSec = Math.max(
    1,
    Math.min(3600, Math.round(Number.isFinite(input.elapsedSec) ? input.elapsedSec : 60))
  );

  return withStoreLock(async () => {
    const store = await readStore();
    const submissions = [...(store.arenaSubmissions || [])];
    const duplicate = submissions.find(
      (sub) => sub.userId === userId && sub.dateKey === dateKey && sub.subjectCode === subjectCode
    );
    if (duplicate) {
      return {
        ok: false as const,
        status: 409,
        error: `You already completed today's ${subjectCode} ranked sprint.`,
      };
    }

    const record: ArenaSubmissionRecord = {
      id: `spr_${crypto.randomUUID()}`,
      dateKey,
      subjectCode,
      userId,
      correct: correctCount,
      total: dailyRaw.length,
      elapsedSec,
      questionIds: dailyRaw.map((q) => String(q.id)),
      answers: cleanAnswers,
      submittedAt: new Date().toISOString(),
    };

    submissions.push(record);
    if (submissions.length > 10000) {
      submissions.splice(0, submissions.length - 10000);
    }
    store.arenaSubmissions = submissions;
    await writeStore(store);

    return {
      ok: true as const,
      submission: {
        id: record.id,
        dateKey: record.dateKey,
        subjectCode: record.subjectCode,
        correct: record.correct,
        total: record.total,
        elapsedSec: record.elapsedSec,
        submittedAt: record.submittedAt,
      },
      breakdown,
    };
  });
}

export async function getArenaOverview(params: {
  userId: string;
  subject: string;
  circleId: string;
}): Promise<
  | {
      ok: true;
      dateKey: string;
      availableSubjects: AvailableSprintSubject[];
      todayStatus: Record<string, { done: boolean; correct: number; total: number }>;
      circles: CircleSummary[];
      activeCircleId: string;
      leaderboard: LeaderboardEntry[];
      selfRank: number | null;
    }
  | { ok: false; status: number; error: string }
> {
  const dateKey = getTodayDateKey();
  const { allQuestions } = loadAllQuestionsDataset(false);
  const availableSubjects = getAvailableSprintSubjects(allQuestions);
  const store = await readStore();

  const submissions = store.arenaSubmissions || [];
  const allCircles = Object.values(store.studyCircles || {});
  const userCircles = allCircles
    .filter((c) => Array.isArray(c.memberIds) && c.memberIds.includes(params.userId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const todayStatus: Record<string, { done: boolean; correct: number; total: number }> = {};
  for (const subj of availableSubjects) {
    const match = submissions.find(
      (s) => s.userId === params.userId && s.dateKey === dateKey && s.subjectCode === subj.code
    );
    todayStatus[subj.code] = match
      ? { done: true, correct: match.correct, total: match.total }
      : { done: false, correct: 0, total: 0 };
  }

  let scopedMemberSet: Set<string> | null = null;
  let activeCircleId = 'global';
  if (params.circleId && params.circleId !== 'global') {
    const targetCircle = store.studyCircles?.[params.circleId];
    if (!targetCircle || !targetCircle.memberIds.includes(params.userId)) {
      return { ok: false, status: 403, error: 'You do not have access to this study circle.' };
    }
    activeCircleId = targetCircle.id;
    scopedMemberSet = new Set(targetCircle.memberIds);
  }

  const subjectFilter = params.subject && params.subject !== 'all' ? params.subject : 'all';

  const statsMap = new Map<
    string,
    {
      sprintsCompleted: number;
      totalCorrect: number;
      totalQuestions: number;
      totalSeconds: number;
      lastSprintDate: string;
    }
  >();

  if (scopedMemberSet) {
    for (const memberId of scopedMemberSet) {
      statsMap.set(memberId, {
        sprintsCompleted: 0,
        totalCorrect: 0,
        totalQuestions: 0,
        totalSeconds: 0,
        lastSprintDate: '',
      });
    }
  }

  for (const sub of submissions) {
    if (subjectFilter !== 'all' && sub.subjectCode !== subjectFilter) continue;
    if (scopedMemberSet && !scopedMemberSet.has(sub.userId)) continue;
    const acc = store.accountsById[sub.userId];
    if (!acc || acc.emailVerified !== true) continue;

    const current = statsMap.get(sub.userId) || {
      sprintsCompleted: 0,
      totalCorrect: 0,
      totalQuestions: 0,
      totalSeconds: 0,
      lastSprintDate: '',
    };
    current.sprintsCompleted += 1;
    current.totalCorrect += sub.correct;
    current.totalQuestions += sub.total;
    current.totalSeconds += sub.elapsedSec;
    if (!current.lastSprintDate || sub.dateKey > current.lastSprintDate) {
      current.lastSprintDate = sub.dateKey;
    }
    statsMap.set(sub.userId, current);
  }

  const rawRows: Omit<LeaderboardEntry, 'rank'>[] = [];
  for (const [uid, st] of statsMap.entries()) {
    const acc = store.accountsById[uid];
    if (!acc || acc.emailVerified !== true) continue;
    const accuracy =
      st.totalQuestions > 0 ? Math.round((st.totalCorrect / st.totalQuestions) * 100) : 0;
    const avgSeconds =
      st.sprintsCompleted > 0 ? Math.round(st.totalSeconds / st.sprintsCompleted) : 0;

    rawRows.push({
      userId: uid,
      name: acc.name || 'Student',
      sprintsCompleted: st.sprintsCompleted,
      totalCorrect: st.totalCorrect,
      totalQuestions: st.totalQuestions,
      accuracy,
      avgSeconds,
      lastSprintDate: st.lastSprintDate,
      isSelf: uid === params.userId,
    });
  }

  rawRows.sort((a, b) => {
    if (b.totalCorrect !== a.totalCorrect) return b.totalCorrect - a.totalCorrect;
    if (b.accuracy !== a.accuracy) return b.accuracy - a.accuracy;
    if (b.sprintsCompleted !== a.sprintsCompleted) return b.sprintsCompleted - a.sprintsCompleted;
    if (a.avgSeconds !== b.avgSeconds) {
      if (a.avgSeconds === 0) return 1;
      if (b.avgSeconds === 0) return -1;
      return a.avgSeconds - b.avgSeconds;
    }
    return a.name.localeCompare(b.name);
  });

  const rankedAll: LeaderboardEntry[] = rawRows.map((row, idx) => ({
    ...row,
    rank: idx + 1,
  }));

  const selfEntry = rankedAll.find((r) => r.isSelf) || null;
  const selfRank = selfEntry ? selfEntry.rank : null;

  let leaderboard = rankedAll;
  if (activeCircleId === 'global' && rankedAll.length > 25) {
    leaderboard = rankedAll.slice(0, 25);
    if (selfEntry && selfEntry.rank > 25) {
      leaderboard = [...leaderboard, selfEntry];
    }
  }

  return {
    ok: true,
    dateKey,
    availableSubjects,
    todayStatus,
    circles: userCircles.map((c) => ({
      id: c.id,
      name: c.name,
      code: c.code,
      memberCount: c.memberIds.length,
      isOwner: c.ownerId === params.userId,
    })),
    activeCircleId,
    leaderboard,
    selfRank,
  };
}

function generateInviteCode(existingCodes: Set<string>): string {
  for (let attempt = 0; attempt < 32; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!existingCodes.has(code)) {
      return code;
    }
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

export async function createStudyCircle(
  userId: string,
  rawName: string
): Promise<
  { ok: true; circle: CircleSummary } | { ok: false; status: number; error: string }
> {
  const name = rawName.trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 40) {
    return { ok: false, status: 400, error: 'Circle name must be between 2 and 40 characters.' };
  }

  return withStoreLock(async () => {
    const store = await readStore();
    const circles = { ...(store.studyCircles || {}) };
    const existingList = Object.values(circles);
    const ownedOrJoined = existingList.filter((c) => c.memberIds.includes(userId));
    if (ownedOrJoined.length >= 15) {
      return {
        ok: false as const,
        status: 400,
        error: 'You can belong to at most 15 study circles at once.',
      };
    }

    const usedCodes = new Set(existingList.map((c) => c.code.toUpperCase()));
    const code = generateInviteCode(usedCodes);
    const id = `cir_${crypto.randomUUID()}`;
    const record: StudyCircleRecord = {
      id,
      name,
      code,
      ownerId: userId,
      memberIds: [userId],
      createdAt: new Date().toISOString(),
    };

    circles[id] = record;
    store.studyCircles = circles;
    await writeStore(store);

    return {
      ok: true as const,
      circle: {
        id: record.id,
        name: record.name,
        code: record.code,
        memberCount: 1,
        isOwner: true,
      },
    };
  });
}

export async function joinStudyCircle(
  userId: string,
  rawCode: string
): Promise<
  { ok: true; circle: CircleSummary } | { ok: false; status: number; error: string }
> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4 || code.length > 12) {
    return { ok: false, status: 400, error: 'Enter a valid invite code.' };
  }

  return withStoreLock(async () => {
    const store = await readStore();
    const circles = { ...(store.studyCircles || {}) };
    const target = Object.values(circles).find((c) => c.code.toUpperCase() === code);
    if (!target) {
      return { ok: false as const, status: 404, error: 'No study circle matches that invite code.' };
    }

    const joinedCount = Object.values(circles).filter((c) => c.memberIds.includes(userId)).length;
    if (!target.memberIds.includes(userId) && joinedCount >= 15) {
      return {
        ok: false as const,
        status: 400,
        error: 'You can belong to at most 15 study circles at once.',
      };
    }

    if (target.memberIds.length >= 60 && !target.memberIds.includes(userId)) {
      return { ok: false as const, status: 400, error: 'This study circle is full (60 members max).' };
    }

    if (!target.memberIds.includes(userId)) {
      target.memberIds = [...target.memberIds, userId];
      circles[target.id] = target;
      store.studyCircles = circles;
      await writeStore(store);
    }

    return {
      ok: true as const,
      circle: {
        id: target.id,
        name: target.name,
        code: target.code,
        memberCount: target.memberIds.length,
        isOwner: target.ownerId === userId,
      },
    };
  });
}

export async function leaveStudyCircle(
  userId: string,
  circleId: string
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const id = circleId.trim();
  if (!id) {
    return { ok: false, status: 400, error: 'Missing circle ID.' };
  }

  return withStoreLock(async () => {
    const store = await readStore();
    const circles = { ...(store.studyCircles || {}) };
    const target = circles[id];
    if (!target || !target.memberIds.includes(userId)) {
      return { ok: false as const, status: 404, error: 'Study circle not found.' };
    }

    const remaining = target.memberIds.filter((m) => m !== userId);
    if (remaining.length === 0) {
      delete circles[id];
    } else {
      target.memberIds = remaining;
      if (target.ownerId === userId) {
        target.ownerId = remaining[0];
      }
      circles[id] = target;
    }

    store.studyCircles = circles;
    await writeStore(store);
    return { ok: true as const };
  });
}
