import type { IncomingMessage, ServerResponse } from 'node:http';
import { extractAuthenticatedUser, sendJson } from '../lib/server/auth';
import { queryPastPapers } from '../lib/server/files';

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
  const subject = url.searchParams.get('subject') || 'all';
  const year = url.searchParams.get('year') || 'all';
  const session = url.searchParams.get('session') || 'all';
  const variant = url.searchParams.get('variant') || 'all';
  const category = url.searchParams.get('category') || 'all';
  const q = url.searchParams.get('q') || '';
  const studyLevelRaw = url.searchParams.get('study_level');
  const studyLevel =
    studyLevelRaw === 'AS' || studyLevelRaw === 'A2' ? studyLevelRaw : 'ALL';
  const refresh = url.searchParams.get('refresh') === '1';
  const random = url.searchParams.get('random') === '1';
  const grouped = url.searchParams.get('grouped') === '1';
  const limit = Number(url.searchParams.get('limit') || '60');
  const offset = Number(url.searchParams.get('offset') || '0');

  const result = queryPastPapers({
    subject,
    year,
    session,
    variant,
    category,
    studyLevel,
    q,
    refresh,
    random,
    grouped,
    limit: Number.isFinite(limit) ? limit : 60,
    offset: Number.isFinite(offset) ? offset : 0,
  });

  sendJson(res, 200, result, req);
}
