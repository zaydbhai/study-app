import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { sendVerificationEmail, type EmailDeliveryResult } from './email';
import {
  DEFAULT_PREFERENCES,
  readStore,
  withStoreLock,
  writeStore,
  type UserAccountRecord,
  type UserPreferences,
} from './store';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_HOST_REGEX = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;
const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 20 * 1000;

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || EPHEMERAL_FALLBACK_SECRET;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function normalizeEmail(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim().toLowerCase();
  if (!trimmed || trimmed.length > 160 || !EMAIL_REGEX.test(trimmed)) return null;
  return trimmed;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, stored: string): boolean {
  try {
    const [salt, expectedHex] = stored.split(':');
    if (!salt || !expectedHex) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function sanitizeAccountPublic(account: UserAccountRecord) {
  return {
    id: account.id,
    email: account.email,
    pendingEmail: account.pendingEmail || null,
    emailVerified: account.emailVerified !== false,
    name: account.name,
    createdAt: account.createdAt,
    bio: account.bio,
    examSessionLabel: account.examSessionLabel,
    examTargetDate: account.examTargetDate,
    targetSubjects: account.targetSubjects,
    preferences: account.preferences,
  };
}

export function getPublicOrigin(req: IncomingMessage): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // Fallback to request headers below
    }
  }

  const forwardedProto = req.headers['x-forwarded-proto'];
  const protoRaw = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto;
  const proto = protoRaw === 'http' || protoRaw === 'https' ? protoRaw : 'https';

  const forwardedHost = req.headers['x-forwarded-host'] || req.headers['host'];
  const hostRaw = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost;
  const host = typeof hostRaw === 'string' ? hostRaw.split(',')[0].trim() : '';

  if (host && SAFE_HOST_REGEX.test(host)) {
    const useProto =
      host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : proto;
    return `${useProto}://${host}`;
  }

  return 'http://localhost:3000';
}

export function issueEmailVerificationToken(
  userId: string,
  targetEmail: string,
  nonce: string
): string {
  const payload = {
    purpose: 'verify_email',
    uid: userId,
    email: targetEmail,
    nonce,
    exp: Date.now() + VERIFY_TOKEN_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyEmailVerificationToken(token: string | undefined): {
  userId: string;
  email: string;
  nonce: string;
} | null {
  if (!token || !token.includes('.')) return null;
  const [payloadB64, sig] = token.split('.');
  if (!payloadB64 || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      purpose?: string;
      uid?: string;
      email?: string;
      nonce?: string;
      exp?: number;
    };
    if (
      decoded.purpose !== 'verify_email' ||
      !decoded.uid ||
      !decoded.email ||
      !decoded.nonce ||
      !decoded.exp ||
      decoded.exp < Date.now()
    ) {
      return null;
    }
    return { userId: decoded.uid, email: decoded.email, nonce: decoded.nonce };
  } catch {
    return null;
  }
}

export async function dispatchVerificationEmailForAccount(params: {
  account: UserAccountRecord;
  targetEmail: string;
  origin: string;
  isEmailChange?: boolean;
}): Promise<EmailDeliveryResult> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = Date.now() + VERIFY_TOKEN_TTL_MS;

  await withStoreLock(async () => {
    const store = await readStore();
    const rec = store.accountsById[params.account.id];
    if (!rec) return;
    rec.verificationTokenHash = tokenHash;
    rec.verificationExpiresAt = expiresAt;
    store.accountsById[params.account.id] = rec;
    await writeStore(store);
  });

  const verifyUrl = `${params.origin}/?verify_token=${encodeURIComponent(rawToken)}`;
  return sendVerificationEmail({
    to: params.targetEmail,
    recipientName: params.account.name,
    verifyUrl,
    isEmailChange: params.isEmailChange,
  });
}

export async function registerAccount(params: {
  email: string;
  password: string;
  name: string;
  colorMode?: 'light' | 'dark';
  origin: string;
}): Promise<
  | {
      ok: true;
      account: UserAccountRecord;
      deliveryMode: 'email' | 'preview';
      previewVerifyUrl?: string;
    }
  | { ok: false; error: string; status: number }
> {
  const normalizedEmail = normalizeEmail(params.email);
  if (!normalizedEmail) {
    return { ok: false, error: 'Please enter a valid email address.', status: 400 };
  }

  const trimmedPassword = params.password;
  if (trimmedPassword.length < 6 || trimmedPassword.length > 128) {
    return { ok: false, error: 'Password must be between 6 and 128 characters.', status: 400 };
  }

  const cleanName = params.name.trim().slice(0, 80);
  if (cleanName.length < 2) {
    return { ok: false, error: 'Display name must be at least 2 characters.', status: 400 };
  }

  const colorMode = params.colorMode === 'light' ? 'light' : 'dark';
  const id = crypto.randomUUID();
  const nonce = crypto.randomBytes(16).toString('hex');

  const record: UserAccountRecord = {
    id,
    email: normalizedEmail,
    emailVerified: false,
    verificationNonce: nonce,
    verificationSentAt: new Date().toISOString(),
    name: cleanName,
    passwordHash: hashPassword(trimmedPassword),
    createdAt: new Date().toISOString(),
    bio: '',
    examSessionLabel: 'May/June 2027',
    examTargetDate: '2027-05-01',
    targetSubjects: ['9701', '9702', '9709', '9608'],
    preferences: { ...DEFAULT_PREFERENCES, colorMode },
  };

  const created = await withStoreLock(async () => {
    const store = await readStore();
    if (store.emailToId[normalizedEmail]) {
      return false;
    }
    store.accountsById[id] = record;
    store.emailToId[normalizedEmail] = id;
    store.userData[id] = {};
    await writeStore(store);
    return true;
  });

  if (!created) {
    return { ok: false, error: 'An account with this email already exists.', status: 409 };
  }

  const delivery = await dispatchVerificationEmailForAccount({
    account: record,
    targetEmail: normalizedEmail,
    origin: params.origin,
  });

  if (!delivery.ok) {
    await withStoreLock(async () => {
      const store = await readStore();
      delete store.emailToId[normalizedEmail];
      delete store.accountsById[id];
      delete store.userData[id];
      await writeStore(store);
    });
    return { ok: false, error: delivery.error, status: 502 };
  }

  return {
    ok: true,
    account: record,
    deliveryMode: delivery.deliveryMode,
    previewVerifyUrl: delivery.deliveryMode === 'preview' ? delivery.previewVerifyUrl : undefined,
  };
}

export async function confirmEmailByToken(
  token: string
): Promise<{ ok: true; account: UserAccountRecord } | { ok: false; error: string; status: number }> {
  const trimmed = token.trim();
  if (!trimmed) {
    return { ok: false, error: 'This verification link is invalid or has expired.', status: 400 };
  }

  const parsedLegacy = verifyEmailVerificationToken(trimmed);
  const candidateHash = sha256Hex(trimmed);

  return withStoreLock(async () => {
    const store = await readStore();
    let account: UserAccountRecord | undefined;
    let targetEmail: string | undefined;

    if (parsedLegacy) {
      account = store.accountsById[parsedLegacy.userId];
      targetEmail = parsedLegacy.email;
      if (account && account.verificationNonce !== parsedLegacy.nonce) {
        if (
          account.emailVerified === true &&
          account.email === parsedLegacy.email &&
          !account.pendingEmail
        ) {
          return { ok: true, account };
        }
        return {
          ok: false,
          error: 'This verification link has already been used or superseded by a newer link.',
          status: 400,
        };
      }
    } else {
      account = Object.values(store.accountsById).find((acc) => {
        if (!acc.verificationTokenHash) return false;
        const a = Buffer.from(acc.verificationTokenHash, 'utf8');
        const b = Buffer.from(candidateHash, 'utf8');
        return a.length === b.length && crypto.timingSafeEqual(a, b);
      });
      if (!account) {
        return { ok: false, error: 'This verification link is invalid or has expired.', status: 400 };
      }
      if (!account.verificationExpiresAt || account.verificationExpiresAt < Date.now()) {
        return { ok: false, error: 'This verification link has expired. Request a new one.', status: 400 };
      }
      targetEmail = account.pendingEmail || account.email;
    }

    if (!account || !targetEmail) {
      return { ok: false, error: 'Account no longer exists.', status: 404 };
    }

    if (account.pendingEmail && account.pendingEmail === targetEmail) {
      const collisionId = store.emailToId[targetEmail];
      if (collisionId && collisionId !== account.id) {
        return { ok: false, error: 'That email address was claimed by another account.', status: 409 };
      }
      delete store.emailToId[account.email];
      account.email = targetEmail;
      store.emailToId[targetEmail] = account.id;
      delete account.pendingEmail;
    } else if (account.email !== targetEmail) {
      return { ok: false, error: 'Verification link does not match this account email.', status: 400 };
    }

    account.emailVerified = true;
    delete account.verificationNonce;
    delete account.verificationTokenHash;
    delete account.verificationExpiresAt;
    delete account.verificationSentAt;
    store.accountsById[account.id] = account;
    await writeStore(store);

    return { ok: true, account };
  });
}

export async function resendVerificationForEmail(params: {
  email: string;
  origin: string;
}): Promise<
  | {
      ok: true;
      email: string;
      deliveryMode: 'email' | 'preview';
      previewVerifyUrl?: string;
    }
  | { ok: false; error: string; status: number }
> {
  const normalizedEmail = normalizeEmail(params.email);
  if (!normalizedEmail) {
    return { ok: false, error: 'Enter a valid email address.', status: 400 };
  }

  const prep = await withStoreLock(async () => {
    const store = await readStore();
    let userId = store.emailToId[normalizedEmail];
    let targetEmail = normalizedEmail;
    let isEmailChange = false;

    if (!userId) {
      const pendingMatch = Object.values(store.accountsById).find(
        (acc) => acc.pendingEmail === normalizedEmail
      );
      if (pendingMatch) {
        userId = pendingMatch.id;
        isEmailChange = true;
      }
    }

    if (!userId || !store.accountsById[userId]) {
      return { ok: false as const, error: 'No account found with that email.', status: 404 };
    }

    const account = store.accountsById[userId];
    if (account.emailVerified !== false && !account.pendingEmail) {
      return { ok: false as const, error: 'This email address is already verified.', status: 400 };
    }

    if (account.pendingEmail) {
      targetEmail = account.pendingEmail;
      isEmailChange = true;
    }

    if (account.verificationSentAt) {
      const elapsed = Date.now() - new Date(account.verificationSentAt).getTime();
      if (Number.isFinite(elapsed) && elapsed < RESEND_COOLDOWN_MS) {
        const waitSec = Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
        return {
          ok: false as const,
          error: `Please wait ${waitSec}s before requesting another verification email.`,
          status: 429,
        };
      }
    }

    account.verificationNonce = crypto.randomBytes(16).toString('hex');
    account.verificationSentAt = new Date().toISOString();
    store.accountsById[account.id] = account;
    await writeStore(store);

    return { ok: true as const, account, targetEmail, isEmailChange };
  });

  if (!prep.ok) return prep;

  const delivery = await dispatchVerificationEmailForAccount({
    account: prep.account,
    targetEmail: prep.targetEmail,
    origin: params.origin,
    isEmailChange: prep.isEmailChange,
  });

  if (!delivery.ok) {
    return { ok: false, error: delivery.error, status: 502 };
  }

  return {
    ok: true,
    email: prep.targetEmail,
    deliveryMode: delivery.deliveryMode,
    previewVerifyUrl: delivery.deliveryMode === 'preview' ? delivery.previewVerifyUrl : undefined,
  };
}

export async function authenticateWithEmail(params: {
  email: string;
  password: string;
}): Promise<
  | { ok: true; account: UserAccountRecord }
  | { ok: false; error: string; status: number; needsVerification?: boolean; email?: string }
> {
  const normalizedEmail = normalizeEmail(params.email);
  if (!normalizedEmail || !params.password) {
    return { ok: false, error: 'Enter both email and password.', status: 400 };
  }

  const store = await readStore();
  const userId = store.emailToId[normalizedEmail];
  if (!userId || !store.accountsById[userId]) {
    return { ok: false, error: 'Invalid email or password.', status: 401 };
  }

  const account = store.accountsById[userId];
  const valid = verifyPasswordHash(params.password, account.passwordHash);
  if (!valid) {
    return { ok: false, error: 'Invalid email or password.', status: 401 };
  }

  if (account.emailVerified === false) {
    return {
      ok: false,
      error: 'Please confirm your email address using the verification button sent to your inbox.',
      status: 403,
      needsVerification: true,
      email: account.email,
    };
  }

  return { ok: true, account };
}

export async function issueSessionToken(userId: string): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256Hex(rawToken);
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;

  await withStoreLock(async () => {
    const store = await readStore();
    const sessions = { ...(store.sessionsByHash || {}) };
    const now = Date.now();
    for (const [hash, sess] of Object.entries(sessions)) {
      if (!sess || sess.exp < now) {
        delete sessions[hash];
      }
    }
    sessions[tokenHash] = { userId, exp };
    store.sessionsByHash = sessions;
    await writeStore(store);
  });

  return rawToken;
}

export async function revokeUserSessions(userId: string, tokenToKeep?: string): Promise<void> {
  const keepHash = tokenToKeep ? sha256Hex(tokenToKeep) : null;
  await withStoreLock(async () => {
    const store = await readStore();
    if (!store.sessionsByHash) return;
    let changed = false;
    for (const [hash, sess] of Object.entries(store.sessionsByHash)) {
      if (sess.userId === userId && hash !== keepHash) {
        delete store.sessionsByHash[hash];
        changed = true;
      }
    }
    if (changed) {
      await writeStore(store);
    }
  });
}

export function verifyLegacyHmacSessionToken(token: string | undefined): { userId: string } | null {
  if (!token || !token.includes('.')) return null;
  const [payloadB64, sig] = token.split('.');
  if (!payloadB64 || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!decoded.uid || !decoded.exp || decoded.exp < Date.now()) {
      return null;
    }
    return { userId: decoded.uid };
  } catch {
    return null;
  }
}

export async function verifySessionToken(
  token: string | undefined
): Promise<{ userId: string } | null> {
  if (!token) return null;
  const trimmed = token.trim();
  if (!trimmed) return null;

  const tokenHash = sha256Hex(trimmed);
  const store = await readStore();
  const sess = store.sessionsByHash?.[tokenHash];
  if (sess && sess.userId && sess.exp >= Date.now() && store.accountsById[sess.userId]) {
    return { userId: sess.userId };
  }

  return verifyLegacyHmacSessionToken(trimmed);
}

export async function extractBearerUser(req: IncomingMessage): Promise<{ userId: string } | null> {
  const authHeader = req.headers['authorization'];
  const headerValue = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!headerValue || !headerValue.startsWith('Bearer ')) return null;
  const token = headerValue.slice('Bearer '.length).trim();
  return verifySessionToken(token);
}

export function sanitizePreferences(
  input: unknown,
  current: UserPreferences
): UserPreferences {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return current;
  const raw = input as Record<string, unknown>;
  const colorMode =
    raw.colorMode === 'dark' || raw.colorMode === 'light' ? raw.colorMode : current.colorMode;
  const accent =
    raw.accent === 'forest' ||
    raw.accent === 'cobalt' ||
    raw.accent === 'ochre' ||
    raw.accent === 'crimson' ||
    raw.accent === 'plum'
      ? raw.accent
      : current.accent;
  const density =
    raw.density === 'compact' || raw.density === 'comfortable' ? raw.density : current.density;
  const defaultTimerMinutes =
    typeof raw.defaultTimerMinutes === 'number' &&
    Number.isFinite(raw.defaultTimerMinutes) &&
    raw.defaultTimerMinutes >= 5 &&
    raw.defaultTimerMinutes <= 240
      ? Math.round(raw.defaultTimerMinutes)
      : current.defaultTimerMinutes;
  const timerAlert = typeof raw.timerAlert === 'boolean' ? raw.timerAlert : current.timerAlert;
  const soundEnabled =
    typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : current.soundEnabled ?? true;

  return { colorMode, accent, density, defaultTimerMinutes, timerAlert, soundEnabled };
}

export async function readJsonBody(
  req: IncomingMessage & { body?: unknown }
): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  if (chunks.length === 0) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}
