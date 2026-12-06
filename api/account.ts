import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  clearSessionCookie,
  dispatchVerificationEmailForAccount,
  extractAuthenticatedUser,
  getClientIp,
  getPublicOrigin,
  hashPassword,
  issueSessionToken,
  logSecurityEvent,
  normalizeEmail,
  readJsonBody,
  revokeUserSessions,
  sanitizeAccountPublic,
  sanitizePreferences,
  sendJson,
  setSessionCookie,
  validateNewPassword,
  verifyCsrfAndOrigin,
  verifyPasswordHash,
} from '../lib/server/auth';
import { clearUserData, readStore, withStoreLock, writeStore } from '../lib/server/store';

const ALLOWED_SUBJECT_CODES = new Set(['9701', '9702', '9709', '9608', '9618']);

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  const session = await extractAuthenticatedUser(req);
  if (!session) {
    sendJson(res, 401, { error: 'Authentication required.' }, req);
    return;
  }

  const ip = getClientIp(req);

  if (req.method === 'GET') {
    const store = await readStore();
    const account = store.accountsById[session.userId];
    if (!account) {
      sendJson(res, 401, { error: 'Account not found.' }, req);
      return;
    }
    sendJson(res, 200, { account: sanitizeAccountPublic(account) }, req);
    return;
  }

  const csrfCheck = verifyCsrfAndOrigin(req, session);
  if (!csrfCheck.ok) {
    sendJson(res, csrfCheck.status, { error: csrfCheck.error }, req);
    return;
  }

  if (req.method === 'PATCH') {
    const body = await readJsonBody(req);
    const origin = getPublicOrigin(req);

    if (typeof body.newPassword === 'string' && body.newPassword.length > 0) {
      const pwCheck = await validateNewPassword(body.newPassword);
      if (!pwCheck.ok) {
        sendJson(res, 400, { error: pwCheck.error }, req);
        return;
      }
    }

    type PatchLockResult =
      | { ok: false; status: number; error: string }
      | {
          ok: true;
          pendingEmailTarget: string | null;
          passwordUpdated: boolean;
          accountRecord: { id: string; name: string; email: string };
          accountSnapshot: ReturnType<typeof sanitizeAccountPublic>;
        };

    const mutationResult: PatchLockResult = await withStoreLock(async (): Promise<PatchLockResult> => {
      const store = await readStore();
      const account = store.accountsById[session.userId];
      if (!account) {
        return { ok: false, error: 'Account not found.', status: 401 };
      }

      if (typeof body.name === 'string') {
        const cleanName = body.name.trim().slice(0, 80);
        if (cleanName.length < 2) {
          return { ok: false, error: 'Display name must be at least 2 characters.', status: 400 };
        }
        account.name = cleanName;
      }

      let pendingEmailTarget: string | null = null;
      if (typeof body.email === 'string') {
        const nextEmail = normalizeEmail(body.email);
        if (!nextEmail) {
          return { ok: false, error: 'Enter a valid email address.', status: 400 };
        }
        if (nextEmail !== account.email) {
          const existingId = store.emailToId[nextEmail];
          if (existingId && existingId !== account.id) {
            return { ok: false, error: 'That email address is already in use.', status: 409 };
          }
          account.pendingEmail = nextEmail;
          account.verificationSentAt = new Date().toISOString();
          pendingEmailTarget = nextEmail;
        } else {
          delete account.pendingEmail;
        }
      }

      if (typeof body.bio === 'string') {
        account.bio = body.bio.trim().slice(0, 280);
      }

      if (typeof body.examSessionLabel === 'string') {
        const label = body.examSessionLabel.trim().slice(0, 60);
        if (label) account.examSessionLabel = label;
      }

      if (typeof body.examTargetDate === 'string') {
        if (/^\d{4}-\d{2}-\d{2}$/.test(body.examTargetDate.trim())) {
          account.examTargetDate = body.examTargetDate.trim();
        }
      }

      if (Array.isArray(body.targetSubjects)) {
        const filtered = body.targetSubjects
          .filter((s): s is string => typeof s === 'string' && ALLOWED_SUBJECT_CODES.has(s))
          .slice(0, 6);
        if (filtered.length > 0) {
          account.targetSubjects = Array.from(new Set(filtered));
        }
      }

      if (body.preferences) {
        account.preferences = sanitizePreferences(body.preferences, account.preferences);
      }

      let passwordUpdated = false;
      if (typeof body.newPassword === 'string' && body.newPassword.length > 0) {
        if (account.passwordHash) {
          const currentPassword =
            typeof body.currentPassword === 'string' ? body.currentPassword : '';
          if (!verifyPasswordHash(currentPassword, account.passwordHash)) {
            return { ok: false, error: 'Current password is incorrect.', status: 403 };
          }
        }
        account.passwordHash = hashPassword(body.newPassword);
        const providers = new Set<'password' | 'google'>(account.authProviders || []);
        providers.add('password');
        if (account.googleSub) providers.add('google');
        account.authProviders = Array.from(providers);
        passwordUpdated = true;
      }

      store.accountsById[account.id] = account;
      await writeStore(store);

      return {
        ok: true,
        pendingEmailTarget,
        passwordUpdated,
        accountRecord: {
          id: account.id,
          name: account.name,
          email: account.email,
        },
        accountSnapshot: sanitizeAccountPublic(account),
      };
    });

    if (!mutationResult.ok) {
      sendJson(res, mutationResult.status, { error: mutationResult.error }, req);
      return;
    }

    const { pendingEmailTarget, passwordUpdated, accountRecord, accountSnapshot } = mutationResult;

    let rotatedCsrfToken: string | undefined;
    if (passwordUpdated) {
      await revokeUserSessions(accountRecord.id);
      const { rawToken, csrfToken } = await issueSessionToken(accountRecord.id);
      setSessionCookie(req, res, rawToken);
      rotatedCsrfToken = csrfToken;
      logSecurityEvent({
        event: 'password_changed',
        ip,
        userId: accountRecord.id,
        email: accountRecord.email,
        outcome: 'sessions_regenerated',
      });
    }

    if (pendingEmailTarget) {
      const delivery = await dispatchVerificationEmailForAccount({
        accountId: accountRecord.id,
        recipientName: accountRecord.name,
        targetEmail: pendingEmailTarget,
        origin,
        isEmailChange: true,
      });

      if (!delivery.ok) {
        sendJson(
          res,
          502,
          {
            error: delivery.error,
            account: accountSnapshot,
            ...(rotatedCsrfToken ? { csrfToken: rotatedCsrfToken } : {}),
          },
          req
        );
        return;
      }

      sendJson(
        res,
        200,
        {
          account: accountSnapshot,
          emailChangePending: true,
          deliveryMode: delivery.deliveryMode,
          ...(delivery.deliveryMode === 'preview'
            ? { previewVerifyUrl: delivery.previewVerifyUrl }
            : {}),
          ...(rotatedCsrfToken ? { csrfToken: rotatedCsrfToken } : {}),
        },
        req
      );
      return;
    }

    sendJson(
      res,
      200,
      {
        account: accountSnapshot,
        ...(rotatedCsrfToken ? { csrfToken: rotatedCsrfToken } : {}),
      },
      req
    );
    return;
  }

  if (req.method === 'POST') {
    const body = await readJsonBody(req);
    if (body.action === 'clear_data') {
      await clearUserData(session.userId);
      sendJson(res, 200, { ok: true }, req);
      return;
    }
    sendJson(res, 400, { error: 'Unsupported action.' }, req);
    return;
  }

  if (req.method === 'DELETE') {
    const body = await readJsonBody(req);
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmEmail = typeof body.confirmEmail === 'string' ? body.confirmEmail : '';

    const deleteOutcome = await withStoreLock(async () => {
      const store = await readStore();
      const account = store.accountsById[session.userId];
      if (!account) {
        return { error: 'Account not found.', status: 401 };
      }
      if (account.passwordHash) {
        if (!verifyPasswordHash(password, account.passwordHash)) {
          return {
            error: 'Password confirmation failed. Account was not deleted.',
            status: 403,
          };
        }
      } else {
        const normalizedConfirm = normalizeEmail(confirmEmail);
        if (!normalizedConfirm || normalizedConfirm !== account.email) {
          return {
            error: 'Type your exact account email to confirm permanent deletion.',
            status: 403,
          };
        }
      }
      delete store.emailToId[account.email];
      delete store.accountsById[account.id];
      delete store.userData[account.id];
      if (store.sessionsByHash) {
        for (const [hash, sess] of Object.entries(store.sessionsByHash)) {
          if (sess.userId === account.id) {
            delete store.sessionsByHash[hash];
          }
        }
      }
      await writeStore(store);
      logSecurityEvent({
        event: 'account_deleted',
        ip,
        email: account.email,
        userId: account.id,
        outcome: 'ok',
      });
      return null;
    });

    if (deleteOutcome) {
      sendJson(res, deleteOutcome.status, { error: deleteOutcome.error }, req);
      return;
    }

    clearSessionCookie(req, res);
    sendJson(res, 200, { deleted: true }, req);
    return;
  }

  sendJson(res, 405, { error: 'Method not allowed.' }, req);
}
