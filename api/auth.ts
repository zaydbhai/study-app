import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  authenticateWithEmail,
  confirmEmailByToken,
  extractBearerUser,
  getPublicOrigin,
  issueSessionToken,
  readJsonBody,
  registerAccount,
  resendVerificationForEmail,
  sanitizeAccountPublic,
  sendJson,
  sha256Hex,
} from '../lib/server/auth';
import { readStore, withStoreLock, writeStore } from '../lib/server/store';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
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

    const session = await extractBearerUser(req);
    if (!session) {
      sendJson(res, 200, { authenticated: false });
      return;
    }
    const store = await readStore();
    const account = store.accountsById[session.userId];
    if (!account) {
      sendJson(res, 200, { authenticated: false });
      return;
    }
    sendJson(res, 200, {
      authenticated: true,
      account: sanitizeAccountPublic(account),
    });
    return;
  }

  if (req.method === 'POST') {
    const body = await readJsonBody(req);
    const action = typeof body.action === 'string' ? body.action : 'login';

    if (action === 'logout') {
      const authHeader = req.headers['authorization'];
      const headerValue = Array.isArray(authHeader) ? authHeader[0] : authHeader;
      if (headerValue && headerValue.startsWith('Bearer ')) {
        const hash = sha256Hex(headerValue.slice('Bearer '.length).trim());
        await withStoreLock(async () => {
          const store = await readStore();
          if (store.sessionsByHash && store.sessionsByHash[hash]) {
            delete store.sessionsByHash[hash];
            await writeStore(store);
          }
        });
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    if (action === 'verify_email') {
      const token = typeof body.token === 'string' ? body.token : '';
      const result = await confirmEmailByToken(token);
      if (!result.ok) {
        sendJson(res, result.status, { error: result.error });
        return;
      }
      const sessionToken = await issueSessionToken(result.account.id);
      sendJson(res, 200, {
        verified: true,
        token: sessionToken,
        account: sanitizeAccountPublic(result.account),
      });
      return;
    }

    if (action === 'resend_verification') {
      const email = typeof body.email === 'string' ? body.email : '';
      const origin = getPublicOrigin(req);
      const result = await resendVerificationForEmail({ email, origin });
      if (!result.ok) {
        sendJson(res, result.status, { error: result.error });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        email: result.email,
        deliveryMode: result.deliveryMode,
        ...(result.previewVerifyUrl ? { previewVerifyUrl: result.previewVerifyUrl } : {}),
        message:
          result.deliveryMode === 'email'
            ? `A fresh confirmation email has been sent to ${result.email}.`
            : 'Email provider is not configured on this server yet. Use the confirmation button below.',
      });
      return;
    }

    const email = typeof body.email === 'string' ? body.email : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const name = typeof body.name === 'string' ? body.name : '';

    if (action === 'register') {
      const colorMode = body.colorMode === 'light' ? 'light' : 'dark';
      const origin = getPublicOrigin(req);
      const result = await registerAccount({ email, password, name, colorMode, origin });
      if (!result.ok) {
        sendJson(res, result.status, { error: result.error });
        return;
      }
      sendJson(res, 201, {
        verificationRequired: true,
        deliveryMode: result.deliveryMode,
        email: result.account.email,
        ...(result.previewVerifyUrl ? { previewVerifyUrl: result.previewVerifyUrl } : {}),
        message:
          result.deliveryMode === 'email'
            ? `Verification email sent to ${result.account.email}. Click the button inside your email to activate your account.`
            : 'Account created. Configure your server email settings to send inbox emails, or click Confirm Email Address below.',
      });
      return;
    }

    const result = await authenticateWithEmail({ email, password });
    if (!result.ok) {
      sendJson(res, result.status, {
        error: result.error,
        ...(result.needsVerification
          ? { needsVerification: true, email: result.email }
          : {}),
      });
      return;
    }

    const token = await issueSessionToken(result.account.id);
    sendJson(res, 200, {
      token,
      account: sanitizeAccountPublic(result.account),
    });
    return;
  }

  sendJson(res, 405, { error: 'Method not allowed.' });
}
