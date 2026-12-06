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
