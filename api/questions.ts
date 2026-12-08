import type { IncomingMessage, ServerResponse } from 'node:http';
import { extractAuthenticatedUser, sendJson } from '../lib/server/auth';
import { queryQuestionsDataset } from '../lib/server/files';
import { getUserData } from '../lib/server/store';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' }, req);
    return;
  }

  const sessionUser = await extractAuthenticatedUser(req);
  if (!sessionUser) {
    sendJson(res, 401, { error: 'Authentication required.' }, req);
    return;
  }

  const url = new URL(req.url || '/', 'http://localhost');
  const subjectCode = url.searchParams.get('subject_code') || '9701';
  const component = url.searchParams.get('component') || 'all';
  const componentsRaw = url.searchParams.get('components') || '';
  const components = componentsRaw
    .split(',')
    .map((c) => c.trim())
    .filter((c) => /^\d+$/.test(c))
    .slice(0, 10);
  const topic = url.searchParams.get('topic') || 'all';
  const topicsRaw = url.searchParams.get('topics');
  let topics: string[] = [];
  if (topicsRaw) {
    try {
      const parsed = JSON.parse(topicsRaw);
      if (Array.isArray(parsed)) {
        topics = parsed
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim().slice(0, 140))
          .filter((item) => item && item !== 'all')
          .slice(0, 50);
      }
    } catch {
      // Ignore malformed topics parameter
    }
  }
  const refresh = url.searchParams.get('refresh') === '1';
  const summaryOnly = url.searchParams.get('summary') === '1';
  const includeIdMap = url.searchParams.get('include_id_map') === '1';
  const limitRaw = Number(url.searchParams.get('limit') || '0');
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(200, Math.floor(limitRaw)) : 0;
  const selectionModeRaw = url.searchParams.get('selection_mode');
  const selectionMode =
    selectionModeRaw === 'unseen' || selectionModeRaw === 'random' ? selectionModeRaw : undefined;

  let completedIds: string[] | undefined;
  if (limit > 0 && selectionMode === 'unseen' && !summaryOnly) {
    const userData = await getUserData(sessionUser.userId);
    completedIds = Array.isArray(userData.completed_questions) ? userData.completed_questions : [];
  }

  const result = queryQuestionsDataset({
    subjectCode,
    component,
    components: components.length > 0 ? components : undefined,
    topic,
    topics,
    refresh,
    summaryOnly,
    includeIdMap,
    limit: limit || undefined,
    selectionMode,
    completedIds,
  });

  sendJson(res, 200, result, req);
}
