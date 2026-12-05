/** Toolbar popup: status at a glance, one-tap suggestions, style strength and quick settings. */
import { SITE_URL, TONES, RECOMMENDED_MODELS } from '../../shared/constants.ts';
import { send, type TabCommand } from '../../shared/messages.ts';
import { describeLanguage, strengthLabel } from '../../shared/style.ts';
import type { AppState, Tone } from '../../shared/types.ts';
import { h, replace } from '../../ui/dom.ts';
import { icon, logo } from '../../ui/icons.ts';
import { applyTheme, errorText, formatNumber, plural, switchEl, toast } from '../shared/ui.ts';

const WHATSAPP = 'https://web.whatsapp.com/';
const app = document.getElementById('app') as HTMLElement;

async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function openWhatsApp(): Promise<void> {
  const tabs = await chrome.tabs.query({ url: `${WHATSAPP}*` });
  const tab = tabs[0];
  if (tab?.id !== undefined) {
    await chrome.tabs.update(tab.id, { active: true });
    if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: WHATSAPP });
  }
  window.close();
}

async function suggestInTab(tabId: number): Promise<void> {
  const cmd: TabCommand = { type: 'panel/suggest' };
  try {
    await chrome.tabs.sendMessage(tabId, cmd);
    window.close();
  } catch {
    toast('Refresh WhatsApp Web once so Reply AI can load there.', 'error', 4000);
  }
}

function modelName(id: string): string {
  return RECOMMENDED_MODELS.find((m) => m.id === id)?.name ?? id.split('/').pop() ?? id;
}

function hero(state: AppState, onWhatsApp: boolean, tabId: number | undefined): HTMLElement {
  if (!state.hasKey || !state.settings.onboarded) {
    const item = (done: boolean, text: string): HTMLElement =>
      h('div', { class: 'check-item', dataset: { done: String(done) } }, h('span', { class: 'tick' }, done ? icon('check', 13, 3) : null), text);
    return h(
      'section',
      { class: 'hero' },
      h('h2', { text: 'Let’s get you set up' }),
      h('p', { text: 'Two quick steps and your replies will sound like you.' }),
      h(
        'div',
        { class: 'checklist' },
        item(state.hasKey, 'Connect your free Groq key'),
        item(state.settings.onboarded && (state.settings.learningConsent || state.corpusSize > 0), 'Teach it how you text'),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'btn',
          on: {
            click: () => {
              void send('open/welcome', {}).then(() => window.close());
            },
          },
        },
        'Finish setup',
        icon('arrowRight', 16, 2.4),
      ),
    );
  }
  if (!state.settings.enabled) {
    return h(
      'section',
      { class: 'hero' },
      h('h2', { text: 'Reply AI is paused' }),
      h('p', { text: 'Turn it back on to see suggestions in WhatsApp Web.' }),
      h('button', { type: 'button', class: 'btn', on: { click: () => void toggleEnabled(true) } }, icon('play', 16), 'Resume'),
    );
  }
  if (onWhatsApp && tabId !== undefined) {
    return h(
      'section',
      { class: 'hero' },
      h('h2', { text: 'Ready when you are' }),
      h('p', { text: 'Open a chat and get three replies in your own voice.' }),
      h('button', { type: 'button', class: 'btn', on: { click: () => void suggestInTab(tabId) } }, icon('sparkles', 16), 'Suggest replies now'),
      h('div', { class: 'hint' }, 'or press ', h('kbd', { text: 'Alt' }), '+', h('kbd', { text: 'R' }), ' in WhatsApp'),
    );
  }
  return h(
    'section',
    { class: 'hero' },
    h('h2', { text: 'Open WhatsApp Web' }),
    h('p', { text: 'Reply AI works inside web.whatsapp.com. Open a chat and tap “Replies”.' }),
    h('button', { type: 'button', class: 'btn', on: { click: () => void openWhatsApp() } }, icon('message', 16), 'Open WhatsApp Web'),
  );
}

function styleCard(state: AppState): HTMLElement {
  const stats = state.profile.stats;
  const traits: HTMLElement[] = [];
  const trait = (label: string, value: string): HTMLElement => h('span', { class: 'trait' }, label, ' ', h('b', { text: value }));
  if (stats && stats.sampleSize >= 10) {
    const roman = stats.language.hinglish + stats.language.hindiRoman;
    const other = stats.language.other ?? 0;
    const [langName, langShare] = roman >= 0.2 ? ['Hinglish', roman] : other >= 0.35 ? ['Indian language', other] : ['English', stats.language.english];
    traits.push(trait(langName, `${Math.round(langShare * 100)}%`));
    traits.push(trait('~', `${Math.max(1, Math.round(stats.medianWords))} words`));
    if (stats.topEmojis.length) traits.push(h('span', { class: 'trait', text: stats.topEmojis.slice(0, 4).join(' ') }));
    if (stats.lowercaseStart >= 0.7) traits.push(h('span', { class: 'trait', text: 'lowercase' }));
    if (stats.laugh) traits.push(h('span', { class: 'trait', text: stats.laugh }));
  }
  const ring = h('div', { class: 'ring' }, h('span', { text: String(state.styleStrength) }));
  ring.style.setProperty('--p', String(state.styleStrength));
  const subtitle =
    state.corpusSize > 0
      ? `Learned from ${plural(state.corpusSize, 'message')}${state.editPrefs.edits ? ` · ${plural(state.editPrefs.edits, 'edit')}` : ''}`
      : state.settings.learningConsent
        ? 'Open a few chats and it starts learning'
        : 'Style learning is off';
  return h(
    'section',
    { class: 'panel' },
    h(
      'div',
      { class: 'panel-head' },
      h('h3', { text: 'Your style' }),
      h('button', { type: 'button', class: 'link-btn', text: 'Details', on: { click: () => void openOptions('style') } }),
    ),
    h('div', { class: 'strength' }, ring, h('div', { class: 's-text' }, h('strong', { text: strengthLabel(state.styleStrength) }), h('span', { text: subtitle }))),
    traits.length ? h('div', { class: 'traits', attrs: { title: stats ? describeLanguage(stats) : '' } }, traits) : null,
  );
}

async function toggleEnabled(enabled: boolean): Promise<void> {
  try {
    await send('settings/update', { patch: { enabled } });
    await render();
  } catch (err) {
    toast(errorText(err), 'error');
  }
}

async function openOptions(section: string): Promise<void> {
  await send('open/options', { section });
  window.close();
}

function controls(state: AppState): HTMLElement {
  const tone = h(
    'select',
    {
      class: 'select',
      attrs: { 'aria-label': 'Default tone' },
      on: {
        change: (e) => {
          const value = (e.currentTarget as HTMLSelectElement).value as Tone;
          void send('settings/update', { patch: { defaultTone: value } }).then(() => toast('Default tone saved'));
        },
      },
    },
    TONES.map((t) => h('option', { value: t.id, text: `${t.emoji}  ${t.label}`, selected: t.id === state.settings.defaultTone })),
  );
  const learningOn = state.settings.learningConsent && (state.settings.learnFromChats || state.settings.learnFromSent || state.settings.learnFromEdits);
  return h(
    'section',
    { class: 'panel rows' },
    h('div', { class: 'row' }, h('div', { class: 'r-body' }, h('div', { class: 'r-title', text: 'Default tone' }), h('div', { class: 'r-help', text: 'You can change it per chat' })), tone),
    h(
      'div',
      { class: 'row' },
      h('div', { class: 'r-body' }, h('div', { class: 'r-title', text: 'Show on WhatsApp Web' }), h('div', { class: 'r-help', text: 'The “Replies” button above the message box' })),
      switchEl(state.settings.enabled, (v) => void toggleEnabled(v), 'Show on WhatsApp Web'),
    ),
    h(
      'div',
      { class: 'row' },
      h(
        'div',
        { class: 'r-body' },
        h('div', { class: 'r-title', text: 'Keep learning my style' }),
        h('div', { class: 'r-help', text: learningOn ? 'From chats you open and what you send' : 'Off — turn on in settings' }),
      ),
      state.settings.learningConsent
        ? switchEl(learningOn, (v) => void send('settings/update', { patch: { learnFromChats: v, learnFromSent: v, learnFromEdits: v } }).then(render), 'Keep learning my style')
        : h('button', { type: 'button', class: 'btn btn-sm btn-ghost', text: 'Set up', on: { click: () => void openOptions('learning') } }),
    ),
  );
}

function usage(state: AppState): HTMLElement {
  const u = state.usage;
  const rl = u.rateLimit;
  const fresh = rl && Date.now() - rl.updatedAt < 6 * 60 * 60 * 1000;
  return h(
    'section',
    { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h3', { text: 'Today' }), h('span', { class: 'badge', text: modelName(state.settings.model) })),
    h(
      'div',
      { class: 'usage' },
      h('div', { class: 'stat' }, h('strong', { text: formatNumber(u.requests) }), h('span', { text: 'suggestions' })),
      h('div', { class: 'stat' }, h('strong', { text: formatNumber(u.insertions) }), h('span', { text: 'replies used' })),
      h('div', { class: 'stat', attrs: { title: 'Tokens are how the AI measures text: roughly one per short English word, more for Hindi and other Indian scripts.' } }, h('strong', { text: formatNumber(u.tokens) }), h('span', { text: 'tokens' })),
    ),
    fresh && rl.remainingRequests !== undefined
      ? h(
          'div',
          { class: 'quota' },
          h('span', { text: 'Groq free quota left today' }),
          h('strong', { text: `${formatNumber(rl.remainingRequests)}${rl.limitRequests ? ` / ${formatNumber(rl.limitRequests)}` : ''} requests` }),
        )
      : null,
  );
}

async function render(): Promise<void> {
  try {
    const [state, tab] = await Promise.all([send('state/get', {}), activeTab()]);
    applyTheme(state.settings.theme);
    const onWhatsApp = (tab?.url ?? '').startsWith(WHATSAPP);
    const pill = !state.hasKey
      ? h('span', { class: 'status-pill warn' }, h('span', { class: 'dot' }), 'Setup needed')
      : !state.settings.enabled
        ? h('span', { class: 'status-pill off' }, h('span', { class: 'dot' }), 'Paused')
        : h('span', { class: 'status-pill ok' }, h('span', { class: 'dot' }), 'Ready');
    replace(
      app,
      h(
        'header',
        { class: 'top' },
        logo(34),
        h('div', { class: 'title' }, h('strong', { text: 'My WhatsApp Reply AI' }), h('span', { text: `v${state.version}` })),
        pill,
        h('button', { type: 'button', class: 'icon-btn', attrs: { 'aria-label': 'Settings', title: 'Settings' }, on: { click: () => void openOptions('') } }, icon('settings', 18)),
      ),
      hero(state, onWhatsApp, tab?.id),
      state.hasKey ? styleCard(state) : null,
      state.hasKey ? controls(state) : null,
      state.hasKey ? usage(state) : null,
      h(
        'footer',
        { class: 'foot' },
        h('a', { href: `${SITE_URL}/setup`, target: '_blank', rel: 'noopener', text: 'Help' }),
        '·',
        h('button', { type: 'button', text: 'Shortcuts', on: { click: () => void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }) } }),
        '·',
        h('a', { href: `${SITE_URL}/privacy`, target: '_blank', rel: 'noopener', text: 'Privacy' }),
      ),
    );
    app.setAttribute('aria-busy', 'false');
  } catch (err) {
    app.replaceChildren(h('section', { class: 'panel' }, h('strong', { text: 'Couldn’t load' }), h('p', { class: 'muted', text: errorText(err) })));
  }
}

void render();
