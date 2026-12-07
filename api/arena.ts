import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  extractAuthenticatedUser,
  readJsonBody,
  sendJson,
  verifyCsrfAndOrigin,
} from '../lib/server/auth';
import {
  createStudyCircle,
  getArenaOverview,
  getArenaSprintState,
  joinStudyCircle,
  leaveStudyCircle,
  submitArenaSprint,
} from '../lib/server/arena';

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
    const url = new URL(req.url || '/', 'http://localhost');
    const action = url.searchParams.get('action') || 'overview';

    if (action === 'sprint') {
      const subject = url.searchParams.get('subject') || '9701';
      const state = await getArenaSprintState(sessionUser.userId, subject);
      sendJson(res, 200, state, req);
      return;
    }

    const subject = url.searchParams.get('subject') || 'all';
    const circleId = url.searchParams.get('circleId') || 'global';
    const overview = await getArenaOverview({
      userId: sessionUser.userId,
      subject,
      circleId,
    });
    if (!overview.ok) {
      sendJson(res, overview.status, { error: overview.error }, req);
      return;
    }
    sendJson(res, 200, overview, req);
    return;
  }

  if (req.method === 'POST') {
    const csrfCheck = verifyCsrfAndOrigin(req, sessionUser);
    if (!csrfCheck.ok) {
      sendJson(res, csrfCheck.status, { error: csrfCheck.error }, req);
      return;
    }

    const body = await readJsonBody(req);
    const action = typeof body.action === 'string' ? body.action : '';

    if (action === 'submit_sprint') {
      const subjectCode = typeof body.subjectCode === 'string' ? body.subjectCode : '';
      const rawAnswers =
        body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers)
          ? (body.answers as Record<string, string>)
          : {};
      const elapsedSec = typeof body.elapsedSec === 'number' ? body.elapsedSec : 60;
      const result = await submitArenaSprint(sessionUser.userId, {
        subjectCode,
        answers: rawAnswers,
        elapsedSec,
      });
      if (!result.ok) {
        sendJson(res, result.status, { error: result.error }, req);
        return;
      }
      sendJson(res, 200, result, req);
      return;
    }

    if (action === 'create_circle') {
      const name = typeof body.name === 'string' ? body.name : '';
      const result = await createStudyCircle(sessionUser.userId, name);
      if (!result.ok) {
        sendJson(res, result.status, { error: result.error }, req);
        return;
      }
      sendJson(res, 200, result, req);
      return;
    }

    if (action === 'join_circle') {
      const code = typeof body.code === 'string' ? body.code : '';
      const result = await joinStudyCircle(sessionUser.userId, code);
      if (!result.ok) {
        sendJson(res, result.status, { error: result.error }, req);
        return;
      }
      sendJson(res, 200, result, req);
      return;
    }

    if (action === 'leave_circle') {
      const circleId = typeof body.circleId === 'string' ? body.circleId : '';
      const result = await leaveStudyCircle(sessionUser.userId, circleId);
      if (!result.ok) {
        sendJson(res, result.status, { error: result.error }, req);
        return;
      }
      sendJson(res, 200, result, req);
      return;
    }

    sendJson(res, 400, { error: 'Unknown arena action.' }, req);
    return;
  }

  sendJson(res, 405, { error: 'Method not allowed.' }, req);
}
