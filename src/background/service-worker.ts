/**
 * Service worker: the only context that holds the Groq key and talks to the network.
 * Routes typed requests from the WhatsApp panel, popup, settings and onboarding pages.
 */
import { resetEditPrefs } from '../shared/learning.ts';
import { BusError, type Envelope, type RequestMap, type RequestType, type Result, type TabCommand } from '../shared/messages.ts';
import type { AppError, Settings } from '../shared/types.ts';
import * as engine from './engine.ts';
import { listModels, looksLikeGroqKey } from './groq.ts';
import * as store from './store.ts';

const ready = store.init().catch((err: unknown) => console.error('[reply-ai] init failed', err));

type Handler<T extends RequestType> = (req: Envelope<T>, sender: chrome.runtime.MessageSender) => Promise<RequestMap[T]['res']>;
type Handlers = { [T in RequestType]: Handler<T> };

const WHATSAPP = 'https://web.whatsapp.com/';
/** chrome.storage.local key for where the user dragged the in-WhatsApp panel. */
const PANEL_FLOAT = 'panelFloat';

function isExtensionPage(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && (sender.url ?? '').startsWith(`chrome-extension://${chrome.runtime.id}/`);
}

function isWhatsApp(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && (sender.url ?? sender.tab?.url ?? '').startsWith(WHATSAPP);
}

/** Requests the WhatsApp content script may make. Everything else is for extension pages only. */
const CONTENT_ALLOWED = new Set<RequestType>([
  'state/get',
  'suggest',
  'summarize',
  'learn/ingest',
  'learn/inserted',
  'learn/sent',
  'contact/get',
  'contact/update',
  'settings/update',
  'open/options',
  'open/welcome',
  'panel/float',
]);

/** Settings the in-WhatsApp panel is allowed to change. */
const CONTENT_SETTINGS = new Set<keyof Settings>(['defaultTone', 'enabled']);

async function broadcastSettings(settings: Settings): Promise<void> {
  const tabs = await chrome.tabs.query({ url: `${WHATSAPP}*` });
  const msg: TabCommand = { type: 'settings/changed', settings };
  await Promise.all(tabs.map((t) => (t.id === undefined ? undefined : chrome.tabs.sendMessage(t.id, msg).catch(() => undefined))));
}

async function openOptions(section?: string): Promise<null> {
  const url = chrome.runtime.getURL(`options.html${section ? `#${encodeURIComponent(section)}` : ''}`);
  const existing = await chrome.tabs.query({ url: chrome.runtime.getURL('options.html') + '*' });
  const tab = existing[0];
  if (tab?.id !== undefined) {
    await chrome.tabs.update(tab.id, { active: true, url });
    if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
  return null;
}

async function openWelcome(): Promise<null> {
  await chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') });
  return null;
}

const handlers: Handlers = {
  'state/get': () => engine.getState(),

  'settings/update': async (req, sender) => {
    let patch = req.patch ?? {};
    if (!isExtensionPage(sender)) {
      patch = Object.fromEntries(Object.entries(patch).filter(([k]) => CONTENT_SETTINGS.has(k as keyof Settings)));
    }
    const settings = await store.updateSettings(patch);
    await broadcastSettings(settings);
    return settings;
  },

  'key/set': async (req) => {
    const key = String(req.key ?? '').trim();
    if (!looksLikeGroqKey(key)) {
      throw new BusError({ code: 'INVALID_KEY', message: 'That does not look like a Groq key. Groq keys start with "gsk_".' });
    }
    const result = await listModels(key); // validates before saving
    await store.setApiKey(key);
    // Keep the chosen model valid for this key.
    const settings = await store.getSettings();
    const ids = new Set(result.models.map((m) => m.id));
    if (ids.size > 0 && !ids.has(settings.model)) {
      const best = result.models[0];
      if (best) await store.updateSettings({ model: best.id });
    }
    await broadcastSettings(await store.getSettings());
    return result;
  },

  'key/test': async () => {
    const key = await store.getApiKey();
    if (!key) throw new BusError({ code: 'NO_KEY', message: 'No API key saved yet.' });
    return listModels(key);
  },

  'key/clear': async () => {
    await store.clearApiKey();
    await broadcastSettings(await store.getSettings());
    return null;
  },

  'models/list': async () => {
    const key = await store.getApiKey();
    if (!key) throw new BusError({ code: 'NO_KEY', message: 'Add your Groq key to see available models.' });
    return (await listModels(key)).models;
  },

  suggest: (req) => engine.suggest(req.snapshot, req.tone, String(req.guidance ?? '').slice(0, 400), Boolean(req.force)),

  summarize: (req) => engine.summarize(req.snapshot),

  'learn/ingest': (req) => engine.ingest(req.snapshot),

  'learn/inserted': async () => {
    await engine.recordInserted();
    return null;
  },

  'learn/sent': async (req) => ({
    learned: await engine.recordSent(
      String(req.chatKey),
      String(req.text ?? '').slice(0, 2000),
      String(req.context ?? '').slice(0, 1000),
      req.inserted === null ? null : String(req.inserted).slice(0, 2000),
      String(req.messageId ?? '').slice(0, 200),
    ),
  }),

  'style/analyze': () => engine.analyzeStyle(),

  'style/update': (req) => engine.updateStyle(req.guide, req.self),

  'style/import': (req) => engine.importExamples(Array.isArray(req.examples) ? req.examples : [], req.contact ?? null),

  'contact/get': async (req) => (await store.getContacts())[req.chatKey] ?? null,

  'panel/float': async (req) => {
    if (req.pos === undefined) {
      const got = (await chrome.storage.local.get(PANEL_FLOAT)) as Record<string, { x?: unknown; y?: unknown } | undefined>;
      const pos = got[PANEL_FLOAT];
      return pos && Number.isFinite(pos.x) && Number.isFinite(pos.y) ? { x: Number(pos.x), y: Number(pos.y) } : null;
    }
    if (req.pos === null) {
      await chrome.storage.local.remove(PANEL_FLOAT);
      return null;
    }
    const pos = { x: Math.round(Number(req.pos.x) || 0), y: Math.round(Number(req.pos.y) || 0) };
    await chrome.storage.local.set({ [PANEL_FLOAT]: pos });
    return pos;
  },

  'contact/update': (req) => engine.updateContact(req.chatKey, req.name, req.isGroup, req.patch ?? {}),

  'contact/delete': async (req) => {
    await engine.deleteContact(req.chatKey);
    return null;
  },

  'contacts/list': () => engine.listContacts(),

  'examples/list': (req) => engine.listExamples(String(req.query ?? ''), Number(req.offset) || 0, Number(req.limit) || 50),

  'examples/delete': (req) => engine.deleteExamples(Array.isArray(req.ids) ? req.ids.map(String) : []),

  'editprefs/reset': async () => {
    const prefs = resetEditPrefs();
    await store.withLock(() => store.saveEditPrefs(prefs));
    return prefs;
  },

  'editprefs/forget': async (req) =>
    store.withLock(async () => {
      const prefs = await store.getEditPrefs();
      const subs = Object.fromEntries(Object.entries(prefs.substitutions).filter(([k]) => k !== req.key));
      const next = { ...prefs, substitutions: subs };
      await store.saveEditPrefs(next);
      return next;
    }),

  'data/export': () => store.exportAll(),

  'data/import': async (req) => {
    await store.importAll(req.data ?? {});
    await engine.refreshStats();
    await broadcastSettings(await store.getSettings());
    return engine.getState();
  },

  'data/wipe': async (req) => {
    await store.wipe(Boolean(req.keepKey));
    await broadcastSettings(await store.getSettings());
    return engine.getState();
  },

  'open/options': (req) => openOptions(req.section),

  'open/welcome': () => openWelcome(),
};

function toAppError(err: unknown): AppError {
  if (err instanceof BusError) return err.toJSON();
  console.error('[reply-ai] unexpected error', err);
  return { code: 'UNKNOWN', message: err instanceof Error ? err.message : 'Something went wrong.' };
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  const msg = message as Partial<Envelope> | null;
  const type = msg?.type;
  if (typeof type !== 'string' || !(type in handlers)) return false;
  const allowed = isExtensionPage(sender) || (isWhatsApp(sender) && CONTENT_ALLOWED.has(type as RequestType));
  if (!allowed) {
    sendResponse({ ok: false, error: { code: 'INVALID', message: 'Not allowed from this context.' } } satisfies Result<never>);
    return false;
  }
  const handler = handlers[type as RequestType] as Handler<RequestType>;
  ready
    .then(() => handler(msg as Envelope, sender))
    .then(
      (data) => sendResponse({ ok: true, data } satisfies Result<unknown>),
      (err: unknown) => sendResponse({ ok: false, error: toAppError(err) } satisfies Result<never>),
    );
  return true; // async response
});

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === chrome.runtime.OnInstalledReason.INSTALL) void openWelcome();
});

chrome.commands.onCommand.addListener((command) => {
  if (command !== 'suggest-replies') return;
  void (async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id !== undefined && (tab.url ?? '').startsWith(WHATSAPP)) {
      const cmd: TabCommand = { type: 'panel/suggest' };
      await chrome.tabs.sendMessage(tab.id, cmd).catch(() => undefined);
    } else {
      const existing = await chrome.tabs.query({ url: `${WHATSAPP}*` });
      const wa = existing[0];
      if (wa?.id !== undefined) {
        await chrome.tabs.update(wa.id, { active: true });
        if (wa.windowId !== undefined) await chrome.windows.update(wa.windowId, { focused: true });
      } else {
        await chrome.tabs.create({ url: WHATSAPP });
      }
    }
  })();
});
