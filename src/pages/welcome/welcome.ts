/** First-run onboarding: value → Groq key → consent → texting style → optional import → done. */
import { GROQ_KEYS_URL, PRODUCT_NAME, SITE_URL, VIBES } from '../../shared/constants.ts';
import { send } from '../../shared/messages.ts';
import type { AppState, LanguagePref, SelfDescription } from '../../shared/types.ts';
import { h } from '../../ui/dom.ts';
import { icon, logo, type IconName } from '../../ui/icons.ts';
import { importer } from '../shared/importer.ts';
import { applyTheme, busy, chip, errorText, formatNumber, seg, switchEl, toast } from '../shared/ui.ts';

type StepId = 'welcome' | 'key' | 'consent' | 'style' | 'import' | 'done';
const STEPS: StepId[] = ['welcome', 'key', 'consent', 'style', 'import', 'done'];

const stage = document.getElementById('stage') as HTMLElement;
const top = document.getElementById('top') as HTMLElement;
let state: AppState;
let step: StepId = 'welcome';
const consent = { chats: true, sent: true, edits: true };
let self: SelfDescription;

function progress(): HTMLElement {
  const index = STEPS.indexOf(step);
  return h(
    'div',
    { class: 'progress', attrs: { 'aria-label': `Step ${index + 1} of ${STEPS.length}` } },
    STEPS.map((_, i) => h('i', { dataset: { state: i < index ? 'done' : i === index ? 'current' : 'todo' } })),
  );
}

function renderTop(): void {
  top.replaceChildren(logo(34), h('span', { class: 'name', text: PRODUCT_NAME }), progress());
}

function go(next: StepId): void {
  step = next;
  renderTop();
  stage.replaceChildren(VIEWS[next]());
  stage.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function nav(back: StepId | null, primary: HTMLElement | null, skip?: { label: string; to: StepId }): HTMLElement {
  return h(
    'div',
    { class: 'nav' },
    back ? h('button', { type: 'button', class: 'btn btn-ghost', on: { click: () => go(back) } }, icon('arrowLeft', 16), 'Back') : null,
    h('span', { class: 'spacer' }),
    skip ? h('button', { type: 'button', class: 'link-btn', text: skip.label, on: { click: () => go(skip.to) } }) : null,
    primary,
  );
}

function primary(label: string, onClick: (btn: HTMLButtonElement) => void, iconName: IconName = 'arrowRight'): HTMLButtonElement {
  const btn = h('button', { type: 'button', class: 'btn btn-primary btn-lg' }, label, icon(iconName, 18, 2.4));
  btn.addEventListener('click', () => onClick(btn));
  return btn;
}

// ------------------------------------------------------------------------------ steps

function welcome(): HTMLElement {
  const value = (iconName: IconName, title: string, text: string): HTMLElement =>
    h('div', { class: 'value' }, h('div', { class: 'v-icon' }, icon(iconName, 18)), h('strong', { text: title }), h('span', { text: text }));
  const mark = logo(84);
  mark.classList.add('hero-logo');
  return h(
    'div',
    { class: 'step' },
    mark,
    h('span', { class: 'eyebrow' }, icon('sparkles', 14), 'Welcome'),
    h('h1', null, 'Replies that sound ', h('span', { class: 'grad-text', text: 'exactly like you' }), '.'),
    h(
      'p',
      { class: 'lead', text: 'Reply AI reads the conversation, learns how you text — your words, Hinglish, emojis and tone — and suggests three replies you can send with one click.' },
    ),
    h(
      'div',
      { class: 'values' },
      value('wand', 'Learns your voice', 'From your own chats and every edit you make.'),
      value('zap', 'Instant', 'Three replies in about a second, right above the message box.'),
      value('shield', 'Private', 'No accounts, no servers of ours. Only when you ask, the open chat goes to Groq.'),
    ),
    nav(null, primary('Get started', () => go(state.hasKey ? 'consent' : 'key'))),
  );
}

function keyStep(): HTMLElement {
  const input = h('input', {
    class: 'input',
    type: 'password',
    placeholder: 'Paste your key (starts with gsk_)',
    attrs: { 'aria-label': 'Groq API key', autocomplete: 'off', spellcheck: 'false' },
  });
  const result = h('div', { class: 'key-result', attrs: { role: 'status' } });
  const reveal = h(
    'button',
    {
      type: 'button',
      class: 'icon-btn',
      attrs: { 'aria-label': 'Show key' },
      on: {
        click: () => {
          input.type = input.type === 'password' ? 'text' : 'password';
          reveal.replaceChildren(icon(input.type === 'password' ? 'eye' : 'eyeOff', 18));
        },
      },
    },
    icon('eye', 18),
  );
  const next = primary(state.hasKey ? 'Continue' : 'Connect', (btn) => {
    if (state.hasKey && !input.value.trim()) {
      go('consent');
      return;
    }
    void (async () => {
      const done = busy(btn, 'Checking your key…');
      input.removeAttribute('aria-invalid');
      result.dataset.kind = '';
      result.replaceChildren();
      try {
        const res = await send('key/set', { key: input.value });
        state = await send('state/get', {});
        result.dataset.kind = 'ok';
        result.replaceChildren(icon('check', 18, 2.6), `Connected — ${res.models.length} models available, ${res.latencyMs} ms`);
        setTimeout(() => go('consent'), 900);
      } catch (err) {
        done();
        input.setAttribute('aria-invalid', 'true');
        result.dataset.kind = 'error';
        result.replaceChildren(icon('alert', 18), errorText(err));
        input.focus();
      }
    })();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') next.click();
  });
  return h(
    'div',
    { class: 'step' },
    h('span', { class: 'eyebrow' }, icon('key', 14), 'Step 1 · Connect the AI'),
    h('h1', { text: 'Get your free Groq key' }),
    h('p', { class: 'lead', text: 'Groq runs the AI that writes your replies — very fast, and free for personal use. It takes about a minute and no card is needed.' }),
    h(
      'ol',
      { class: 'key-steps' },
      h(
        'li',
        null,
        h('span', null, 'Open the Groq console and sign in (Google works)'),
        h('a', { class: 'btn btn-ghost btn-sm', href: GROQ_KEYS_URL, target: '_blank', rel: 'noopener' }, 'Open Groq', icon('external', 14)),
      ),
      h('li', null, h('span', { text: 'Click “Create API Key”, name it “Reply AI”, and copy it' })),
      h('li', null, h('span', { text: 'Paste it below' })),
    ),
    h('div', { class: 'key-row' }, h('div', { class: 'input-group' }, input, reveal)),
    result,
    h('div', { class: 'callout' }, icon('lock', 18), h('span', { text: 'Your key is encrypted and stored only in this browser. It is only ever sent to api.groq.com.' })),
    nav('welcome', next, state.hasKey ? undefined : { label: 'I’ll do this later', to: 'consent' }),
  );
}

function consentStep(): HTMLElement {
  const item = (iconName: IconName, title: string, text: string, key: keyof typeof consent): HTMLElement =>
    h(
      'label',
      { class: 'consent' },
      h('div', { class: 'c-icon' }, icon(iconName, 18)),
      h('div', { class: 'c-body' }, h('strong', { text: title }), h('span', { text: text })),
      switchEl(consent[key], (v) => (consent[key] = v), title),
    );
  const allow = primary('Allow & continue', (btn) => {
    void (async () => {
      const done = busy(btn, 'Saving…');
      try {
        const any = consent.chats || consent.sent || consent.edits;
        await send('settings/update', {
          patch: { learningConsent: any, learnFromChats: consent.chats, learnFromSent: consent.sent, learnFromEdits: consent.edits },
        });
        go('style');
      } catch (err) {
        done();
        toast(errorText(err), 'error');
      }
    })();
  });
  return h(
    'div',
    { class: 'step' },
    h('span', { class: 'eyebrow' }, icon('bulb', 14), 'Step 2 · Your permission'),
    h('h1', { text: 'Let it learn how you text?' }),
    h(
      'p',
      {
        class: 'lead',
        text: 'To sound like you, Reply AI needs to see how you actually write. With your permission it reads your own messages in WhatsApp Web, on this device only.',
      },
    ),
    h(
      'div',
      { class: 'consent-list' },
      item('message', 'Chats I open', 'Learn from my messages already on screen in chats I open.', 'chats'),
      item('send', 'What I send', 'Remember each message I send while it’s active.', 'sent'),
      item('pencil', 'My edits', 'Notice how I change suggestions before sending.', 'edits'),
    ),
    h(
      'div',
      { class: 'callout brand' },
      icon('shield', 18),
      h(
        'span',
        null,
        'What it learns is stored only in this browser — we have no servers. When you ask for replies, the open chat’s recent messages go to Groq, the AI service that writes them, with phone numbers, e-mails and links masked first. For office or government work, check your organisation’s rules on AI tools, and pause Reply AI for confidential chats. ',
        h('a', { href: `${SITE_URL}/privacy`, target: '_blank', rel: 'noopener', text: 'Privacy policy' }),
      ),
    ),
    nav(state.hasKey ? 'welcome' : 'key', allow, { label: 'Not now', to: 'style' }),
  );
}

function styleStep(): HTMLElement {
  const notes = h('textarea', { class: 'textarea', value: self.notes, maxLength: 400, placeholder: 'Optional — e.g. I say “bhai” a lot, never use full stops, reply with voice notes when lazy 😅' });
  const names = h('input', {
    class: 'input',
    type: 'text',
    value: (self.names ?? []).join(', '),
    maxLength: 160,
    placeholder: 'e.g. Mannu, Manish, MY bhai',
    attrs: { 'aria-label': 'Names people call you, separated by commas', autocomplete: 'off', spellcheck: 'false' },
  });
  const next = primary('Continue', (btn) => {
    void (async () => {
      const done = busy(btn, 'Saving…');
      try {
        self.notes = notes.value;
        self.names = names.value.split(',').map((n) => n.trim()).filter(Boolean);
        state = await send('style/update', { self });
        go('import');
      } catch (err) {
        done();
        toast(errorText(err), 'error');
      }
    })();
  });
  return h(
    'div',
    { class: 'step' },
    h('span', { class: 'eyebrow' }, icon('user', 14), 'Step 3 · Your style'),
    h('h1', { text: 'How do you usually text?' }),
    h('p', { class: 'lead', text: 'A quick head start. Reply AI refines this automatically as it learns from your real messages.' }),
    h(
      'div',
      { class: 'q' },
      h('span', { class: 'label', text: 'Language' }),
      seg<LanguagePref>(
        [
          { value: 'hinglish', label: 'Hinglish' },
          { value: 'english', label: 'English' },
          { value: 'hindi', label: 'हिंदी Hindi' },
          { value: 'auto', label: 'Depends on the chat' },
        ],
        self.language,
        (v) => (self.language = v),
        'Language',
      ),
    ),
    h(
      'div',
      { class: 'q' },
      h('span', { class: 'label', text: 'Emojis' }),
      seg(
        [
          { value: 'none', label: 'Hardly ever' },
          { value: 'some', label: 'Sometimes 🙂' },
          { value: 'lots', label: 'All the time 😂🔥' },
        ] as const,
        self.emoji,
        (v) => (self.emoji = v),
        'Emojis',
      ),
    ),
    h(
      'div',
      { class: 'q' },
      h('span', { class: 'label', text: 'Message length' }),
      seg(
        [
          { value: 'short', label: 'Short & quick' },
          { value: 'medium', label: 'A sentence or two' },
          { value: 'long', label: 'Detailed' },
        ] as const,
        self.length,
        (v) => (self.length = v),
        'Length',
      ),
    ),
    h(
      'div',
      { class: 'q' },
      h('span', { class: 'label', text: 'In Hindi, you say' }),
      seg(
        [
          { value: 'auto', label: 'Work it out' },
          { value: 'female', label: '“main aa rahi hu”' },
          { value: 'male', label: '“main aa raha hu”' },
          { value: 'neutral', label: 'Keep it neutral' },
        ] as const,
        self.gender,
        (v) => (self.gender = v),
        'Verb forms Reply AI uses for you in Hindi',
      ),
    ),
    h(
      'div',
      { class: 'q' },
      h('span', { class: 'label', text: 'What people call you (so groups know when it’s you)' }),
      names,
    ),
    h(
      'div',
      { class: 'q' },
      h('span', { class: 'label', text: 'Your vibe (pick any)' }),
      h(
        'div',
        { class: 'chips' },
        VIBES.map((v) => chip(v, self.vibes.includes(v), (on) => (self.vibes = on ? [...self.vibes, v] : self.vibes.filter((x) => x !== v)))),
      ),
    ),
    h('div', { class: 'q' }, h('span', { class: 'label', text: 'Anything else?' }), notes),
    nav('consent', next),
  );
}

function importStep(): HTMLElement {
  let imported = 0;
  const next = primary('Continue', () => void finish());
  return h(
    'div',
    { class: 'step' },
    h('span', { class: 'eyebrow' }, icon('upload', 14), 'Step 4 · Optional boost'),
    h('h1', { text: 'Teach it with a real chat' }),
    h(
      'p',
      {
        class: 'lead',
        text: 'Import a WhatsApp chat export from someone you talk to a lot and your replies will sound like you from day one. Skip it and Reply AI learns as you chat instead.',
      },
    ),
    importer((added) => {
      imported += added;
      next.replaceChildren(imported > 0 ? 'Continue' : 'Skip', icon('arrowRight', 18, 2.4));
    }),
    nav('style', next, { label: 'I’ll let it learn as I chat', to: 'done' }),
  );
}

async function finish(): Promise<void> {
  try {
    await send('settings/update', { patch: { onboarded: true } });
    state = await send('state/get', {});
    if (state.hasKey && state.corpusSize >= 15) {
      // Build the AI style guide right away so the first suggestions are personal.
      void send('style/analyze', {}).catch(() => undefined);
    }
  } catch (err) {
    toast(errorText(err), 'error');
  }
  go('done');
}

function confetti(): void {
  const colors = ['#8b5cf6', '#6366f1', '#14b8a6', '#f59e0b', '#ec4899'];
  const layer = h('div', { class: 'confetti', attrs: { 'aria-hidden': 'true' } });
  for (let i = 0; i < 70; i++) {
    const piece = h('i');
    piece.style.setProperty('left', `${Math.random() * 100}%`);
    piece.style.setProperty('background', colors[i % colors.length] as string);
    piece.style.setProperty('--dx', `${(Math.random() - 0.5) * 200}px`);
    piece.style.setProperty('--rot', `${Math.random() * 720}deg`);
    piece.style.setProperty('animation-delay', `${Math.random() * 0.5}s`);
    layer.append(piece);
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 3500);
}

function done(): HTMLElement {
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) confetti();
  void send('settings/update', { patch: { onboarded: true } }).catch(() => undefined);
  const tip = (iconName: IconName, text: string | Node): HTMLElement => h('div', { class: 'tip' }, icon(iconName, 18), h('span', null, text));
  const kb = (...keys: string[]): DocumentFragment => {
    const f = document.createDocumentFragment();
    keys.forEach((k, i) => {
      if (i) f.append(' + ');
      f.append(h('kbd', { text: k }));
    });
    return f;
  };
  return h(
    'div',
    { class: 'step' },
    h('span', { class: 'eyebrow' }, icon('check', 14, 2.6), 'All set'),
    h('h1', null, 'You’re ready. ', h('span', { class: 'grad-text', text: 'Go reply like you.' })),
    h(
      'p',
      {
        class: 'lead',
        text: state.hasKey
          ? 'Open any chat in WhatsApp Web and tap “Replies” above the message box. Pick one, tweak it if you like, press Enter.'
          : 'One thing left: add your free Groq key in settings, then open WhatsApp Web.',
      },
    ),
    h(
      'div',
      { class: 'demo', attrs: { 'aria-hidden': 'true' } },
      h('div', { class: 'bubbles' }, h('div', { class: 'bubble', text: 'kal movie chal rahe ho? 🍿' }), h('div', { class: 'bubble', text: 'tickets 7 baje ke hain' })),
      h(
        'div',
        { class: 'demo-panel' },
        h('div', { class: 'dp-head' }, logo(18), h('strong', { text: 'Reply AI' }), '· They’re asking if you’re in for the 7pm movie'),
        h(
          'div',
          { class: 'demo-cards' },
          h('div', { class: 'demo-card' }, h('b', { text: 'Say yes' }), h('div', { text: 'haan pakka, main aa raha 🔥' })),
          h('div', { class: 'demo-card' }, h('b', { text: 'Ask' }), h('div', { text: 'kaunsi movie hai bhai?' })),
          h('div', { class: 'demo-card' }, h('b', { text: 'Not today' }), h('div', { text: 'yaar aaj nahi ho payega 😕 next time pakka' })),
        ),
      ),
    ),
    h(
      'div',
      { class: 'tips' },
      tip('keyboard', h('span', null, kb('Alt', 'R'), ' opens suggestions, ', h('span', { class: 'nowrap' }, kb('Alt', '1'), ' – ', h('kbd', { text: '3' })), ' inserts one')),
      tip('pointer', 'With the panel open, click a message to answer that one. Click a few, and one reply answers them all'),
      tip('pencil', 'Type what the reply should say in the box under the suggestions, like “say yes but after 7”'),
      tip('sparkles', 'Pin Reply AI: click the puzzle icon in Chrome’s toolbar → 📌'),
    ),
    state.corpusSize > 0 ? h('div', { class: 'callout' }, icon('bulb', 18), h('span', { text: `Already learned from ${formatNumber(state.corpusSize)} of your messages.` })) : null,
    h(
      'div',
      { class: 'nav' },
      h('button', { type: 'button', class: 'btn btn-ghost', on: { click: () => void send('open/options', { section: state.hasKey ? 'style' : 'ai' }) } }, icon('settings', 16), 'Settings'),
      h('span', { class: 'spacer' }),
      h(
        'a',
        { class: 'btn btn-primary btn-lg', href: 'https://web.whatsapp.com/', rel: 'noopener' },
        'Open WhatsApp Web',
        icon('arrowRight', 18, 2.4),
      ),
    ),
  );
}

const VIEWS: Record<StepId, () => HTMLElement> = {
  welcome,
  key: keyStep,
  consent: consentStep,
  style: styleStep,
  import: importStep,
  done,
};

async function main(): Promise<void> {
  state = await send('state/get', {});
  applyTheme(state.settings.theme);
  self = { ...state.profile.self, vibes: [...state.profile.self.vibes] };
  if (self.language === 'auto' && !state.settings.onboarded) self.language = 'hinglish';
  consent.chats = state.settings.learningConsent ? state.settings.learnFromChats : true;
  consent.sent = state.settings.learningConsent ? state.settings.learnFromSent : true;
  consent.edits = state.settings.learningConsent ? state.settings.learnFromEdits : true;
  (document.getElementById('fine') as HTMLElement).textContent =
    `${PRODUCT_NAME} is independent and not affiliated with WhatsApp or Meta. Suggestions are never sent automatically — you always press Enter yourself.`;
  go('welcome');
}

void main();
