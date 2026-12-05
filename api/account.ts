import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  dispatchVerificationEmailForAccount,
  extractBearerUser,
  getPublicOrigin,
  hashPassword,
  normalizeEmail,
  readJsonBody,
  sanitizeAccountPublic,
  sanitizePreferences,
  sendJson,
  verifyPasswordHash,
} from '../lib/server/auth';
import { clearUserData, readStore, withStoreLock, writeStore } from '../lib/server/store';

const ALLOWED_SUBJECT_CODES = new Set(['9701', '9702', '9709', '9608', '9618']);

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  const session = await extractBearerUser(req);
  if (!session) {
    sendJson(res, 401, { error: 'Authentication required.' });
    return;
  }

  if (req.method === 'GET') {
    const store = await readStore();
    const account = store.accountsById[session.userId];
    if (!account) {
      sendJson(res, 401, { error: 'Account not found.' });
      return;
    }
    sendJson(res, 200, { account: sanitizeAccountPublic(account) });
    return;
  }

  if (req.method === 'PATCH') {
    const body = await readJsonBody(req);
    const origin = getPublicOrigin(req);

    let pendingEmailTarget: string | null = null;
    let updatedAccountSnapshot: ReturnType<typeof sanitizeAccountPublic> | null = null;
    let updatedAccountRecord: Parameters<typeof dispatchVerificationEmailForAccount>[0]['account'] | null =
      null;

    const mutationResult = await withStoreLock(async () => {
      const store = await readStore();
      const account = store.accountsById[session.userId];
      if (!account) {
        return { error: 'Account not found.', status: 401 };
      }

      if (typeof body.name === 'string') {
        const cleanName = body.name.trim().slice(0, 80);
        if (cleanName.length < 2) {
          return { error: 'Display name must be at least 2 characters.', status: 400 };
        }
        account.name = cleanName;
      }

      if (typeof body.email === 'string') {
        const nextEmail = normalizeEmail(body.email);
        if (!nextEmail) {
          return { error: 'Enter a valid email address.', status: 400 };
        }
        if (nextEmail !== account.email) {
          const existingId = store.emailToId[nextEmail];
          if (existingId && existingId !== account.id) {
            return { error: 'That email address is already in use.', status: 409 };
          }
          account.pendingEmail = nextEmail;
          account.verificationNonce = crypto.randomBytes(16).toString('hex');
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

      if (typeof body.newPassword === 'string' && body.newPassword.length > 0) {
        const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
        if (!verifyPasswordHash(currentPassword, account.passwordHash)) {
          return { error: 'Current password is incorrect.', status: 403 };
        }
        if (body.newPassword.length < 6 || body.newPassword.length > 128) {
          return { error: 'New password must be 6–128 characters.', status: 400 };
        }
        account.passwordHash = hashPassword(body.newPassword);
      }

      store.accountsById[account.id] = account;
      await writeStore(store);

      updatedAccountRecord = { ...account };
      updatedAccountSnapshot = sanitizeAccountPublic(account);
      return null;
    });

    if (mutationResult) {
      sendJson(res, mutationResult.status, { error: mutationResult.error });
      return;
    }

    if (pendingEmailTarget && updatedAccountRecord) {
      const delivery = await dispatchVerificationEmailForAccount({
        account: updatedAccountRecord,
        targetEmail: pendingEmailTarget,
        origin,
        isEmailChange: true,
      });

      if (!delivery.ok) {
        sendJson(res, 502, {
          error: delivery.error,
          account: updatedAccountSnapshot,
        });
        return;
      }

      sendJson(res, 200, {
        account: updatedAccountSnapshot,
        emailChangePending: true,
        deliveryMode: delivery.deliveryMode,
        ...(delivery.deliveryMode === 'preview'
          ? { previewVerifyUrl: delivery.previewVerifyUrl }
          : {}),
      });
      return;
    }

    sendJson(res, 200, { account: updatedAccountSnapshot });
    return;
  }

  if (req.method === 'POST') {
    const body = await readJsonBody(req);
    if (body.action === 'clear_data') {
      await clearUserData(session.userId);
      sendJson(res, 200, { ok: true });
      return;
    }
    sendJson(res, 400, { error: 'Unsupported action.' });
    return;
  }

  if (req.method === 'DELETE') {
    const body = await readJsonBody(req);
    const password = typeof body.password === 'string' ? body.password : '';

    const deleteOutcome = await withStoreLock(async () => {
      const store = await readStore();
      const account = store.accountsById[session.userId];
      if (!account) {
        return { error: 'Account not found.', status: 401 };
      }
      if (!verifyPasswordHash(password, account.passwordHash)) {
        return {
          error: 'Password confirmation failed. Account was not deleted.',
          status: 403,
        };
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
      return null;
    });

    if (deleteOutcome) {
      sendJson(res, deleteOutcome.status, { error: deleteOutcome.error });
      return;
    }

    sendJson(res, 200, { deleted: true });
    return;
  }

  sendJson(res, 405, { error: 'Method not allowed.' });
}
