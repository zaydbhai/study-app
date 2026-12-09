import type { IncomingMessage, ServerResponse } from 'node:http';
import { extractAuthenticatedUser, sendJson } from '../lib/server/auth';
import { getMcqPaperAnswers } from '../lib/server/files';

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
  const paperKey = (url.searchParams.get('paper_key') || url.searchParams.get('paper_code') || '').trim();
  const refresh = url.searchParams.get('refresh') === '1';

  if (!paperKey) {
    sendJson(res, 400, { error: 'Missing paper_key parameter.' }, req);
    return;
  }

  const result = getMcqPaperAnswers(paperKey, refresh);
  sendJson(res, 200, result, req);
}
