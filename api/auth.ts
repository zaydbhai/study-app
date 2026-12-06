import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  authenticateWithEmail,
  authenticateWithGoogle,
  clearSessionCookie,
  confirmEmailByToken,
  extractAuthenticatedUser,
  getClientIp,
  getGoogleClientId,
  getPublicOrigin,
  getSessionCookieToken,
  issueSessionToken,
  logSecurityEvent,
  readJsonBody,
  registerAccount,
  requestPasswordReset,
  resendVerificationForEmail,
  resetPasswordWithToken,
  sanitizeAccountPublic,
  sendJson,
  setSessionCookie,
  sha256Hex,
  verifyCsrfAndOrigin,
} from '../lib/server/auth';
import { readStore, withStoreLock, writeStore } from '../lib/server/store';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  const ip = getClientIp(req);

  if (req.method === 'GET') {
    const url = new URL(req.url || '/', 'http://localhost');
    const queryVerifyToken = url.searchParams.get('verify_token');
    if (queryVerifyToken) {
      const origin = getPublicOrigin(req);
      res.statusCode = 302;
      res.setHeader('Location', `${origin}/?verify_token=${encodeURIComponent(queryVerifyToken)}`);
      res.end();
      return;
    }

    const queryResetToken = url.searchParams.get('reset_token');
    if (queryResetToken) {
      const origin = getPublicOrigin(req);
      res.statusCode = 302;
      res.setHeader('Location', `${origin}/?reset_token=${encodeURIComponent(queryResetToken)}`);
      res.end();
      return;
    }

    const googleClientId = getGoogleClientId();
    const session = await extractAuthenticatedUser(req);
    if (!session) {
      sendJson(
        res,
        200,
        { authenticated: false, ...(googleClientId ? { googleClientId } : {}) },
        req
      );
      return;
    }
    const store = await readStore();
    const account = store.accountsById[session.userId];
    if (!account || account.emailVerified !== true) {
      clearSessionCookie(req, res);
      sendJson(
        res,
        200,
        { authenticated: false, ...(googleClientId ? { googleClientId } : {}) },
        req
      );
      return;
    }
    sendJson(
      res,
      200,
      {
        authenticated: true,
        csrfToken: session.csrfSecret,
        account: sanitizeAccountPublic(account),
        ...(googleClientId ? { googleClientId } : {}),
      },
      req
    );
    return;
  }

  if (req.method === 'POST') {
    const body = await readJsonBody(req);
    const action = typeof body.action === 'string' ? body.action : 'login';

    if (action === 'logout') {
      const session = await extractAuthenticatedUser(req);
      const csrfCheck = verifyCsrfAndOrigin(req, session);
      if (!csrfCheck.ok) {
        sendJson(res, csrfCheck.status, { error: csrfCheck.error }, req);
        return;
      }
      const cookieToken = getSessionCookieToken(req);
      if (cookieToken) {
        const hash = sha256Hex(cookieToken);
        await withStoreLock(async () => {
          const store = await readStore();
          if (store.sessionsByHash && store.sessionsByHash[hash]) {
            delete store.sessionsByHash[hash];
            await writeStore(store);
          }
        });
      }
      logSecurityEvent({ event: 'logout', ip, userId: session?.userId, outcome: 'ok' });
      clearSessionCookie(req, res);
      sendJson(res, 200, { ok: true }, req);
      return;
    }

    const csrfPublicCheck = verifyCsrfAndOrigin(req);
    if (!csrfPublicCheck.ok) {
      sendJson(res, csrfPublicCheck.status, { error: csrfPublicCheck.error }, req);
      return;
    }

    if (action === 'google') {
      const credential = typeof body.credential === 'string' ? body.credential : '';
      const colorMode = body.colorMode === 'light' ? 'light' : 'dark';
      const result = await authenticateWithGoogle({ credential, colorMode, ip });
      if (!result.ok) {
        if (result.retryAfterSec) {
          res.setHeader('Retry-After', String(result.retryAfterSec));
        }
        sendJson(res, result.status, { error: result.error }, req);
        return;
      }
      const prevCookieToken = getSessionCookieToken(req);
      const { rawToken, csrfToken } = await issueSessionToken(result.account.id, prevCookieToken);
      setSessionCookie(req, res, rawToken);
      sendJson(
        res,
        200,
        {
          authenticated: true,
          csrfToken,
          account: sanitizeAccountPublic(result.account),
        },
        req
      );
      return;
    }

    if (action === 'verify_email') {
      const token = typeof body.token === 'string' ? body.token : '';
      const result = await confirmEmailByToken(token, ip);
      if (!result.ok) {
        sendJson(res, result.status, { error: result.error }, req);
        return;
      }
      const prevCookieToken = getSessionCookieToken(req);
      const { rawToken, csrfToken } = await issueSessionToken(result.account.id, prevCookieToken);
      setSessionCookie(req, res, rawToken);
      sendJson(
        res,
        200,
        {
          verified: true,
          authenticated: true,
          csrfToken,
          account: sanitizeAccountPublic(result.account),
        },
        req
      );
      return;
    }

    if (action === 'resend_verification') {
      const email = typeof body.email === 'string' ? body.email : '';
      const origin = getPublicOrigin(req);
      const result = await resendVerificationForEmail({ email, origin, ip });
      if (!result.ok) {
        if (result.retryAfterSec) {
          res.setHeader('Retry-After', String(result.retryAfterSec));
        }
        sendJson(res, result.status, { error: result.error }, req);
        return;
      }
      sendJson(
        res,
        200,
        {
          ok: true,
          deliveryMode: result.deliveryMode,
          ...(result.previewVerifyUrl ? { previewVerifyUrl: result.previewVerifyUrl } : {}),
          message: result.message,
        },
        req
      );
      return;
    }

    if (action === 'request_password_reset') {
      const email = typeof body.email === 'string' ? body.email : '';
      const origin = getPublicOrigin(req);
      const result = await requestPasswordReset({ email, origin, ip });
      if (!result.ok) {
        if (result.retryAfterSec) {
          res.setHeader('Retry-After', String(result.retryAfterSec));
        }
        sendJson(res, result.status, { error: result.error }, req);
        return;
      }
      sendJson(res, 200, { ok: true, message: result.message }, req);
      return;
    }

    if (action === 'reset_password') {
      const token = typeof body.token === 'string' ? body.token : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      const result = await resetPasswordWithToken({ token, newPassword, ip });
      if (!result.ok) {
        sendJson(res, result.status, { error: result.error }, req);
        return;
      }
      clearSessionCookie(req, res);
      sendJson(
        res,
        200,
        {
          ok: true,
          message: 'Password updated. Please sign in with your new password.',
        },
        req
      );
      return;
    }

    const email = typeof body.email === 'string' ? body.email : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const name = typeof body.name === 'string' ? body.name : '';

    if (action === 'register') {
      const colorMode = body.colorMode === 'light' ? 'light' : 'dark';
      const origin = getPublicOrigin(req);
      const result = await registerAccount({ email, password, name, colorMode, origin, ip });
      if (!result.ok) {
        if (result.retryAfterSec) {
          res.setHeader('Retry-After', String(result.retryAfterSec));
        }
        sendJson(res, result.status, { error: result.error }, req);
        return;
      }
      sendJson(
        res,
        201,
        {
          verificationRequired: true,
          deliveryMode: result.deliveryMode,
          email: email.trim().toLowerCase(),
          ...(result.previewVerifyUrl ? { previewVerifyUrl: result.previewVerifyUrl } : {}),
          message: result.message,
        },
        req
      );
      return;
    }

    const challengeId = typeof body.challengeId === 'string' ? body.challengeId : undefined;
    const challengeAnswer =
      typeof body.challengeAnswer === 'string' ? body.challengeAnswer : undefined;
    const result = await authenticateWithEmail({
      email,
      password,
      ip,
      challengeId,
      challengeAnswer,
    });
    if (!result.ok) {
      if (result.retryAfterSec) {
        res.setHeader('Retry-After', String(result.retryAfterSec));
      }
      sendJson(
        res,
        result.status,
        {
          error: result.error,
          ...(result.challenge ? { challenge: result.challenge } : {}),
        },
        req
      );
      return;
    }

    const prevCookieToken = getSessionCookieToken(req);
    const { rawToken, csrfToken } = await issueSessionToken(result.account.id, prevCookieToken);
    setSessionCookie(req, res, rawToken);
    sendJson(
      res,
      200,
      {
        authenticated: true,
        csrfToken,
        account: sanitizeAccountPublic(result.account),
      },
      req
    );
    return;
  }

  sendJson(res, 405, { error: 'Method not allowed.' }, req);
}
