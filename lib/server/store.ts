import fs from 'node:fs';
import path from 'node:path';

export interface PortalUserData {
  logs?: Array<{
    id: number;
    name: string;
    marks: number;
    total: number;
    notes?: string;
    date: string;
  }>;
  flagged?: Array<{ code: string; name: string }>;
  topics?: Record<string, Record<string, 'weak' | 'mid' | 'strong'>>;
  recent_papers?: Array<{ name: string; path: string; code: string }>;
  goal?: string;
  streak?: number;
  last_active?: string;
  study_minutes?: Record<string, number>;
  peer_data?: Record<
    string,
    Array<{ id: number; name: string; marks: number; total: number; notes?: string; date: string }>
  >;
}

export interface UserPreferences {
  colorMode: 'light' | 'dark';
  accent: 'forest' | 'cobalt' | 'ochre' | 'crimson' | 'plum';
  density: 'comfortable' | 'compact';
  defaultTimerMinutes: number;
  timerAlert: boolean;
  soundEnabled?: boolean;
}

export interface UserAccountRecord {
  id: string;
  email: string;
  pendingEmail?: string;
  emailVerified?: boolean;
  verificationNonce?: string;
  verificationTokenHash?: string;
  verificationExpiresAt?: number;
  verificationSentAt?: string;
  name: string;
  passwordHash: string;
  createdAt: string;
  bio: string;
  examSessionLabel: string;
  examTargetDate: string;
  targetSubjects: string[];
  preferences: UserPreferences;
}

export interface SessionRecord {
  userId: string;
  exp: number;
}

interface StorePayload {
  accountsById: Record<string, UserAccountRecord>;
  emailToId: Record<string, string>;
  userData: Record<string, PortalUserData>;
  sessionsByHash?: Record<string, SessionRecord>;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  colorMode: 'dark',
  accent: 'forest',
  density: 'comfortable',
  defaultTimerMinutes: 75,
  timerAlert: true,
  soundEnabled: true,
};

const KV_URL =
  process.env.KV_REST_API_URL?.trim() || process.env.UPSTASH_REDIS_REST_URL?.trim();
const KV_TOKEN =
  process.env.KV_REST_API_TOKEN?.trim() || process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
const KV_STORE_KEY = 'alevel_portal_store_v2';

let storeMutationQueue: Promise<unknown> = Promise.resolve();

export function withStoreLock<T>(task: () => Promise<T>): Promise<T> {
  const next = storeMutationQueue.then(task, task);
  storeMutationQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function getLocalStorePath(): string {
  const isReadOnlyVercel = Boolean(process.env.VERCEL);
  const baseDir = isReadOnlyVercel ? '/tmp' : path.resolve(process.cwd(), '.data');
  if (!fs.existsSync(baseDir)) {
    fs.mkdirSync(baseDir, { recursive: true });
  }
  return path.join(baseDir, 'portal-store-v2.json');
}

function emptyStore(): StorePayload {
  return {
    accountsById: {},
    emailToId: {},
    userData: {},
    sessionsByHash: {},
  };
}

async function kvGet(): Promise<StorePayload | null> {
  if (!KV_URL || !KV_TOKEN) return null;
  try {
    const res = await fetch(`${KV_URL}/get/${encodeURIComponent(KV_STORE_KEY)}`, {
      headers: { Authorization: `Bearer ${KV_TOKEN}` },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: string | StorePayload | null };
    if (!json.result) return emptyStore();
    const parsed =
      typeof json.result === 'string'
        ? (JSON.parse(json.result) as Partial<StorePayload>)
        : json.result;
    return {
      accountsById: parsed.accountsById || {},
      emailToId: parsed.emailToId || {},
      userData: parsed.userData || {},
      sessionsByHash: parsed.sessionsByHash || {},
    };
  } catch {
    return null;
  }
}

async function kvSet(payload: StorePayload): Promise<boolean> {
  if (!KV_URL || !KV_TOKEN) return false;
  try {
    const res = await fetch(`${KV_URL}/set/${encodeURIComponent(KV_STORE_KEY)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${KV_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(JSON.stringify(payload)),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function readStore(): Promise<StorePayload> {
  const fromKv = await kvGet();
  if (fromKv) return fromKv;

  const filePath = getLocalStorePath();
  try {
    if (!fs.existsSync(filePath)) return emptyStore();
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StorePayload>;
    return {
      accountsById:
        parsed.accountsById && typeof parsed.accountsById === 'object' ? parsed.accountsById : {},
      emailToId: parsed.emailToId && typeof parsed.emailToId === 'object' ? parsed.emailToId : {},
      userData: parsed.userData && typeof parsed.userData === 'object' ? parsed.userData : {},
      sessionsByHash:
        parsed.sessionsByHash && typeof parsed.sessionsByHash === 'object'
          ? parsed.sessionsByHash
          : {},
    };
  } catch {
    return emptyStore();
  }
}

export async function writeStore(payload: StorePayload): Promise<void> {
  const writtenToKv = await kvSet(payload);
  if (writtenToKv) return;

  const filePath = getLocalStorePath();
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
}

export async function getUserData(userId: string): Promise<PortalUserData> {
  const store = await readStore();
  return store.userData[userId] || {};
}

export async function saveUserData(userId: string, data: PortalUserData): Promise<void> {
  await withStoreLock(async () => {
    const store = await readStore();
    store.userData[userId] = data;
    await writeStore(store);
  });
}

export async function clearUserData(userId: string): Promise<void> {
  await withStoreLock(async () => {
    const store = await readStore();
    store.userData[userId] = {};
    await writeStore(store);
  });
}
