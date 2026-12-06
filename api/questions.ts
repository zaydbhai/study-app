import type { IncomingMessage, ServerResponse } from 'node:http';
import { extractAuthenticatedUser, sendJson } from '../lib/server/auth';
import { queryQuestionsDataset } from '../lib/server/files';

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
  const topic = url.searchParams.get('topic') || 'all';
  const refresh = url.searchParams.get('refresh') === '1';
  const summaryOnly = url.searchParams.get('summary') === '1';

  const result = queryQuestionsDataset({
    subjectCode,
    component,
    topic,
    refresh,
    summaryOnly,
  });

  sendJson(res, 200, result, req);
}
