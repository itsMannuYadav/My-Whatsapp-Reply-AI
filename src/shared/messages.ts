/**
 * Typed message bus between the extension's contexts. Only the service worker holds the API key
 * and talks to Groq; the WhatsApp content script and the extension pages send requests here.
 */
import type {
  AppError,
  AppState,
  ChatSnapshot,
  ChatSummary,
  ContactProfile,
  EditPrefs,
  Example,
  ModelInfo,
  SelfDescription,
  Settings,
  Suggestion,
  SuggestionResult,
  Tone,
} from './types.ts';

export interface RequestMap {
  'state/get': { req: Record<string, never>; res: AppState };
  'settings/update': { req: { patch: Partial<Settings> }; res: Settings };
  'key/set': { req: { key: string }; res: { models: ModelInfo[]; latencyMs: number } };
  'key/test': { req: Record<string, never>; res: { models: ModelInfo[]; latencyMs: number } };
  'key/clear': { req: Record<string, never>; res: null };
  'models/list': { req: Record<string, never>; res: ModelInfo[] };
  suggest: {
    req: { snapshot: ChatSnapshot; tone: Tone; guidance: string; force: boolean };
    res: SuggestionResult;
  };
  /** "Catch me up" on the open chat; the summary also informs later suggestions there. */
  summarize: { req: { snapshot: ChatSnapshot }; res: ChatSummary };
  'learn/ingest': { req: { snapshot: ChatSnapshot }; res: { added: number; corpusSize: number } };
  'learn/inserted': { req: { chatKey: string; requestId: string; suggestion: Suggestion }; res: null };
  'learn/sent': {
    req: { chatKey: string; text: string; context: string; inserted: string | null; messageId: string };
    res: { learned: 'accepted' | 'edited' | 'sent' | 'ignored' };
  };
  'style/analyze': { req: Record<string, never>; res: AppState };
  'style/update': { req: { guide?: string; self?: SelfDescription }; res: AppState };
  'style/import': { req: { examples: Example[]; contact: { chatKey: string; name: string } | null }; res: { added: number; corpusSize: number } };
  'contact/get': { req: { chatKey: string }; res: ContactProfile | null };
  'contact/update': { req: { chatKey: string; name: string; isGroup: boolean; patch: Partial<ContactProfile> }; res: ContactProfile };
  'contact/delete': { req: { chatKey: string }; res: null };
  'contacts/list': { req: Record<string, never>; res: (ContactProfile & { samples: number })[] };
  'examples/list': { req: { query: string; offset: number; limit: number }; res: { total: number; items: Example[] } };
  'examples/delete': { req: { ids: string[] }; res: { corpusSize: number } };
  'editprefs/reset': { req: Record<string, never>; res: EditPrefs };
  'editprefs/forget': { req: { key: string }; res: EditPrefs };
  'data/export': { req: Record<string, never>; res: Record<string, unknown> };
  'data/import': { req: { data: Record<string, unknown> }; res: AppState };
  'data/wipe': { req: { keepKey: boolean }; res: AppState };
  'open/options': { req: { section?: string }; res: null };
  'open/welcome': { req: Record<string, never>; res: null };
  /** Where the user dragged the in-WhatsApp panel: read with {}, save with { pos } (null docks it). */
  'panel/float': { req: { pos?: { x: number; y: number } | null }; res: { x: number; y: number } | null };
}

export type RequestType = keyof RequestMap;

export type Envelope<T extends RequestType = RequestType> = { type: T } & RequestMap[T]['req'];

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };

/** Messages the service worker / popup send to the WhatsApp tab. */
export type TabCommand =
  | { type: 'panel/suggest' }
  | { type: 'panel/open' }
  | { type: 'settings/changed'; settings: Settings }
  | { type: 'ping' };

export class BusError extends Error {
  readonly code: AppError['code'];
  readonly retryAfter: number | undefined;
  readonly daily: boolean;
  constructor(error: AppError) {
    super(error.message);
    this.code = error.code;
    this.retryAfter = error.retryAfter;
    this.daily = error.daily === true;
  }
  toJSON(): AppError {
    return { code: this.code, message: this.message, ...(this.retryAfter !== undefined ? { retryAfter: this.retryAfter } : {}), ...(this.daily ? { daily: true } : {}) };
  }
}

/** True when this content script belongs to an extension that was updated/removed since the page loaded. */
export function isContextInvalidated(err: unknown): boolean {
  return err instanceof Error && /extension context invalidated|receiving end does not exist/i.test(err.message);
}

/**
 * Sends a typed request to the service worker. Throws BusError with the worker's error code on
 * failure, or a BusError('UNKNOWN') if the worker could not be reached.
 */
export async function send<T extends RequestType>(type: T, req: RequestMap[T]['req']): Promise<RequestMap[T]['res']> {
  let res: Result<RequestMap[T]['res']> | undefined;
  try {
    res = (await chrome.runtime.sendMessage({ type, ...req })) as Result<RequestMap[T]['res']> | undefined;
  } catch (err) {
    if (isContextInvalidated(err)) throw new BusError({ code: 'DISABLED', message: 'The extension was updated. Refresh WhatsApp Web to continue.' });
    throw new BusError({ code: 'UNKNOWN', message: err instanceof Error ? err.message : String(err) });
  }
  if (res === undefined) throw new BusError({ code: 'UNKNOWN', message: 'No response from the extension. Try again.' });
  if (!res.ok) throw new BusError(res.error);
  return res.data;
}
