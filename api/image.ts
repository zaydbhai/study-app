import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { applySecurityHeaders, extractAuthenticatedUser, sendJson } from '../lib/server/auth';
import { resolveSafeResourceFile } from '../lib/server/files';

const ALLOWED_IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf'] as const;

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
    sendJson(res, 403, { error: 'Access Denied. Please log in through the portal.' }, req);
    return;
  }

  const url = new URL(req.url || '/', 'http://localhost');
  const requested = url.searchParams.get('file') || '';

  const resolved = resolveSafeResourceFile(requested, ALLOWED_IMAGE_EXTS);
  if ('error' in resolved) {
    sendJson(res, resolved.status, { error: resolved.error }, req);
    return;
  }

  const buffer = fs.readFileSync(resolved.filepath);
  res.statusCode = 200;
  res.setHeader('Content-Type', resolved.mimeType);
  res.setHeader('Content-Length', String(buffer.length));
  res.setHeader('Cache-Control', 'private, max-age=3600');
  applySecurityHeaders(req, res);
  res.end(buffer);
}
