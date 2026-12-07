import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  extractAuthenticatedUser,
  readJsonBody,
  sendJson,
  verifyCsrfAndOrigin,
} from '../lib/server/auth';
import { getUserData, saveUserData, type PortalUserData } from '../lib/server/store';

function sanitizePortalData(raw: Record<string, unknown>): PortalUserData {
  const clean: PortalUserData = {};

  if (Array.isArray(raw.logs)) {
    clean.logs = raw.logs
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .slice(0, 500)
      .map((item) => ({
        id: typeof item.id === 'number' ? item.id : Date.now(),
        name: typeof item.name === 'string' ? item.name.slice(0, 200) : 'Untitled Paper',
        marks: typeof item.marks === 'number' && Number.isFinite(item.marks) ? item.marks : 0,
        total:
          typeof item.total === 'number' && Number.isFinite(item.total) && item.total > 0
            ? item.total
            : 1,
        notes: typeof item.notes === 'string' ? item.notes.slice(0, 1000) : '',
        date: typeof item.date === 'string' ? item.date.slice(0, 40) : '',
        ...(typeof item.subject === 'string' && item.subject.trim()
          ? { subject: item.subject.trim().slice(0, 20) }
          : {}),
        ...(typeof item.paper === 'string' && item.paper.trim()
          ? { paper: item.paper.trim().slice(0, 12) }
          : {}),
        ...(typeof item.grade === 'string' && item.grade.trim()
          ? { grade: item.grade.trim().slice(0, 6) }
          : {}),
        ...(typeof item.cutoffA === 'number' && Number.isFinite(item.cutoffA) && item.cutoffA >= 0
          ? { cutoffA: item.cutoffA }
          : {}),
      }));
  }

  if (Array.isArray(raw.flagged)) {
    clean.flagged = raw.flagged
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .slice(0, 200)
      .map((item) => ({
        code: typeof item.code === 'string' ? item.code.slice(0, 120) : '',
        name: typeof item.name === 'string' ? item.name.slice(0, 200) : '',
      }))
      .filter((item) => item.code && item.name);
  }

  if (raw.topics && typeof raw.topics === 'object' && !Array.isArray(raw.topics)) {
    const topicsOut: Record<string, Record<string, 'weak' | 'mid' | 'strong'>> = {};
    for (const [sub, map] of Object.entries(raw.topics as Record<string, unknown>)) {
      if (sub === '__proto__' || sub === 'constructor' || sub === 'prototype') continue;
      if (map && typeof map === 'object' && !Array.isArray(map)) {
        const subMap: Record<string, 'weak' | 'mid' | 'strong'> = {};
        for (const [topic, status] of Object.entries(map as Record<string, unknown>)) {
          if (topic === '__proto__' || topic === 'constructor' || topic === 'prototype') continue;
          if (status === 'weak' || status === 'mid' || status === 'strong') {
            subMap[topic.slice(0, 140)] = status;
          }
        }
        topicsOut[sub.slice(0, 20)] = subMap;
      }
    }
    clean.topics = topicsOut;
  }

  if (Array.isArray(raw.recent_papers)) {
    clean.recent_papers = raw.recent_papers
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .slice(0, 10)
      .map((item) => ({
        name: typeof item.name === 'string' ? item.name.slice(0, 200) : '',
        path: typeof item.path === 'string' ? item.path.slice(0, 400) : '',
        code: typeof item.code === 'string' ? item.code.slice(0, 120) : '',
      }))
      .filter((item) => item.code && item.path);
  }

  if (Array.isArray(raw.completed_questions)) {
    clean.completed_questions = Array.from(
      new Set(
        raw.completed_questions
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim().slice(0, 120))
      )
    ).slice(0, 6000);
  }

  if (Array.isArray(raw.review_questions)) {
    clean.review_questions = raw.review_questions
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .slice(0, 1000)
      .map((item) => ({
        id: typeof item.id === 'string' ? item.id.slice(0, 120) : '',
        subject_code:
          typeof item.subject_code === 'string' || typeof item.subject_code === 'number'
            ? String(item.subject_code).slice(0, 20)
            : '',
        ...(typeof item.paper === 'string' || typeof item.paper === 'number'
          ? { paper: String(item.paper).slice(0, 12) }
          : {}),
        ...(typeof item.paper_code === 'string' ? { paper_code: item.paper_code.slice(0, 80) } : {}),
        ...(typeof item.topic === 'string' ? { topic: item.topic.slice(0, 140) } : {}),
        ...(typeof item.q_image_path === 'string'
          ? { q_image_path: item.q_image_path.slice(0, 400) }
          : {}),
        ...(typeof item.ms_image_path === 'string'
          ? { ms_image_path: item.ms_image_path.slice(0, 400) }
          : {}),
        ...(typeof item.answer === 'string' ? { answer: item.answer.slice(0, 40) } : {}),
        ...(typeof item.addedAt === 'string' ? { addedAt: item.addedAt.slice(0, 40) } : {}),
      }))
      .filter((item) => item.id && item.subject_code);
  }

  if (typeof raw.goal === 'string') {
    clean.goal = raw.goal.slice(0, 12);
  }

  if (typeof raw.streak === 'number' && Number.isFinite(raw.streak) && raw.streak >= 0) {
    clean.streak = Math.floor(raw.streak);
  }

  if (typeof raw.last_active === 'string') {
    clean.last_active = raw.last_active.slice(0, 40);
  }

  if (
    raw.study_minutes &&
    typeof raw.study_minutes === 'object' &&
    !Array.isArray(raw.study_minutes)
  ) {
    const minutesOut: Record<string, number> = {};
    let count = 0;
    for (const [dateKey, val] of Object.entries(raw.study_minutes as Record<string, unknown>)) {
      if (dateKey === '__proto__' || dateKey === 'constructor' || dateKey === 'prototype') {
        continue;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        minutesOut[dateKey] = Math.min(1440, Math.round(val));
        count += 1;
        if (count >= 365) break;
      }
    }
    clean.study_minutes = minutesOut;
  }

  if (raw.peer_data && typeof raw.peer_data === 'object' && !Array.isArray(raw.peer_data)) {
    const peerOut: NonNullable<PortalUserData['peer_data']> = {};
    for (const [peerName, logs] of Object.entries(raw.peer_data as Record<string, unknown>)) {
      if (peerName === '__proto__' || peerName === 'constructor' || peerName === 'prototype') continue;
      if (Array.isArray(logs)) {
        peerOut[peerName.slice(0, 60)] = logs
          .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
          .slice(0, 200)
          .map((item) => ({
            id: typeof item.id === 'number' ? item.id : Date.now(),
            name: typeof item.name === 'string' ? item.name.slice(0, 200) : '',
            marks: typeof item.marks === 'number' && Number.isFinite(item.marks) ? item.marks : 0,
            total:
              typeof item.total === 'number' && Number.isFinite(item.total) && item.total > 0
                ? item.total
                : 1,
            notes: typeof item.notes === 'string' ? item.notes.slice(0, 500) : '',
            date: typeof item.date === 'string' ? item.date.slice(0, 40) : '',
          }));
      }
    }
    clean.peer_data = peerOut;
  }

  if (
    raw.mistake_tags &&
    typeof raw.mistake_tags === 'object' &&
    !Array.isArray(raw.mistake_tags)
  ) {
    const validTags = new Set([
      'concept_gap',
      'missing_keyword',
      'calculation_slip',
      'misread_question',
    ]);
    const tagsOut: NonNullable<PortalUserData['mistake_tags']> = {};
    let tagCount = 0;
    for (const [qId, val] of Object.entries(raw.mistake_tags as Record<string, unknown>)) {
      if (qId === '__proto__' || qId === 'constructor' || qId === 'prototype') continue;
      if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
      const rec = val as Record<string, unknown>;
      const tag = typeof rec.tag === 'string' && validTags.has(rec.tag) ? rec.tag : null;
      const subjectCode =
        typeof rec.subject_code === 'string' || typeof rec.subject_code === 'number'
          ? String(rec.subject_code).slice(0, 20)
          : '';
      if (!tag || !subjectCode) continue;
      tagsOut[qId.slice(0, 120)] = {
        tag: tag as 'concept_gap' | 'missing_keyword' | 'calculation_slip' | 'misread_question',
        subject_code: subjectCode,
        ...(typeof rec.topic === 'string' && rec.topic.trim()
          ? { topic: rec.topic.trim().slice(0, 140) }
          : {}),
        updatedAt:
          typeof rec.updatedAt === 'string'
            ? rec.updatedAt.slice(0, 40)
            : new Date().toISOString().slice(0, 10),
      };
      tagCount += 1;
      if (tagCount >= 3000) break;
    }
    clean.mistake_tags = tagsOut;
  }

  if (
    raw.flashcards_progress &&
    typeof raw.flashcards_progress === 'object' &&
    !Array.isArray(raw.flashcards_progress)
  ) {
    const fcOut: NonNullable<PortalUserData['flashcards_progress']> = {};
    let fcCount = 0;
    for (const [cardKey, val] of Object.entries(
      raw.flashcards_progress as Record<string, unknown>
    )) {
      if (cardKey === '__proto__' || cardKey === 'constructor' || cardKey === 'prototype') continue;
      if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
      const rec = val as Record<string, unknown>;
      if (rec.status !== 'learning' && rec.status !== 'mastered') continue;
      fcOut[cardKey.slice(0, 160)] = {
        status: rec.status,
        updatedAt:
          typeof rec.updatedAt === 'string'
            ? rec.updatedAt.slice(0, 40)
            : new Date().toISOString().slice(0, 10),
      };
      fcCount += 1;
      if (fcCount >= 2000) break;
    }
    clean.flashcards_progress = fcOut;
  }

  if (typeof raw.onboarding_completed === 'boolean') {
    clean.onboarding_completed = raw.onboarding_completed;
  }

  return clean;
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  const sessionUser = await extractAuthenticatedUser(req);
  if (!sessionUser) {
    sendJson(res, 401, { error: 'Authentication required.' }, req);
    return;
  }

  if (req.method === 'GET') {
    const data = await getUserData(sessionUser.userId);
    sendJson(res, 200, data, req);
    return;
  }

  if (req.method === 'POST') {
    const csrfCheck = verifyCsrfAndOrigin(req, sessionUser);
    if (!csrfCheck.ok) {
      sendJson(res, csrfCheck.status, { error: csrfCheck.error }, req);
      return;
    }
    const body = await readJsonBody(req);
    const sanitized = sanitizePortalData(body);
    await saveUserData(sessionUser.userId, sanitized);
    sendJson(res, 200, { ok: true }, req);
    return;
  }

  sendJson(res, 405, { error: 'Method not allowed.' }, req);
}
