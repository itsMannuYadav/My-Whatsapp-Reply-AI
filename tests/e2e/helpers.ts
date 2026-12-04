/**
 * Shared end-to-end helpers: launches Chromium with the test build of the extension, serves the
 * WhatsApp test double at https://web.whatsapp.com/ and answers Groq API calls with canned data.
 */
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Locator, type Page, type Route, type Worker } from '@playwright/test';

export const ROOT = join(import.meta.dirname, '..', '..');
export const EXTENSION = join(ROOT, 'dist-e2e');
export const SHOTS = join(ROOT, 'reports', 'e2e');
const FIXTURE = readFileSync(join(import.meta.dirname, 'fixtures', 'whatsapp.html'), 'utf8');

export const TEST_KEY = 'gsk_e2eTestKey0000000000000000000000000000000000000000';

export interface GroqCall {
  path: string;
  body: {
    model?: string;
    messages?: { role: string; content: string }[];
    response_format?: { type: string; json_schema?: { name?: string } };
    reasoning_effort?: string;
  } | null;
}

export interface Harness {
  context: BrowserContext;
  worker: Worker;
  extensionId: string;
  calls: GroqCall[];
  /** The next `times` chat completions answer with this HTTP status and body instead of the canned reply. */
  failNext: (status: number, body: unknown, headers?: Record<string, string>, times?: number) => void;
}

const RATE_HEADERS = {
  'x-ratelimit-limit-requests': '1000',
  'x-ratelimit-remaining-requests': '987',
  'x-ratelimit-limit-tokens': '8000',
  'x-ratelimit-remaining-tokens': '6900',
  'x-ratelimit-reset-requests': '1m26s',
  'x-ratelimit-reset-tokens': '8.2s',
};

const MODELS = {
  object: 'list',
  data: [
    { id: 'openai/gpt-oss-120b', object: 'model', owned_by: 'OpenAI', active: true, context_window: 131072 },
    { id: 'openai/gpt-oss-20b', object: 'model', owned_by: 'OpenAI', active: true, context_window: 131072 },
    { id: 'qwen/qwen3-32b', object: 'model', owned_by: 'Alibaba Cloud', active: true, context_window: 131072 },
    { id: 'whisper-large-v3', object: 'model', owned_by: 'OpenAI', active: true },
  ],
};

/** Canned replies keyed on what the conversation is about. */
function repliesFor(conversation: string): { understanding: string; replies: { label: string; text: string }[] } {
  if (/Picked messages \(oldest first\):/i.test(conversation)) {
    return {
      understanding: 'Rohit wants a PR review and Neha the release notes',
      replies: [
        { label: 'Both today', text: 'PR shaam tak review kar dunga, notes ka draft bhi aaj bhej dunga 👍' },
        { label: 'One by one', text: 'PR abhi dekhta hu, notes kal subah tak pakka' },
        { label: 'Need time', text: 'thoda busy hu, PR kal tak aur notes weekend se pehle?' },
      ],
    };
  }
  if (/Replying to Aman: "flight book/i.test(conversation)) {
    return {
      understanding: 'Aman is asking whether everyone has booked their flight',
      replies: [
        { label: 'Confirm', text: 'haan bhai meri ho gayi ✅' },
        { label: 'Ask others', text: 'meri done, baaki sab ki bhi confirm karo' },
        { label: 'Later', text: 'aaj raat tak kar dunga pakka' },
      ],
    };
  }
  if (/snacks/i.test(conversation)) {
    return {
      understanding: 'Priya is asking who will bring snacks for the train',
      replies: [
        { label: 'Volunteer', text: 'main le aaunga snacks 😎 chips + maggi done' },
        { label: 'Split it', text: 'sab thoda thoda le aao na, main cold drinks laata hu' },
        { label: 'Joke', text: 'jo late aayega wahi laayega 😂' },
      ],
    };
  }
  if (/deck|11 am/i.test(conversation)) {
    return {
      understanding: 'Meera wants to move the call to 11 am',
      replies: [
        { label: 'Agree', text: '11 works for me, see you then!' },
        { label: 'Suggest another', text: 'Could we do 11:30 instead? I have something till 11.' },
        { label: 'Confirm deck', text: 'Sure, 11 it is. Deck will be in your inbox tonight 👍' },
      ],
    };
  }
  return {
    understanding: 'Rahul is asking if you’re coming to the 7 pm movie tomorrow',
    replies: [
      { label: 'Say yes', text: 'haan pakka 🔥 main aa raha, popcorn meri taraf se' },
      { label: 'Ask', text: 'kaunsi movie hai bhai? 7 baje theek hai' },
      { label: 'Not today', text: 'yaar kal nahi ho payega 😕 next time pakka' },
    ],
  };
}

const SUMMARY = {
  gist: ['Release moved to Friday after the payment bug', 'Neha is fixing the bug; QA starts Thursday'],
  forYou: ['Rohit: can you review the payment PR today?', 'Neha: send the release notes draft'],
  todo: ['Release on Friday 6 pm', 'QA sign-off by Thursday'],
};

const STYLE_GUIDE = {
  summary: 'Casual, warm Hinglish texter who keeps it short and playful.',
  traits: ['Mostly lowercase, rarely uses full stops', 'Mixes Hindi and English in the same sentence', 'Uses 🔥 and 😂 for energy'],
  phrases: ['haan pakka', 'bhai', 'scene kya hai'],
  avoid: ['Formal greetings', 'Long paragraphs'],
};

export async function launch(): Promise<Harness> {
  mkdirSync(SHOTS, { recursive: true });
  const profile = mkdtempSync(join(tmpdir(), 'mwra-e2e-'));
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1360, height: 860 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  });

  const calls: GroqCall[] = [];
  let failure: { status: number; body: unknown; headers: Record<string, string>; times: number } | null = null;

  await context.route('https://web.whatsapp.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: FIXTURE }),
  );

  await context.route('https://api.groq.com/**', async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const body = req.method() === 'POST' ? (req.postDataJSON() as GroqCall['body']) : null;
    calls.push({ path, body });
    if (path.endsWith('/models')) {
      await route.fulfill({ status: 200, json: MODELS, headers: RATE_HEADERS });
      return;
    }
    if (failure && !path.endsWith('/models')) {
      const f = failure;
      if (--failure.times <= 0) failure = null;
      await route.fulfill({ status: f.status, json: f.body, headers: f.headers });
      return;
    }
    const schema = body?.response_format?.json_schema?.name ?? '';
    const userText = (body?.messages ?? []).map((m) => m.content).join('\n');
    const isStyle = schema === 'style_guide' || /texting style|style guide/i.test(body?.messages?.[0]?.content ?? '');
    const content = JSON.stringify(
      schema === 'chat_summary' ? SUMMARY : isStyle ? STYLE_GUIDE : repliesFor(userText.split('Conversation').pop() ?? userText),
    );
    await new Promise((r) => setTimeout(r, 350)); // let loading states render
    await route.fulfill({
      status: 200,
      headers: RATE_HEADERS,
      json: {
        id: 'chatcmpl-e2e',
        object: 'chat.completion',
        model: body?.model ?? 'openai/gpt-oss-120b',
        choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 1450, completion_tokens: 160, total_tokens: 1610 },
      },
    });
  });

  let worker = context.serviceWorkers()[0];
  worker ??= await context.waitForEvent('serviceworker');
  const extensionId = new URL(worker.url()).host;

  return {
    context,
    worker,
    extensionId,
    calls,
    failNext: (status, body, headers = {}, times = 1) => {
      failure = { status, body, headers, times };
    },
  };
}

export function extensionPage(h: Harness, page: string): string {
  return `chrome-extension://${h.extensionId}/${page}`;
}

/** The in-page panel (its shadow root is open in the e2e build, so locators pierce it). */
export function panel(page: Page): Locator {
  return page.locator('mwra-root');
}

export async function shot(target: Page | Locator, name: string): Promise<void> {
  await target.screenshot({ path: join(SHOTS, `${name}.png`), animations: 'disabled' });
}

/** Reads the extension's local storage from the service worker (a trusted context). */
export async function storage<T = Record<string, unknown>>(h: Harness): Promise<T> {
  return (await h.worker.evaluate(() => chrome.storage.local.get(null))) as T;
}
