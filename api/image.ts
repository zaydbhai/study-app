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

  try {
    const stat = await fs.promises.stat(resolved.filepath);
    const etag = `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
    const ifNoneMatch = req.headers['if-none-match'];

    res.setHeader('ETag', etag);
    res.setHeader('Last-Modified', stat.mtime.toUTCString());
    res.setHeader('Cache-Control', 'private, max-age=86400');
    applySecurityHeaders(req, res);

    if (typeof ifNoneMatch === 'string' && ifNoneMatch.includes(etag)) {
      res.statusCode = 304;
      res.end();
      return;
    }

    const buffer = await fs.promises.readFile(resolved.filepath);
    res.statusCode = 200;
    res.setHeader('Content-Type', resolved.mimeType);
    res.setHeader('Content-Length', String(buffer.length));
    res.end(buffer);
  } catch {
    sendJson(res, 404, { error: 'Resource file not found on server.' }, req);
  }
}
