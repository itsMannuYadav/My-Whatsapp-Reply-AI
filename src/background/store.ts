/**
 * Local-first persistence. Everything lives in chrome.storage.local on the user's device; nothing
 * is synced or uploaded. All writes go through one async lock so concurrent messages (a chat
 * being harvested while a reply is sent) never overwrite each other.
 */
import {
  DEFAULT_SELF,
  DEFAULT_SETTINGS,
  EMPTY_EDIT_PREFS,
  EMPTY_PROFILE,
  emptyUsage,
  localDay,
} from '../shared/constants.ts';
import type {
  ContactProfile,
  EditPrefs,
  Example,
  RateLimitInfo,
  Settings,
  StyleProfile,
  UsageStats,
} from '../shared/types.ts';
import { seal, unseal, type Sealed } from './crypto.ts';

export const SCHEMA_VERSION = 1;

interface Meta {
  schema: number;
  installedAt: number;
}

interface SecretRecord {
  sealed: Sealed;
  hint: string;
  savedAt: number;
}

type Shape = {
  meta: Meta;
  settings: Settings;
  secret: SecretRecord;
  profile: StyleProfile;
  corpus: Example[];
  editPrefs: EditPrefs;
  contacts: Record<string, ContactProfile>;
  usage: UsageStats;
};

type Key = keyof Shape;

async function read<K extends Key>(key: K): Promise<Shape[K] | undefined> {
  const got = await chrome.storage.local.get(key);
  return got[key] as Shape[K] | undefined;
}

async function write<K extends Key>(key: K, value: Shape[K]): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}

let chain: Promise<unknown> = Promise.resolve();

/** Serialises read-modify-write sequences across concurrent message handlers. */
export function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
}

export async function init(): Promise<void> {
  // Keep stored data out of reach of content scripts (they talk to the worker instead).
  try {
    await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  } catch {
    // Older Chrome versions only support this for storage.session.
  }
  try {
    await chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  } catch {
    // ignore
  }
  await withLock(async () => {
    const meta = await read('meta');
    if (meta === undefined) {
      await write('meta', { schema: SCHEMA_VERSION, installedAt: Date.now() });
      return;
    }
    if (meta.schema < SCHEMA_VERSION) {
      // Future migrations go here, one step per version.
      await write('meta', { ...meta, schema: SCHEMA_VERSION });
    }
  });
}

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...((await read('settings')) ?? {}) };
}

export function clampSettings(s: Settings): Settings {
  const tone = s.defaultTone;
  return {
    ...s,
    temperature: Math.min(1.2, Math.max(0.2, Number(s.temperature) || DEFAULT_SETTINGS.temperature)),
    contextMessages: Math.round(Math.min(40, Math.max(6, Number(s.contextMessages) || DEFAULT_SETTINGS.contextMessages))),
    model: typeof s.model === 'string' && s.model ? s.model : DEFAULT_SETTINGS.model,
    fallbackModel: typeof s.fallbackModel === 'string' ? s.fallbackModel : DEFAULT_SETTINGS.fallbackModel,
    defaultTone: tone,
  };
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  return withLock(async () => {
    const next = clampSettings({ ...(await getSettings()), ...patch });
    await write('settings', next);
    return next;
  });
}

export async function getApiKey(): Promise<string | null> {
  const secret = await read('secret');
  if (!secret) return null;
  return unseal(secret.sealed);
}

export function keyHintOf(key: string): string {
  return key.length > 8 ? `${key.slice(0, 4)}…${key.slice(-4)}` : '••••';
}

export async function setApiKey(key: string): Promise<void> {
  const sealed = await seal(key);
  await write('secret', { sealed, hint: keyHintOf(key), savedAt: Date.now() });
}

export async function clearApiKey(): Promise<void> {
  await chrome.storage.local.remove('secret');
}

export async function getKeyHint(): Promise<{ has: boolean; hint: string }> {
  const secret = await read('secret');
  return secret ? { has: true, hint: secret.hint } : { has: false, hint: '' };
}

export async function getProfile(): Promise<StyleProfile> {
  const p = await read('profile');
  return { ...EMPTY_PROFILE, ...(p ?? {}), self: { ...DEFAULT_SELF, ...(p?.self ?? {}) } };
}

export async function saveProfile(profile: StyleProfile): Promise<void> {
  await write('profile', profile);
}

export async function getCorpus(): Promise<Example[]> {
  return (await read('corpus')) ?? [];
}

export async function saveCorpus(corpus: Example[]): Promise<void> {
  await write('corpus', corpus);
}

export async function getEditPrefs(): Promise<EditPrefs> {
  return { ...EMPTY_EDIT_PREFS, ...((await read('editPrefs')) ?? {}) };
}

export async function saveEditPrefs(prefs: EditPrefs): Promise<void> {
  await write('editPrefs', prefs);
}

export async function getContacts(): Promise<Record<string, ContactProfile>> {
  return (await read('contacts')) ?? {};
}

export async function saveContacts(contacts: Record<string, ContactProfile>): Promise<void> {
  await write('contacts', contacts);
}

export async function getUsage(): Promise<UsageStats> {
  const today = localDay();
  const u = await read('usage');
  if (!u) return emptyUsage(today);
  if (u.day !== today) {
    return { ...emptyUsage(today), totalRequests: u.totalRequests, totalInsertions: u.totalInsertions, ...(u.rateLimit ? { rateLimit: u.rateLimit } : {}) };
  }
  return u;
}

export async function recordUsage(delta: { requests?: number; tokens?: number; insertions?: number; rateLimit?: RateLimitInfo }): Promise<void> {
  await withLock(async () => {
    const u = await getUsage();
    const next: UsageStats = {
      ...u,
      requests: u.requests + (delta.requests ?? 0),
      tokens: u.tokens + (delta.tokens ?? 0),
      insertions: u.insertions + (delta.insertions ?? 0),
      totalRequests: u.totalRequests + (delta.requests ?? 0),
      totalInsertions: u.totalInsertions + (delta.insertions ?? 0),
    };
    if (delta.rateLimit) next.rateLimit = delta.rateLimit;
    await write('usage', next);
  });
}

/** Everything except the encrypted key, for "Export my data". */
export async function exportAll(): Promise<Record<string, unknown>> {
  const all = await chrome.storage.local.get(null);
  delete all.secret;
  return { app: 'my-whatsapp-reply-ai', exportedAt: new Date().toISOString(), ...all };
}

const IMPORTABLE: readonly Key[] = ['settings', 'profile', 'corpus', 'editPrefs', 'contacts'];

export async function importAll(data: Record<string, unknown>): Promise<void> {
  if (data.app !== 'my-whatsapp-reply-ai') throw new Error('This file is not a My WhatsApp Reply AI backup.');
  await withLock(async () => {
    const patch: Record<string, unknown> = {};
    for (const key of IMPORTABLE) if (data[key] !== undefined) patch[key] = data[key];
    if (Array.isArray(patch.corpus)) {
      patch.corpus = (patch.corpus as unknown[]).filter(
        (e): e is Example =>
          !!e && typeof e === 'object' && typeof (e as Example).reply === 'string' && typeof (e as Example).id === 'string',
      );
    }
    await chrome.storage.local.set(patch);
  });
}

export async function wipe(keepKey: boolean): Promise<void> {
  await withLock(async () => {
    const secret = keepKey ? await read('secret') : undefined;
    const settings = await getSettings();
    await chrome.storage.local.clear();
    await chrome.storage.session.clear();
    await write('meta', { schema: SCHEMA_VERSION, installedAt: Date.now() });
    // Keep the user's preferences minus learning consent; they can opt in again.
    await write('settings', { ...settings, learningConsent: false, learnFromChats: false, learnFromSent: false, learnFromEdits: false });
    if (secret) await write('secret', secret);
  });
}
