import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  hasConfiguredEmailProvider,
  sendPasswordResetEmail,
  sendVerificationEmail,
  type EmailDeliveryResult,
} from './email';
import {
  DEFAULT_PREFERENCES,
  getStoreBaseDir,
  readStore,
  withStoreLock,
  writeStore,
  type RateLimitBucket,
  type UserAccountRecord,
  type UserPreferences,
} from './store';

export const SESSION_COOKIE_NAME = 'alevel_session';
const SESSION_TTL_SEC = 7 * 24 * 60 * 60;
const SESSION_TTL_MS = SESSION_TTL_SEC * 1000;
const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_IP_AUTH_REQUESTS = 25;
const MAX_EMAIL_ACTION_REQUESTS = 6;

const SAFE_HOST_REGEX = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;
const EMAIL_LOCAL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const EMAIL_DOMAIN_REGEX =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

// Constant valid-format scrypt hash used for constant-time dummy checks on unknown emails
const DUMMY_PASSWORD_HASH =
  'a1b2c3d4e5f60718293a4b5c6d7e8f90:' + '0123456789abcdef'.repeat(8);

const COMMON_BREACHED_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'qwertyui',
  'letmein1',
  'welcome1',
  'admin123',
  'iloveyou',
  'passw0rd',
  '11111111',
  '00000000',
  'abc12345',
  'zaq12wsx',
  'dragon12',
  'trustno1',
  'football',
]);

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function normalizeEmail(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  if (/[\r\n\0]/.test(input)) return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 254) return null;
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0 || atIndex !== trimmed.lastIndexOf('@')) return null;

  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1).toLowerCase();

  if (local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return null;
  }
  if (!EMAIL_LOCAL_REGEX.test(local) || !EMAIL_DOMAIN_REGEX.test(domain)) {
    return null;
  }

  return `${local.toLowerCase()}@${domain}`;
}

function maskEmail(email: string): string {
  const idx = email.indexOf('@');
  if (idx <= 1) return '***';
  return `${email.slice(0, 2)}***${email.slice(idx)}`;
}

export function getClientIp(req: IncomingMessage): string {
  const xff = req.headers['x-forwarded-for'];
  const raw = Array.isArray(xff) ? xff[0] : xff;
  if (typeof raw === 'string' && raw.trim()) {
    return raw.split(',')[0].trim().slice(0, 64);
  }
  return req.socket?.remoteAddress?.slice(0, 64) || 'unknown';
}

export function logSecurityEvent(params: {
  event: string;
  ip?: string;
  email?: string;
  userId?: string;
  outcome?: string;
}): void {
  try {
    const dir = getStoreBaseDir();
    const logPath = path.join(dir, 'security-events.log');
    const entry = {
      ts: new Date().toISOString(),
      event: params.event,
      outcome: params.outcome || 'ok',
      ip: params.ip ? sha256Hex(params.ip).slice(0, 12) : undefined,
      email: params.email ? maskEmail(params.email) : undefined,
      userId: params.userId || undefined,
    };
    fs.appendFileSync(logPath, JSON.stringify(entry) + '\n', 'utf8');
  } catch {
    // Ignore log write errors on read-only paths
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, stored: string): boolean {
  try {
    const [salt, expectedHex] = stored.split(':');
    if (!salt || !expectedHex) return false;
    const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export async function validateNewPassword(
  password: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (password.length < 8 || password.length > 128) {
    return { ok: false, error: 'Password must be between 8 and 128 characters.' };
  }
  if (COMMON_BREACHED_PASSWORDS.has(password.toLowerCase().trim())) {
    return {
      ok: false,
      error: 'This password has appeared in known data breaches. Choose a different password.',
    };
  }

  try {
    const sha1Hex = crypto.createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
    const prefix = sha1Hex.slice(0, 5);
    const suffix = sha1Hex.slice(5);
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true' },
      signal: AbortSignal.timeout(2000),
    });
    if (res.ok) {
      const body = await res.text();
      for (const line of body.split('\n')) {
        const [hashSuffix, countStr] = line.trim().split(':');
        if (hashSuffix === suffix && Number(countStr) > 0) {
          return {
            ok: false,
            error:
              'This password appeared in a known data breach. Please choose a different password.',
          };
        }
      }
    }
  } catch {
    // Fail open cleanly if external HIBP API is unreachable
  }

  return { ok: true };
}

export function sanitizeAccountPublic(account: UserAccountRecord) {
  return {
    id: account.id,
    email: account.email,
    pendingEmail: account.pendingEmail || null,
    emailVerified: account.emailVerified === true,
    name: account.name,
    createdAt: account.createdAt,
    bio: account.bio,
    examSessionLabel: account.examSessionLabel,
    examTargetDate: account.examTargetDate,
    targetSubjects: account.targetSubjects,
    preferences: account.preferences,
    hasPassword: Boolean(account.passwordHash),
    googleConnected: Boolean(account.googleSub),
  };
}

export function getGoogleClientId(): string {
  return (
    process.env.GOOGLE_CLIENT_ID?.trim() ||
    process.env.VITE_GOOGLE_CLIENT_ID?.trim() ||
    ''
  );
}

export function isHttpsRequest(req: IncomingMessage): boolean {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const protoRaw = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto;
  if (protoRaw === 'https') return true;
  if ((req.socket as { encrypted?: boolean } | undefined)?.encrypted === true) return true;
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl.startsWith('https://')) return true;
  return false;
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

  const forwardedHost = req.headers['x-forwarded-host'] || req.headers['host'];
  const hostRaw = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost;
  const host = typeof hostRaw === 'string' ? hostRaw.split(',')[0].trim() : '';

  if (host && SAFE_HOST_REGEX.test(host)) {
    const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
    const useProto = isLocal ? (isHttpsRequest(req) ? 'https' : 'http') : 'https';
    return `${useProto}://${host}`;
  }

  return 'http://localhost:3000';
}

export function parseCookies(req: IncomingMessage): Record<string, string> {
  const rawHeader = req.headers['cookie'];
  const cookieStr = Array.isArray(rawHeader) ? rawHeader.join('; ') : rawHeader || '';
  const out: Record<string, string> = {};
  for (const part of cookieStr.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function getSessionCookieToken(req: IncomingMessage): string | null {
  const cookies = parseCookies(req);
  const fromCookie = cookies[SESSION_COOKIE_NAME];
  if (fromCookie && fromCookie.trim()) {
    return fromCookie.trim();
  }
  return null;
}

function buildCookieString(req: IncomingMessage, value: string, maxAgeSec: number): string {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function setSessionCookie(
  req: IncomingMessage,
  res: ServerResponse,
  rawToken: string
): void {
  const existing = res.getHeader('Set-Cookie');
  const next = buildCookieString(req, rawToken, SESSION_TTL_SEC);
  if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, next]);
  } else if (typeof existing === 'string' && existing) {
    res.setHeader('Set-Cookie', [existing, next]);
  } else {
    res.setHeader('Set-Cookie', next);
  }
}

export function clearSessionCookie(req: IncomingMessage, res: ServerResponse): void {
  const next = buildCookieString(req, '', 0);
  res.setHeader('Set-Cookie', next);
}

export function verifyCsrfAndOrigin(
  req: IncomingMessage,
  session?: { csrfSecret?: string } | null
): { ok: true } | { ok: false; status: number; error: string } {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { ok: true };
  }

  const forwardedHost = req.headers['x-forwarded-host'] || req.headers['host'];
  const expectedHostRaw = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost;
  const expectedHost =
    typeof expectedHostRaw === 'string' ? expectedHostRaw.split(',')[0].trim().toLowerCase() : '';

  const originHeader = req.headers['origin'];
  const refererHeader = req.headers['referer'];
  const checkUrl =
    (typeof originHeader === 'string' && originHeader) ||
    (typeof refererHeader === 'string' && refererHeader) ||
    '';

  if (checkUrl && expectedHost) {
    try {
      const parsed = new URL(checkUrl);
      if (parsed.host.toLowerCase() !== expectedHost) {
        return { ok: false, status: 403, error: 'Cross-origin request rejected.' };
      }
    } catch {
      return { ok: false, status: 403, error: 'Invalid request origin.' };
    }
  }

  const xrw = req.headers['x-requested-with'];
  if (xrw !== 'XMLHttpRequest') {
    return { ok: false, status: 403, error: 'Missing required security header.' };
  }

  if (session?.csrfSecret) {
    const provided = req.headers['x-csrf-token'];
    const csrfVal = Array.isArray(provided) ? provided[0] : provided;
    if (typeof csrfVal !== 'string' || !timingSafeEqualStr(csrfVal, session.csrfSecret)) {
      return { ok: false, status: 403, error: 'Invalid or expired security token. Refresh and retry.' };
    }
  }

  return { ok: true };
}

function pruneBuckets(
  buckets: Record<string, RateLimitBucket> | undefined,
  now: number
): Record<string, RateLimitBucket> {
  const out: Record<string, RateLimitBucket> = {};
  if (!buckets) return out;
  for (const [k, b] of Object.entries(buckets)) {
    if (!b || (now - b.windowStart > 2 * 60 * 60 * 1000 && b.lockedUntil < now)) {
      continue;
    }
    out[k] = b;
  }
  return out;
}

async function createStepUpChallengeLocked(
  store: Awaited<ReturnType<typeof readStore>>,
  now: number
): Promise<{ id: string; prompt: string }> {
  const a = crypto.randomInt(4, 18);
  const b = crypto.randomInt(3, 15);
  const id = crypto.randomBytes(16).toString('base64url');
  const challenges = { ...(store.challenges || {}) };
  for (const [k, rec] of Object.entries(challenges)) {
    if (!rec || rec.exp < now) delete challenges[k];
  }
  challenges[id] = {
    answerHash: sha256Hex(String(a + b)),
    exp: now + CHALLENGE_TTL_MS,
  };
  store.challenges = challenges;
  return { id, prompt: `Verify you are human: what is ${a} + ${b}?` };
}

export async function checkActionRateLimit(params: {
  action: 'register' | 'resend_verification' | 'request_password_reset';
  ip: string;
  email: string;
}): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const now = Date.now();
  const ipKey = `act_ip:${sha256Hex(params.ip)}`;
  const emailKey = `act_em:${params.action}:${sha256Hex(params.email)}`;

  return withStoreLock(async () => {
    const store = await readStore();
    const rateLimits = pruneBuckets(store.rateLimits, now);

    const ipBucket = rateLimits[ipKey] || {
      count: 0,
      windowStart: now,
      failures: 0,
      lockedUntil: 0,
    };
    if (now - ipBucket.windowStart > RATE_WINDOW_MS) {
      ipBucket.count = 0;
      ipBucket.windowStart = now;
    }

    const emailBucket = rateLimits[emailKey] || {
      count: 0,
      windowStart: now,
      failures: 0,
      lockedUntil: 0,
      lastSentAt: 0,
    };
    if (now - emailBucket.windowStart > 60 * 60 * 1000) {
      emailBucket.count = 0;
      emailBucket.windowStart = now;
    }

    if (ipBucket.count >= MAX_IP_AUTH_REQUESTS) {
      const waitSec = Math.max(
        1,
        Math.ceil((RATE_WINDOW_MS - (now - ipBucket.windowStart)) / 1000)
      );
      return { ok: false, retryAfterSec: waitSec };
    }

    if (emailBucket.lastSentAt && now - emailBucket.lastSentAt < RESEND_COOLDOWN_MS) {
      const waitSec = Math.max(
        1,
        Math.ceil((RESEND_COOLDOWN_MS - (now - emailBucket.lastSentAt)) / 1000)
      );
      return { ok: false, retryAfterSec: waitSec };
    }

    if (emailBucket.count >= MAX_EMAIL_ACTION_REQUESTS) {
      const waitSec = Math.max(
        1,
        Math.ceil((60 * 60 * 1000 - (now - emailBucket.windowStart)) / 1000)
      );
      return { ok: false, retryAfterSec: waitSec };
    }

    ipBucket.count += 1;
    emailBucket.count += 1;
    emailBucket.lastSentAt = now;
    rateLimits[ipKey] = ipBucket;
    rateLimits[emailKey] = emailBucket;
    store.rateLimits = rateLimits;
    await writeStore(store);
    return { ok: true };
  });
}

export async function dispatchVerificationEmailForAccount(params: {
  accountId: string;
  recipientName: string;
  targetEmail: string;
  origin: string;
  isEmailChange?: boolean;
}): Promise<EmailDeliveryResult> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = Date.now() + VERIFY_TOKEN_TTL_MS;

  await withStoreLock(async () => {
    const store = await readStore();
    const rec = store.accountsById[params.accountId];
    if (!rec) return;
    rec.verificationTokenHash = tokenHash;
    rec.verificationExpiresAt = expiresAt;
    rec.verificationSentAt = new Date().toISOString();
    delete rec.verificationNonce;
    store.accountsById[params.accountId] = rec;
    await writeStore(store);
  });

  const verifyUrl = `${params.origin}/?verify_token=${encodeURIComponent(rawToken)}`;
  return sendVerificationEmail({
    to: params.targetEmail,
    recipientName: params.recipientName,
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
  ip: string;
}): Promise<
  | {
      ok: true;
      deliveryMode: 'email' | 'preview';
      previewVerifyUrl?: string;
      message: string;
    }
  | { ok: false; error: string; status: number; retryAfterSec?: number }
> {
  const normalizedEmail = normalizeEmail(params.email);
  if (!normalizedEmail) {
    return { ok: false, error: 'Please enter a valid email address.', status: 400 };
  }

  const cleanName = params.name.trim().slice(0, 80);
  if (cleanName.length < 2) {
    return { ok: false, error: 'Display name must be at least 2 characters.', status: 400 };
  }

  const pwCheck = await validateNewPassword(params.password);
  if (!pwCheck.ok) {
    return { ok: false, error: pwCheck.error, status: 400 };
  }

  const rate = await checkActionRateLimit({
    action: 'register',
    ip: params.ip,
    email: normalizedEmail,
  });
  if (!rate.ok) {
    logSecurityEvent({
      event: 'register_rate_limited',
      ip: params.ip,
      email: normalizedEmail,
      outcome: 'blocked',
    });
    return {
      ok: false,
      error: `Too many requests. Please wait ${rate.retryAfterSec}s before trying again.`,
      status: 429,
      retryAfterSec: rate.retryAfterSec,
    };
  }

  const colorMode = params.colorMode === 'light' ? 'light' : 'dark';
  const id = crypto.randomUUID();
  const passwordHash = hashPassword(params.password);

  const record: UserAccountRecord = {
    id,
    email: normalizedEmail,
    emailVerified: false,
    verificationSentAt: new Date().toISOString(),
    name: cleanName,
    passwordHash,
    authProviders: ['password'],
    createdAt: new Date().toISOString(),
    bio: '',
    examSessionLabel: 'May/June 2027',
    examTargetDate: '2027-05-01',
    targetSubjects: ['9701', '9702', '9709', '9608'],
    preferences: { ...DEFAULT_PREFERENCES, colorMode },
  };

  const existingOrCreated = await withStoreLock(async () => {
    const store = await readStore();
    const existingId = store.emailToId[normalizedEmail];
    if (existingId && store.accountsById[existingId]) {
      return { created: false as const, existing: store.accountsById[existingId] };
    }
    store.accountsById[id] = record;
    store.emailToId[normalizedEmail] = id;
    store.userData[id] = {};
    await writeStore(store);
    return { created: true as const };
  });

  // Generic non-enumerating response for already-registered addresses
  if (!existingOrCreated.created) {
    logSecurityEvent({
      event: 'register_existing_email',
      ip: params.ip,
      email: normalizedEmail,
      outcome: 'generic_response',
    });
    if (existingOrCreated.existing.emailVerified === false && hasConfiguredEmailProvider()) {
      await dispatchVerificationEmailForAccount({
        accountId: existingOrCreated.existing.id,
        recipientName: existingOrCreated.existing.name,
        targetEmail: existingOrCreated.existing.email,
        origin: params.origin,
      }).catch(() => undefined);
    }
    return {
      ok: true,
      deliveryMode: 'email',
      message:
        'Check your email — if this address is eligible, a confirmation link has been sent.',
    };
  }

  const delivery = await dispatchVerificationEmailForAccount({
    accountId: id,
    recipientName: cleanName,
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

  logSecurityEvent({
    event: 'register_created',
    ip: params.ip,
    email: normalizedEmail,
    userId: id,
    outcome: delivery.deliveryMode,
  });

  return {
    ok: true,
    deliveryMode: delivery.deliveryMode,
    previewVerifyUrl: delivery.deliveryMode === 'preview' ? delivery.previewVerifyUrl : undefined,
    message:
      delivery.deliveryMode === 'email'
        ? 'Check your email — if this address is eligible, a confirmation link has been sent.'
        : 'Account created. Configure your email provider to send inbox emails, or click Confirm Email Address below.',
  };
}

export async function confirmEmailByToken(
  token: string,
  ip: string
): Promise<{ ok: true; account: UserAccountRecord } | { ok: false; error: string; status: number }> {
  const trimmed = token.trim();
  if (!trimmed || trimmed.length < 16) {
    logSecurityEvent({ event: 'verify_email_failed', ip, outcome: 'malformed' });
    return { ok: false, error: 'This verification link is invalid or has expired.', status: 400 };
  }

  const candidateHash = sha256Hex(trimmed);

  return withStoreLock(async () => {
    const store = await readStore();
    const account = Object.values(store.accountsById).find(
      (acc) => acc.verificationTokenHash && timingSafeEqualStr(acc.verificationTokenHash, candidateHash)
    );

    if (!account) {
      logSecurityEvent({ event: 'verify_email_failed', ip, outcome: 'invalid_token' });
      return { ok: false, error: 'This verification link is invalid or has expired.', status: 400 };
    }

    if (!account.verificationExpiresAt || account.verificationExpiresAt < Date.now()) {
      delete account.verificationTokenHash;
      delete account.verificationExpiresAt;
      store.accountsById[account.id] = account;
      await writeStore(store);
      logSecurityEvent({
        event: 'verify_email_failed',
        ip,
        userId: account.id,
        outcome: 'expired',
      });
      return {
        ok: false,
        error: 'This verification link has expired. Request a new one.',
        status: 400,
      };
    }

    const targetEmail = account.pendingEmail || account.email;
    if (account.pendingEmail && account.pendingEmail === targetEmail) {
      const collisionId = store.emailToId[targetEmail];
      if (collisionId && collisionId !== account.id) {
        return {
          ok: false,
          error: 'That email address was claimed by another account.',
          status: 409,
        };
      }
      delete store.emailToId[account.email];
      account.email = targetEmail;
      store.emailToId[targetEmail] = account.id;
      delete account.pendingEmail;
    }

    account.emailVerified = true;
    delete account.verificationNonce;
    delete account.verificationTokenHash;
    delete account.verificationExpiresAt;
    delete account.verificationSentAt;
    store.accountsById[account.id] = account;
    await writeStore(store);

    logSecurityEvent({
      event: 'verify_email_success',
      ip,
      email: account.email,
      userId: account.id,
      outcome: 'verified',
    });

    return { ok: true, account };
  });
}

export async function resendVerificationForEmail(params: {
  email: string;
  origin: string;
  ip: string;
}): Promise<
  | {
      ok: true;
      deliveryMode: 'email' | 'preview';
      previewVerifyUrl?: string;
      message: string;
    }
  | { ok: false; error: string; status: number; retryAfterSec?: number }
> {
  const normalizedEmail = normalizeEmail(params.email);
  if (!normalizedEmail) {
    return { ok: false, error: 'Enter a valid email address.', status: 400 };
  }

  const rate = await checkActionRateLimit({
    action: 'resend_verification',
    ip: params.ip,
    email: normalizedEmail,
  });
  if (!rate.ok) {
    return {
      ok: false,
      error: `Please wait ${rate.retryAfterSec}s before requesting another verification email.`,
      status: 429,
      retryAfterSec: rate.retryAfterSec,
    };
  }

  const lookup = await withStoreLock(async () => {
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
      return null;
    }

    const account = store.accountsById[userId];
    if (account.emailVerified === true && !account.pendingEmail) {
      return null;
    }

    if (account.pendingEmail) {
      targetEmail = account.pendingEmail;
      isEmailChange = true;
    }

    return { account, targetEmail, isEmailChange };
  });

  if (!lookup) {
    logSecurityEvent({
      event: 'resend_verification_noop',
      ip: params.ip,
      email: normalizedEmail,
      outcome: 'generic_response',
    });
    return {
      ok: true,
      deliveryMode: 'email',
      message:
        'If an unverified account matches that email, a confirmation link has been sent.',
    };
  }

  const delivery = await dispatchVerificationEmailForAccount({
    accountId: lookup.account.id,
    recipientName: lookup.account.name,
    targetEmail: lookup.targetEmail,
    origin: params.origin,
    isEmailChange: lookup.isEmailChange,
  });

  if (!delivery.ok) {
    return { ok: false, error: delivery.error, status: 502 };
  }

  return {
    ok: true,
    deliveryMode: delivery.deliveryMode,
    previewVerifyUrl: delivery.deliveryMode === 'preview' ? delivery.previewVerifyUrl : undefined,
    message:
      delivery.deliveryMode === 'email'
        ? 'If an unverified account matches that email, a confirmation link has been sent.'
        : 'Verification link refreshed. Use the confirmation button below.',
  };
}

export async function requestPasswordReset(params: {
  email: string;
  origin: string;
  ip: string;
}): Promise<
  | { ok: true; message: string }
  | { ok: false; error: string; status: number; retryAfterSec?: number }
> {
  const normalizedEmail = normalizeEmail(params.email);
  if (!normalizedEmail) {
    return { ok: false, error: 'Enter a valid email address.', status: 400 };
  }

  const rate = await checkActionRateLimit({
    action: 'request_password_reset',
    ip: params.ip,
    email: normalizedEmail,
  });
  if (!rate.ok) {
    return {
      ok: false,
      error: `Please wait ${rate.retryAfterSec}s before requesting another reset link.`,
      status: 429,
      retryAfterSec: rate.retryAfterSec,
    };
  }

  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = Date.now() + RESET_TOKEN_TTL_MS;

  const targetAccount = await withStoreLock(async () => {
    const store = await readStore();
    const uid = store.emailToId[normalizedEmail];
    if (!uid || !store.accountsById[uid]) return null;
    const acc = store.accountsById[uid];
    if (acc.emailVerified !== true) return null;
    acc.resetTokenHash = tokenHash;
    acc.resetExpiresAt = expiresAt;
    acc.resetSentAt = new Date().toISOString();
    store.accountsById[uid] = acc;
    await writeStore(store);
    return acc;
  });

  if (targetAccount) {
    const resetUrl = `${params.origin}/?reset_token=${encodeURIComponent(rawToken)}`;
    const delivery = await sendPasswordResetEmail({
      to: targetAccount.email,
      recipientName: targetAccount.name,
      resetUrl,
    });
    logSecurityEvent({
      event: 'password_reset_requested',
      ip: params.ip,
      email: targetAccount.email,
      userId: targetAccount.id,
      outcome: delivery.ok ? delivery.deliveryMode : 'delivery_error',
    });
  } else {
    logSecurityEvent({
      event: 'password_reset_requested_unknown',
      ip: params.ip,
      email: normalizedEmail,
      outcome: 'generic_response',
    });
  }

  return {
    ok: true,
    message: 'If an account exists for that email, a password reset link has been sent.',
  };
}

export async function resetPasswordWithToken(params: {
  token: string;
  newPassword: string;
  ip: string;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const trimmed = params.token.trim();
  if (!trimmed || trimmed.length < 16) {
    return { ok: false, error: 'This password reset link is invalid or has expired.', status: 400 };
  }

  const pwCheck = await validateNewPassword(params.newPassword);
  if (!pwCheck.ok) {
    return { ok: false, error: pwCheck.error, status: 400 };
  }

  const candidateHash = sha256Hex(trimmed);
  const nextPasswordHash = hashPassword(params.newPassword);

  return withStoreLock(async () => {
    const store = await readStore();
    const account = Object.values(store.accountsById).find(
      (acc) => acc.resetTokenHash && timingSafeEqualStr(acc.resetTokenHash, candidateHash)
    );

    if (!account) {
      logSecurityEvent({ event: 'password_reset_failed', ip: params.ip, outcome: 'invalid_token' });
      return {
        ok: false,
        error: 'This password reset link is invalid or has expired.',
        status: 400,
      };
    }

    if (!account.resetExpiresAt || account.resetExpiresAt < Date.now()) {
      delete account.resetTokenHash;
      delete account.resetExpiresAt;
      delete account.resetSentAt;
      store.accountsById[account.id] = account;
      await writeStore(store);
      logSecurityEvent({
        event: 'password_reset_failed',
        ip: params.ip,
        userId: account.id,
        outcome: 'expired',
      });
      return {
        ok: false,
        error: 'This password reset link has expired. Request a new one.',
        status: 400,
      };
    }

    account.passwordHash = nextPasswordHash;
    delete account.resetTokenHash;
    delete account.resetExpiresAt;
    delete account.resetSentAt;
    store.accountsById[account.id] = account;

    if (store.sessionsByHash) {
      for (const [hash, sess] of Object.entries(store.sessionsByHash)) {
        if (sess.userId === account.id) {
          delete store.sessionsByHash[hash];
        }
      }
    }

    await writeStore(store);
    logSecurityEvent({
      event: 'password_reset_completed',
      ip: params.ip,
      email: account.email,
      userId: account.id,
      outcome: 'sessions_revoked',
    });

    return { ok: true };
  });
}

export async function authenticateWithEmail(params: {
  email: string;
  password: string;
  ip: string;
  challengeId?: string;
  challengeAnswer?: string;
}): Promise<
  | { ok: true; account: UserAccountRecord }
  | {
      ok: false;
      error: string;
      status: number;
      retryAfterSec?: number;
      challenge?: { id: string; prompt: string };
    }
> {
  const normalizedEmail = normalizeEmail(params.email);
  if (!normalizedEmail || !params.password) {
    return { ok: false, error: 'Enter both email and password.', status: 400 };
  }

  const now = Date.now();
  const ipKey = `login_ip:${sha256Hex(params.ip)}`;
  const emailKey = `login_em:${sha256Hex(normalizedEmail)}`;

  const preCheck = await withStoreLock(async () => {
    const store = await readStore();
    const rateLimits = pruneBuckets(store.rateLimits, now);
    const ipBucket = rateLimits[ipKey] || {
      count: 0,
      windowStart: now,
      failures: 0,
      lockedUntil: 0,
    };
    const emailBucket = rateLimits[emailKey] || {
      count: 0,
      windowStart: now,
      failures: 0,
      lockedUntil: 0,
    };

    if (now - ipBucket.windowStart > RATE_WINDOW_MS) {
      ipBucket.count = 0;
      ipBucket.windowStart = now;
    }
    if (now - emailBucket.windowStart > RATE_WINDOW_MS) {
      emailBucket.count = 0;
      emailBucket.windowStart = now;
    }

    const lockedUntil = Math.max(ipBucket.lockedUntil, emailBucket.lockedUntil);
    if (lockedUntil > now) {
      const waitSec = Math.max(1, Math.ceil((lockedUntil - now) / 1000));
      return {
        blocked: true as const,
        retryAfterSec: waitSec,
      };
    }

    const requiresChallenge = ipBucket.failures >= 3 || emailBucket.failures >= 3;
    if (requiresChallenge) {
      const ch = params.challengeId ? store.challenges?.[params.challengeId] : undefined;
      const ans = (params.challengeAnswer || '').trim();
      const validChallenge =
        ch && ch.exp >= now && ans !== '' && timingSafeEqualStr(ch.answerHash, sha256Hex(ans));

      if (!validChallenge) {
        const nextChallenge = await createStepUpChallengeLocked(store, now);
        store.rateLimits = rateLimits;
        await writeStore(store);
        return {
          challengeRequired: true as const,
          challenge: nextChallenge,
        };
      }
      if (params.challengeId && store.challenges) {
        delete store.challenges[params.challengeId];
        await writeStore(store);
      }
    }

    return { blocked: false as const, store };
  });

  if ('blocked' in preCheck && preCheck.blocked) {
    logSecurityEvent({
      event: 'login_backoff_blocked',
      ip: params.ip,
      email: normalizedEmail,
      outcome: 'rate_limited',
    });
    return {
      ok: false,
      error: `Too many failed sign-in attempts. Please wait ${preCheck.retryAfterSec}s before trying again.`,
      status: 429,
      retryAfterSec: preCheck.retryAfterSec,
    };
  }

  if ('challengeRequired' in preCheck && preCheck.challengeRequired) {
    logSecurityEvent({
      event: 'login_stepup_required',
      ip: params.ip,
      email: normalizedEmail,
      outcome: 'challenge_issued',
    });
    return {
      ok: false,
      error: 'Complete the verification challenge below to continue.',
      status: 429,
      challenge: preCheck.challenge,
    };
  }

  const storeSnapshot = preCheck.store;
  const userId = storeSnapshot.emailToId[normalizedEmail];
  const account = userId ? storeSnapshot.accountsById[userId] : undefined;

  // Constant-time mitigation: always execute scrypt even when user does not exist or has no password
  const validPassword =
    account && account.passwordHash
      ? verifyPasswordHash(params.password, account.passwordHash)
      : verifyPasswordHash(params.password, DUMMY_PASSWORD_HASH) && false;

  const isVerified = Boolean(account && account.emailVerified === true);

  if (!account || !validPassword || !isVerified) {
    const failureState = await withStoreLock(async () => {
      const store = await readStore();
      const rateLimits = pruneBuckets(store.rateLimits, now);
      const ipB = rateLimits[ipKey] || { count: 0, windowStart: now, failures: 0, lockedUntil: 0 };
      const emB = rateLimits[emailKey] || { count: 0, windowStart: now, failures: 0, lockedUntil: 0 };

      ipB.count += 1;
      ipB.failures += 1;
      emB.count += 1;
      emB.failures += 1;

      if (emB.failures >= 3) {
        const delaySec = Math.min(60, 2 * Math.pow(2, emB.failures - 3));
        emB.lockedUntil = now + delaySec * 1000;
      }
      if (ipB.failures >= 5) {
        const ipDelaySec = Math.min(60, 2 * Math.pow(2, ipB.failures - 5));
        ipB.lockedUntil = Math.max(ipB.lockedUntil, now + ipDelaySec * 1000);
      }

      rateLimits[ipKey] = ipB;
      rateLimits[emailKey] = emB;
      store.rateLimits = rateLimits;

      let nextChallenge: { id: string; prompt: string } | undefined;
      if (ipB.failures >= 3 || emB.failures >= 3) {
        nextChallenge = await createStepUpChallengeLocked(store, now);
      }

      await writeStore(store);
      return { nextChallenge };
    });

    logSecurityEvent({
      event: 'login_failed',
      ip: params.ip,
      email: normalizedEmail,
      userId: account?.id,
      outcome: !account ? 'unknown_email' : !validPassword ? 'bad_password' : 'unverified',
    });

    return {
      ok: false,
      error: 'Invalid email or password.',
      status: 401,
      ...(failureState.nextChallenge ? { challenge: failureState.nextChallenge } : {}),
    };
  }

  // Clear failure counters upon successful verified login
  await withStoreLock(async () => {
    const store = await readStore();
    const rateLimits = pruneBuckets(store.rateLimits, now);
    delete rateLimits[ipKey];
    delete rateLimits[emailKey];
    store.rateLimits = rateLimits;
    await writeStore(store);
  });

  logSecurityEvent({
    event: 'login_success',
    ip: params.ip,
    email: account.email,
    userId: account.id,
    outcome: 'ok',
  });

  return { ok: true, account };
}

interface CachedGoogleCerts {
  certs: Record<string, string>;
  expiresAt: number;
}

let googleCertsCache: CachedGoogleCerts | null = null;

async function fetchGoogleCertificates(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && googleCertsCache && googleCertsCache.expiresAt > now) {
    return googleCertsCache.certs;
  }

  const res = await fetch('https://www.googleapis.com/oauth2/v1/certs', {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`Could not fetch Google signing certificates (HTTP ${res.status}).`);
  }

  const json = (await res.json()) as Record<string, unknown>;
  const certs: Record<string, string> = {};
  for (const [kid, pem] of Object.entries(json || {})) {
    if (typeof pem === 'string' && pem.includes('BEGIN CERTIFICATE')) {
      certs[kid] = pem;
    }
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Math.min(21600, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  googleCertsCache = { certs, expiresAt: now + maxAgeSec * 1000 };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as T) : null;
  } catch {
    return null;
  }
}

export async function verifyGoogleIdToken(
  credential: string,
  expectedClientId: string
): Promise<
  | { ok: true; sub: string; email: string; name: string }
  | { ok: false; error: string; status: number }
> {
  const trimmed = credential.trim();
  if (!trimmed || trimmed.length > 8192) {
    return { ok: false, error: 'Invalid Google sign-in token.', status: 400 };
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return { ok: false, error: 'Malformed Google sign-in token.', status: 400 };
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: unknown; kid?: unknown }>(headerB64);
  const payload = decodeBase64UrlJson<{
    iss?: unknown;
    aud?: unknown;
    sub?: unknown;
    email?: unknown;
    email_verified?: unknown;
    name?: unknown;
    exp?: unknown;
    iat?: unknown;
  }>(payloadB64);

  if (!header || !payload) {
    return { ok: false, error: 'Could not read Google sign-in token.', status: 400 };
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return { ok: false, error: 'Unsupported Google token signature algorithm.', status: 400 };
  }

  if (payload.iss !== 'https://accounts.google.com' && payload.iss !== 'accounts.google.com') {
    return { ok: false, error: 'Invalid Google token issuer.', status: 401 };
  }

  if (payload.aud !== expectedClientId) {
    return { ok: false, error: 'Google token audience mismatch.', status: 401 };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowSec - 30) {
    return { ok: false, error: 'Google sign-in session expired. Please try again.', status: 401 };
  }
  if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat) || payload.iat > nowSec + 300) {
    return { ok: false, error: 'Invalid Google token timestamp.', status: 401 };
  }

  if (payload.email_verified !== true) {
    return {
      ok: false,
      error: 'Your Google account email must be verified to sign in.',
      status: 403,
    };
  }

  if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 255) {
    return { ok: false, error: 'Invalid Google user identifier.', status: 400 };
  }

  const normalizedEmail = normalizeEmail(payload.email);
  if (!normalizedEmail) {
    return { ok: false, error: 'Google account did not provide a valid email.', status: 400 };
  }

  let certPem: string | undefined;
  try {
    let certs = await fetchGoogleCertificates(false);
    certPem = certs[header.kid];
    if (!certPem) {
      certs = await fetchGoogleCertificates(true);
      certPem = certs[header.kid];
    }
  } catch {
    return {
      ok: false,
      error: 'Could not reach Google to verify sign-in. Please try again.',
      status: 502,
    };
  }

  if (!certPem) {
    return { ok: false, error: 'Google signing certificate not found.', status: 401 };
  }

  try {
    const signatureBuf = Buffer.from(sigB64, 'base64url');
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    if (!verifier.verify(certPem, signatureBuf)) {
      return { ok: false, error: 'Google token signature verification failed.', status: 401 };
    }
  } catch {
    return { ok: false, error: 'Google token signature verification failed.', status: 401 };
  }

  const rawName = typeof payload.name === 'string' ? payload.name.trim() : '';
  const fallbackName = normalizedEmail.split('@')[0] || 'Student';
  const cleanName = (rawName.length >= 2 ? rawName : fallbackName).slice(0, 80);

  return {
    ok: true,
    sub: payload.sub.trim(),
    email: normalizedEmail,
    name: cleanName.length >= 2 ? cleanName : 'Student',
  };
}

export async function authenticateWithGoogle(params: {
  credential: string;
  colorMode?: 'light' | 'dark';
  ip: string;
}): Promise<
  | { ok: true; account: UserAccountRecord }
  | { ok: false; error: string; status: number; retryAfterSec?: number }
> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    return {
      ok: false,
      error: 'Google Sign-In is not configured on this server yet (missing GOOGLE_CLIENT_ID).',
      status: 503,
    };
  }

  // IP rate limit on Google auth attempts
  const now = Date.now();
  const ipKey = `google_ip:${sha256Hex(params.ip)}`;
  const rateBlocked = await withStoreLock(async () => {
    const store = await readStore();
    const rateLimits = pruneBuckets(store.rateLimits, now);
    const bucket = rateLimits[ipKey] || {
      count: 0,
      windowStart: now,
      failures: 0,
      lockedUntil: 0,
    };
    if (now - bucket.windowStart > RATE_WINDOW_MS) {
      bucket.count = 0;
      bucket.windowStart = now;
    }
    if (bucket.count >= MAX_IP_AUTH_REQUESTS) {
      return Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - bucket.windowStart)) / 1000));
    }
    bucket.count += 1;
    rateLimits[ipKey] = bucket;
    store.rateLimits = rateLimits;
    await writeStore(store);
    return 0;
  });

  if (rateBlocked > 0) {
    return {
      ok: false,
      error: `Too many sign-in attempts. Please wait ${rateBlocked}s before trying again.`,
      status: 429,
      retryAfterSec: rateBlocked,
    };
  }

  const verified = await verifyGoogleIdToken(params.credential, clientId);
  if (!verified.ok) {
    logSecurityEvent({
      event: 'google_login_failed',
      ip: params.ip,
      outcome: verified.error,
    });
    return verified;
  }

  const colorMode = params.colorMode === 'light' ? 'light' : 'dark';
  const outcome = await withStoreLock(async () => {
    const store = await readStore();

    // 1. Lookup by Google subject ID first
    let account = Object.values(store.accountsById).find(
      (acc) => acc.googleSub && acc.googleSub === verified.sub
    );

    // 2. Fallback lookup by verified email
    if (!account) {
      const existingId = store.emailToId[verified.email];
      if (existingId && store.accountsById[existingId]) {
        account = store.accountsById[existingId];
      }
    }

    if (account) {
      if (account.googleSub && account.googleSub !== verified.sub) {
        return {
          ok: false as const,
          status: 403,
          error: 'This email address is already linked to a different Google account.',
        };
      }

      const wasVerified = account.emailVerified === true;
      // Pre-hijack protection: if an unverified password account existed for this email,
      // wipe its unverified password and stray verification/reset tokens before binding Google.
      if (!wasVerified) {
        account.passwordHash = '';
        account.authProviders = ['google'];
        account.name = verified.name;
        if (store.sessionsByHash) {
          for (const [hash, sess] of Object.entries(store.sessionsByHash)) {
            if (sess.userId === account.id) {
              delete store.sessionsByHash[hash];
            }
          }
        }
      } else {
        const providers = new Set<'password' | 'google'>(account.authProviders || []);
        if (account.passwordHash) providers.add('password');
        providers.add('google');
        account.authProviders = Array.from(providers);
      }

      account.emailVerified = true;
      account.googleSub = verified.sub;
      delete account.verificationNonce;
      delete account.verificationTokenHash;
      delete account.verificationExpiresAt;
      delete account.verificationSentAt;
      if (!wasVerified) {
        delete account.pendingEmail;
        delete account.resetTokenHash;
        delete account.resetExpiresAt;
        delete account.resetSentAt;
      }

      store.accountsById[account.id] = account;
      store.emailToId[account.email] = account.id;
      await writeStore(store);
      return { ok: true as const, account, isNew: false };
    }

    // 3. Create new verified account from Google profile
    const newId = crypto.randomUUID();
    const newAccount: UserAccountRecord = {
      id: newId,
      email: verified.email,
      emailVerified: true,
      googleSub: verified.sub,
      authProviders: ['google'],
      name: verified.name,
      passwordHash: '',
      createdAt: new Date().toISOString(),
      bio: '',
      examSessionLabel: 'May/June 2027',
      examTargetDate: '2027-05-01',
      targetSubjects: ['9701', '9702', '9709', '9608'],
      preferences: { ...DEFAULT_PREFERENCES, colorMode },
    };

    store.accountsById[newId] = newAccount;
    store.emailToId[verified.email] = newId;
    store.userData[newId] = {};
    await writeStore(store);
    return { ok: true as const, account: newAccount, isNew: true };
  });

  if (!outcome.ok) {
    logSecurityEvent({
      event: 'google_login_rejected',
      ip: params.ip,
      email: verified.email,
      outcome: outcome.error,
    });
    return outcome;
  }

  logSecurityEvent({
    event: outcome.isNew ? 'google_register_created' : 'google_login_success',
    ip: params.ip,
    email: outcome.account.email,
    userId: outcome.account.id,
    outcome: 'ok',
  });

  return { ok: true, account: outcome.account };
}

export async function issueSessionToken(
  userId: string,
  previousTokenToRevoke?: string | null
): Promise<{ rawToken: string; csrfToken: string }> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256Hex(rawToken);
  const csrfToken = crypto.randomBytes(24).toString('base64url');
  const exp = Date.now() + SESSION_TTL_MS;

  await withStoreLock(async () => {
    const store = await readStore();
    const sessions = { ...(store.sessionsByHash || {}) };
    const now = Date.now();
    for (const [hash, sess] of Object.entries(sessions)) {
      if (!sess || sess.exp < now) {
        delete sessions[hash];
      }
    }
    if (previousTokenToRevoke) {
      delete sessions[sha256Hex(previousTokenToRevoke)];
    }
    sessions[tokenHash] = { userId, csrfSecret: csrfToken, exp };
    store.sessionsByHash = sessions;
    await writeStore(store);
  });

  return { rawToken, csrfToken };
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

export async function extractAuthenticatedUser(
  req: IncomingMessage
): Promise<{ userId: string; csrfSecret: string; rawToken: string } | null> {
  const rawToken = getSessionCookieToken(req);
  if (!rawToken) return null;

  const tokenHash = sha256Hex(rawToken);
  const store = await readStore();
  const sess = store.sessionsByHash?.[tokenHash];
  if (!sess || !sess.userId || sess.exp < Date.now()) {
    return null;
  }

  const account = store.accountsById[sess.userId];
  if (!account || account.emailVerified !== true) {
    return null;
  }

  return {
    userId: sess.userId,
    csrfSecret: sess.csrfSecret || '',
    rawToken,
  };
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
  const studyLevel =
    raw.studyLevel === 'AS' || raw.studyLevel === 'A2' || raw.studyLevel === 'ALL'
      ? raw.studyLevel
      : current.studyLevel ?? 'ALL';

  return { colorMode, accent, density, defaultTimerMinutes, timerAlert, soundEnabled, studyLevel };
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

export function applySecurityHeaders(req: IncomingMessage, res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (isHttpsRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

export function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  req?: IncomingMessage
): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req) {
    applySecurityHeaders(req, res);
  } else {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  }
  res.end(JSON.stringify(body));
}
