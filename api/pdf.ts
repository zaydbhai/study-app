import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extractBearerUser, sendJson } from '../lib/server/auth';
import { resolveSafeResourceFile } from '../lib/server/files';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const sessionUser = await extractBearerUser(req);
  if (!sessionUser) {
    sendJson(res, 403, { error: 'Access Denied. Please log in through the portal.' });
    return;
  }

  const url = new URL(req.url || '/', 'http://localhost');
  const requested = url.searchParams.get('file') || '';

  const resolved = resolveSafeResourceFile(requested, ['.pdf']);
  if ('error' in resolved) {
    sendJson(res, resolved.status, { error: resolved.error });
    return;
  }

  const buffer = fs.readFileSync(resolved.filepath);
  const filename = path.basename(resolved.filepath).replace(/[^a-zA-Z0-9._-]/g, '_');
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Length', String(buffer.length));
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.end(buffer);
}
