/** Settings dashboard: Groq key & model, style profile, learning, chats, reply preferences, privacy. */
import {
  GROQ_KEYS_URL,
  GROQ_LIMITS_URL,
  PRODUCT_NAME,
  RECOMMENDED_MODELS,
  SITE_URL,
  TONES,
  VIBES,
} from '../../shared/constants.ts';
import { send } from '../../shared/messages.ts';
import { describeEditPrefs, describeLanguage, strengthLabel } from '../../shared/style.ts';
import type { AppState, ContactProfile, Example, LanguagePref, LengthPref, ModelInfo, SelfDescription, Settings, Tone } from '../../shared/types.ts';
import { h } from '../../ui/dom.ts';
import { icon, logo, type IconName } from '../../ui/icons.ts';
import { importer } from '../shared/importer.ts';
import { applyTheme, busy, chip, confirmDialog, download, errorText, formatNumber, seg, setting, switchEl, timeAgo, toast, watchSystemTheme } from '../shared/ui.ts';

type SectionId = 'style' | 'learning' | 'chats' | 'ai' | 'replies' | 'privacy' | 'about';

const SECTIONS: { id: SectionId; label: string; icon: IconName }[] = [
  { id: 'style', label: 'My style', icon: 'sparkles' },
  { id: 'learning', label: 'Learning', icon: 'bulb' },
  { id: 'chats', label: 'Chats', icon: 'users' },
  { id: 'ai', label: 'Groq & model', icon: 'cpu' },
  { id: 'replies', label: 'Replies & shortcuts', icon: 'sliders' },
  { id: 'privacy', label: 'Privacy & data', icon: 'shield' },
  { id: 'about', label: 'About', icon: 'info' },
];

const content = document.getElementById('content') as HTMLElement;
const nav = document.getElementById('nav') as HTMLElement;
let state: AppState;
let current: SectionId = 'style';
let models: ModelInfo[] | null = null;

async function load(): Promise<AppState> {
  state = await send('state/get', {});
  applyTheme(state.settings.theme);
  return state;
}

async function update(patch: Partial<Settings>, message = 'Saved'): Promise<void> {
  try {
    state.settings = await send('settings/update', { patch });
    applyTheme(state.settings.theme);
    if (message) toast(message);
  } catch (err) {
    toast(errorText(err), 'error');
  }
}

function head(title: string, text: string): HTMLElement {
  return h('div', { class: 'section-head' }, h('h1', { text: title }), h('p', { text }));
}

function block(iconName: IconName, title: string, text: string, ...children: (Node | null)[]): HTMLElement {
  return h(
    'section',
    { class: 'card block' },
    h(
      'div',
      { class: 'block-head' },
      h('div', { class: 'bh-icon' }, icon(iconName, 20)),
      h('div', { class: 'bh-body' }, h('h2', { text: title }), text ? h('p', { text }) : null),
    ),
    ...children,
  );
}

// ------------------------------------------------------------------------------ My style

function styleSection(): HTMLElement {
  const p = state.profile;
  const stats = p.stats;
  const ring = h('div', { class: 'big-ring' }, h('span', { text: String(state.styleStrength) }));
  ring.style.setProperty('--p', String(state.styleStrength));
  const analyse = h('button', { type: 'button', class: 'btn' }, icon('wand', 16), p.guide ? 'Re-analyse my style' : 'Analyse my style');
  analyse.addEventListener('click', () => {
    void (async () => {
      const done = busy(analyse, 'Analysing…');
      try {
        state = await send('style/analyze', {});
        toast('Style profile updated');
        render();
      } catch (err) {
        done();
        toast(errorText(err), 'error', 5000);
      }
    })();
  });

  const hero = h(
    'div',
    { class: 'style-hero' },
    ring,
    h(
      'div',
      { class: 'sh-body' },
      h('h2', { text: strengthLabel(state.styleStrength) }),
      h(
        'p',
        {
          text:
            state.corpusSize === 0
              ? 'Turn on learning or import a chat so Reply AI can learn how you text.'
              : 'The more you chat, the more your suggestions sound like you.',
        },
      ),
      h(
        'div',
        { class: 'sh-stats' },
        h('div', null, h('strong', { text: formatNumber(state.corpusSize) }), 'messages learned'),
        h('div', null, h('strong', { text: formatNumber(state.editPrefs.edits + state.editPrefs.acceptedAsIs) }), 'replies reviewed'),
        h('div', null, h('strong', { text: formatNumber(state.contactsCount) }), 'chats'),
      ),
    ),
    analyse,
  );

  // Habit tiles
  const tiles: HTMLElement[] = [];
  const tile = (iconName: IconName, label: string, value: string | Node, help: string | Node = ''): HTMLElement =>
    h('div', { class: 'tile' }, h('div', { class: 't-label' }, icon(iconName, 15), label), h('div', { class: 't-value' }, value), help ? h('div', { class: 't-help' }, help) : null);
  if (stats && stats.sampleSize >= 5) {
    const l = stats.language;
    const parts: [string, number, string][] = [
      ['English', l.english, '#6366f1'],
      ['Hinglish', l.hinglish, '#8b5cf6'],
      ['Roman Hindi', l.hindiRoman, '#14b8a6'],
      ['हिंदी', l.devanagari, '#f59e0b'],
      ['Other Indian', l.other ?? 0, '#ec4899'],
    ];
    const bar = h('div', { class: 'lang-bar' });
    for (const [, v, color] of parts) {
      const seg = h('span');
      seg.style.setProperty('width', `${Math.round(v * 100)}%`);
      seg.style.setProperty('background', color);
      bar.append(seg);
    }
    const legend = h(
      'div',
      { class: 'legend' },
      parts
        .filter(([, v]) => v > 0.01)
        .map(([name, v, color]) => {
          const sw = h('i');
          sw.style.setProperty('background', color);
          return h('span', null, sw, `${name} ${Math.round(v * 100)}%`);
        }),
    );
    tiles.push(h('div', { class: 'tile' }, h('div', { class: 't-label' }, icon('globe', 15), 'Language mix'), h('div', { class: 't-value', text: describeLanguage(stats).split(':')[0] ?? '' }), bar, legend));
    tiles.push(
      tile('ruler', 'Typical length', `${Math.max(1, Math.round(stats.p25Words))}–${Math.max(1, Math.round(stats.p75Words))} words`, `Median ${Math.round(stats.medianWords)} words per message`),
    );
    tiles.push(
      tile(
        'smile',
        'Emojis',
        `${Math.round(stats.emojiRate * 100)}% of messages`,
        stats.topEmojis.length ? h('div', { class: 'emoji-row', text: stats.topEmojis.slice(0, 6).join(' ') }) : 'Rarely uses emojis',
      ),
    );
    tiles.push(
      tile(
        'pencil',
        'Writing habits',
        stats.lowercaseStart >= 0.6 ? 'mostly lowercase' : 'Capitalised',
        `${Math.round(stats.endsWithPeriod * 100)}% end with “.” · ${Math.round(stats.exclaimRate * 100)}% use “!”${stats.ellipsisRate > 0.1 ? ' · loves “...”' : ''}`,
      ),
    );
    tiles.push(tile('message', 'Laughs with', stats.laugh ?? 'Not seen yet', stats.elongationRate > 0.05 ? 'Stretches words (sooo)' : ''));
    tiles.push(
      tile(
        'zap',
        'Slang & short forms',
        stats.shortForms.length ? stats.shortForms.slice(0, 6).join(', ') : 'None yet',
        stats.signatureWords.length ? `Signature words: ${stats.signatureWords.slice(0, 6).join(', ')}` : '',
      ),
    );
  }

  // Guide editor
  const guide = h('textarea', {
    class: 'textarea guide',
    value: p.guide,
    placeholder:
      'Your style guide appears here after analysis. You can also write it yourself, e.g.\n\nTexts in casual Hinglish, mostly lowercase, no full stops. Uses "bro", "scene kya hai", 😂 and 🙏. Short replies, often 2–6 words.',
    attrs: { 'aria-label': 'Style guide', spellcheck: 'false' },
  });
  const save = h('button', { type: 'button', class: 'btn btn-primary' }, icon('check', 16, 2.4), 'Save guide');
  save.addEventListener('click', () => {
    void send('style/update', { guide: guide.value })
      .then((s) => {
        state = s;
        toast('Style guide saved');
        render();
      })
      .catch((err: unknown) => toast(errorText(err), 'error'));
  });
  const source =
    p.guideSource === 'ai'
      ? h('span', { class: 'badge' }, icon('sparkles', 12), `Written by AI from ${formatNumber(p.analyzedCorpusSize)} messages · ${timeAgo(p.analyzedAt)}`)
      : p.guideSource === 'user'
        ? h('span', { class: 'badge ok' }, icon('pencil', 12), 'Edited by you — auto-refresh keeps your version')
        : h('span', { class: 'badge warn' }, 'Not created yet');

  return h(
    'div',
    { class: 'section' },
    head('My style', 'Everything Reply AI knows about how you text. It all lives on this device, and you can edit any of it.'),
    hero,
    tiles.length ? h('div', { class: 'grid-3' }, tiles) : null,
    block(
      'book',
      'Style guide',
      'The instructions the AI follows to write like you. Edit freely — your words win over the automatic analysis.',
      h('div', { class: 'guide-meta' }, source),
      guide,
      h('div', { class: 'guide-actions' }, save),
    ),
    selfBlock(),
  );
}

function selfBlock(): HTMLElement {
  const self: SelfDescription = { ...state.profile.self, vibes: [...state.profile.self.vibes] };
  const notes = h('textarea', { class: 'textarea', value: self.notes, maxLength: 400, placeholder: 'e.g. I reply late at night, use “bhai” a lot, never use full stops 😅' });
  const names = h('input', {
    class: 'input',
    type: 'text',
    value: (self.names ?? []).join(', '),
    maxLength: 160,
    placeholder: 'e.g. Mannu, Manish, MY bhai',
    attrs: { 'aria-label': 'Names people call you, separated by commas', autocomplete: 'off', spellcheck: 'false' },
  });
  const save = h('button', { type: 'button', class: 'btn btn-primary' }, icon('check', 16, 2.4), 'Save');
  save.addEventListener('click', () => {
    self.notes = notes.value;
    self.names = names.value.split(',').map((n) => n.trim()).filter(Boolean);
    void send('style/update', { self })
      .then((s) => {
        state = s;
        toast('Saved');
      })
      .catch((err: unknown) => toast(errorText(err), 'error'));
  });
  return block(
    'user',
    'How you describe yourself',
    'Used until Reply AI has learned enough from your real messages. “In Hindi, I say” and your names always apply.',
    h(
      'div',
      { class: 'field' },
      h('span', { class: 'label', text: 'What people call you' }),
      names,
      h('span', { class: 'help', text: 'Your name and nicknames, separated by commas. In groups, messages that use them (or @mention you) are treated as meant for you, and “Catch me up” lists what they ask of you.' }),
    ),
    h(
      'div',
      { class: 'grid-2' },
      h(
        'div',
        { class: 'field' },
        h('span', { class: 'label', text: 'I usually text in' }),
        seg<LanguagePref>(
          [
            { value: 'hinglish', label: 'Hinglish' },
            { value: 'english', label: 'English' },
            { value: 'hindi', label: 'हिंदी Hindi' },
            { value: 'auto', label: 'A mix' },
          ],
          self.language,
          (v) => (self.language = v),
          'Language',
        ),
      ),
      h(
        'div',
        { class: 'field' },
        h('span', { class: 'label', text: 'Emojis' }),
        seg(
          [
            { value: 'none', label: 'Rarely' },
            { value: 'some', label: 'Sometimes' },
            { value: 'lots', label: 'Lots 😍' },
          ] as const,
          self.emoji,
          (v) => (self.emoji = v),
          'Emojis',
        ),
      ),
      h(
        'div',
        { class: 'field' },
        h('span', { class: 'label', text: 'My messages are' }),
        seg(
          [
            { value: 'short', label: 'Short' },
            { value: 'medium', label: 'Medium' },
            { value: 'long', label: 'Detailed' },
          ] as const,
          self.length,
          (v) => (self.length = v),
          'Length',
        ),
      ),
      h(
        'div',
        { class: 'field' },
        h('span', { class: 'label', text: 'In Hindi, I say' }),
        seg(
          [
            { value: 'auto', label: 'Detect it' },
            { value: 'female', label: '“aa rahi hu”' },
            { value: 'male', label: '“aa raha hu”' },
            { value: 'neutral', label: 'Keep neutral' },
          ] as const,
          self.gender,
          (v) => (self.gender = v),
          'Verb forms Reply AI uses for you in Hindi',
        ),
      ),
      h(
        'div',
        { class: 'field' },
        h('span', { class: 'label', text: 'My vibe' }),
        h(
          'div',
          { class: 'chips' },
          VIBES.map((v) =>
            chip(v, self.vibes.includes(v), (on) => {
              self.vibes = on ? [...self.vibes, v] : self.vibes.filter((x) => x !== v);
            }),
          ),
        ),
      ),
    ),
    h('div', { class: 'field' }, h('span', { class: 'label', text: 'Anything else about how you text?' }), notes),
    h('div', { class: 'guide-actions' }, save),
  );
}

// ------------------------------------------------------------------------------ Learning

function learningSection(): HTMLElement {
  const s = state.settings;
  const consent = s.learningConsent;
  const toggles = h(
    'div',
    null,
    setting(
      'Learn from chats I open',
      'Reads your own messages already on screen in a chat you open, plus what they replied to.',
      switchEl(s.learnFromChats, (v) => void update({ learnFromChats: v }), 'Learn from chats I open', !consent),
    ),
    setting('Learn from what I send', 'Remembers each message you send while Reply AI is active.', switchEl(s.learnFromSent, (v) => void update({ learnFromSent: v }), 'Learn from what I send', !consent)),
    setting(
      'Learn from my edits',
      'When you tweak a suggestion before sending, Reply AI notices what you changed.',
      switchEl(s.learnFromEdits, (v) => void update({ learnFromEdits: v }), 'Learn from my edits', !consent),
    ),
    setting(
      'Refresh my style profile automatically',
      'Re-analyses your style about once a day as it learns more (uses one Groq request).',
      switchEl(s.autoRefreshStyle, (v) => void update({ autoRefreshStyle: v }), 'Refresh style automatically', !consent),
    ),
  );

  const consentBlock = consent
    ? block(
        'bulb',
        'Style learning is on',
        'Everything learned is stored only on this device. Turn individual sources on or off below.',
        toggles,
        h(
          'div',
          { class: 'guide-actions' },
          h('button', {
            type: 'button',
            class: 'btn btn-ghost btn-sm',
            text: 'Turn off all learning',
            on: { click: () => void update({ learningConsent: false, learnFromChats: false, learnFromSent: false, learnFromEdits: false }, 'Learning turned off').then(render) },
          }),
        ),
      )
    : block(
        'bulb',
        'Let Reply AI learn how you text',
        'With your permission, Reply AI reads your own messages in WhatsApp Web to learn your tone, words, Hinglish and emojis. It stays on this device. Only short samples are sent to Groq when you ask for replies or a style analysis.',
        h(
          'div',
          { class: 'actions-row' },
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-primary',
              on: {
                click: () =>
                  void update({ learningConsent: true, learnFromChats: true, learnFromSent: true, learnFromEdits: true }, 'Learning turned on').then(render),
              },
            },
            icon('check', 16, 2.4),
            'Allow learning',
          ),
          h('a', { class: 'btn btn-ghost', href: `${SITE_URL}/privacy`, target: '_blank', rel: 'noopener' }, 'Read the privacy policy'),
        ),
      );

  // Edits
  const prefs = state.editPrefs;
  const rules = describeEditPrefs(prefs);
  const subs = Object.entries(prefs.substitutions).sort((a, b) => b[1] - a[1]);
  const editsBlock = block(
    'pencil',
    'Learned from your edits',
    prefs.edits + prefs.acceptedAsIs > 0
      ? `You sent ${prefs.acceptedAsIs} suggestion${prefs.acceptedAsIs === 1 ? '' : 's'} as-is and edited ${prefs.edits}.`
      : 'When you edit a suggestion before sending it, the lessons show up here.',
    rules.length ? h('ul', { class: 'rules' }, rules.map((r) => h('li', null, icon('check', 15, 2.6), r))) : null,
    subs.length
      ? h(
          'div',
          { class: 'chips' },
          subs.slice(0, 30).map(([key, count]) =>
            h(
              'span',
              { class: 'tag' },
              `${key.replace('→', ' → ')} ×${count}`,
              h(
                'button',
                {
                  type: 'button',
                  attrs: { 'aria-label': `Forget ${key}` },
                  on: {
                    click: () =>
                      void send('editprefs/forget', { key }).then((p) => {
                        state.editPrefs = p;
                        render();
                      }),
                  },
                },
                icon('x', 13),
              ),
            ),
          ),
        )
      : null,
    prefs.edits + prefs.acceptedAsIs > 0
      ? h(
          'div',
          { class: 'guide-actions' },
          h('button', {
            type: 'button',
            class: 'btn btn-ghost btn-sm',
            text: 'Reset edit learning',
            on: {
              click: () =>
                void send('editprefs/reset', {}).then((p) => {
                  state.editPrefs = p;
                  toast('Edit learning reset');
                  render();
                }),
            },
          }),
        )
      : null,
  );

  return h(
    'div',
    { class: 'section' },
    head('Learning', 'Reply AI gets better the more it sees how you really text. You decide what it learns from.'),
    consentBlock,
    block(
      'upload',
      'Import a chat export',
      'The fastest way to teach your style: export a chat you’re active in from your phone and drop it here. Read on this device only.',
      importer((added, size) => {
        state.corpusSize = size;
        if (added > 0) toast(`Learned from ${formatNumber(added)} messages`);
      }),
    ),
    editsBlock,
    examplesBlock(),
  );
}

function examplesBlock(): HTMLElement {
  const list = h('div', { class: 'list' });
  const more = h('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Load more' });
  const count = h('span', { class: 'badge' });
  let query = '';
  let offset = 0;
  const SOURCE: Record<Example['source'], string> = { chat: 'From a chat', sent: 'Sent', edited: 'Your edit', accepted: 'Accepted', import: 'Imported' };

  const row = (ex: Example): HTMLElement => {
    const el = h(
      'div',
      { class: 'example' },
      h(
        'div',
        null,
        ex.context ? h('div', { class: 'ctx', text: `↪ ${ex.context.replace(/\n/g, ' / ')}` }) : null,
        h('div', { class: 'reply', text: ex.reply }),
        h('div', { class: 'meta' }, h('span', { text: SOURCE[ex.source] }), '·', h('span', { text: new Date(ex.ts).toLocaleDateString() })),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'icon-btn',
          attrs: { 'aria-label': 'Delete this example', title: 'Delete' },
          on: {
            click: () =>
              void send('examples/delete', { ids: [ex.id] }).then((r) => {
                el.remove();
                state.corpusSize = r.corpusSize;
                count.textContent = `${formatNumber(r.corpusSize)} total`;
              }),
          },
        },
        icon('trash', 16),
      ),
    );
    return el;
  };

  const loadPage = async (reset: boolean): Promise<void> => {
    if (reset) {
      offset = 0;
      list.replaceChildren();
    }
    const res = await send('examples/list', { query, offset, limit: 30 });
    offset += res.items.length;
    count.textContent = `${formatNumber(res.total)}${query ? ' found' : ' total'}`;
    if (res.total === 0) {
      list.replaceChildren(h('div', { class: 'empty' }, icon('message', 22), query ? 'No messages match.' : 'Nothing learned yet.'));
    } else {
      list.append(...res.items.map(row));
    }
    more.hidden = offset >= res.total;
  };

  let searchTimer = 0;
  const search = h('input', {
    class: 'input',
    type: 'search',
    placeholder: 'Search what Reply AI learned…',
    attrs: { 'aria-label': 'Search learned messages' },
    on: {
      input: (e) => {
        clearTimeout(searchTimer);
        searchTimer = window.setTimeout(() => {
          query = (e.target as HTMLInputElement).value;
          void loadPage(true);
        }, 250);
      },
    },
  });
  more.addEventListener('click', () => void loadPage(false));
  void loadPage(true);
  return block(
    'history',
    'What Reply AI learned from',
    'Your own messages (and what they replied to). Delete anything you don’t want it to imitate.',
    h('div', { class: 'toolbar' }, h('div', { class: 'input-group' }, icon('search', 16), search), count),
    list,
    h('div', { class: 'guide-actions' }, more),
  );
}

// ------------------------------------------------------------------------------ Chats

function chatsSection(): HTMLElement {
  const list = h('div', { class: 'list' }, h('div', { class: 'empty' }, h('span', { class: 'spinner' })));
  const renderList = (items: (ContactProfile & { samples: number })[]): void => {
    if (items.length === 0) {
      list.replaceChildren(h('div', { class: 'empty' }, icon('users', 22), 'Chats you open in WhatsApp Web appear here.'));
      return;
    }
    list.replaceChildren(
      ...items.map((c) => {
        const rel = h('input', { class: 'input', value: c.relationship, maxLength: 80, placeholder: c.isGroup ? 'What is this group?' : 'Who are they to you?' });
        const toneSel = h(
          'select',
          { class: 'select', attrs: { 'aria-label': 'Tone for this chat' } },
          h('option', { value: 'default', text: 'Default tone' }),
          TONES.map((t) => h('option', { value: t.id, text: `${t.emoji} ${t.label}` })),
        );
        toneSel.value = c.tone;
        const saveField = (patch: Partial<ContactProfile>): void => {
          void send('contact/update', { chatKey: c.chatKey, name: c.name, isGroup: c.isGroup, patch })
            .then(() => toast('Saved'))
            .catch((err: unknown) => toast(errorText(err), 'error'));
        };
        rel.addEventListener('change', () => saveField({ relationship: rel.value.trim() }));
        toneSel.addEventListener('change', () => saveField({ tone: toneSel.value as Tone | 'default' }));
        // "Goa Trip" → GT, "Meera (Work)" → MW, "Rahul" → RA
        const words = c.name.match(/\p{L}+/gu) ?? [];
        const initials = (words.length >= 2 ? `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}` : (words[0] ?? '?').slice(0, 2)).toUpperCase();
        const el = h(
          'div',
          { class: 'contact' },
          h('div', { class: 'avatar', text: initials }),
          h(
            'div',
            null,
            h('div', { class: 'c-name', text: c.name }),
            h('div', { class: 'c-meta', text: `${c.isGroup ? 'Group · ' : ''}${formatNumber(c.samples)} of your messages learned · seen ${timeAgo(c.lastSeen)}` }),
            h('div', { class: 'c-fields' }, rel, toneSel),
          ),
          h(
            'div',
            { class: 'c-actions' },
            h('label', { class: 'muted', attrs: { title: 'Paused chats are never read' } }, 'Paused ', switchEl(c.excluded, (v) => saveField({ excluded: v }), `Pause ${c.name}`)),
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn-ghost btn-sm',
                on: {
                  click: () =>
                    void confirmDialog({
                      title: `Forget ${c.name}?`,
                      text: 'Deletes this chat’s settings and every message Reply AI learned from it. This cannot be undone.',
                      confirm: 'Forget chat',
                      danger: true,
                    }).then((ok) => {
                      if (!ok) return;
                      void send('contact/delete', { chatKey: c.chatKey }).then(() => {
                        el.remove();
                        toast('Chat forgotten');
                      });
                    }),
                },
              },
              icon('trash', 14),
              'Forget',
            ),
          ),
        );
        return el;
      }),
    );
  };
  void send('contacts/list', {}).then(renderList, (err: unknown) => toast(errorText(err), 'error'));
  return h(
    'div',
    { class: 'section' },
    head('Chats', 'Tell Reply AI who people are to you, set a tone per chat, or pause it for private conversations.'),
    block('users', 'Your chats', 'Names are stored only on this device.', list),
  );
}

// ------------------------------------------------------------------------------ Groq & model

function aiSection(): HTMLElement {
  const s = state.settings;
  const keyInput = h('input', {
    class: 'input',
    type: 'password',
    placeholder: state.hasKey ? 'Paste a new key to replace the saved one' : 'gsk_…',
    attrs: { 'aria-label': 'Groq API key', autocomplete: 'off', spellcheck: 'false' },
  });
  const reveal = h(
    'button',
    {
      type: 'button',
      class: 'icon-btn',
      attrs: { 'aria-label': 'Show key' },
      on: {
        click: () => {
          keyInput.type = keyInput.type === 'password' ? 'text' : 'password';
          reveal.replaceChildren(icon(keyInput.type === 'password' ? 'eye' : 'eyeOff', 17));
        },
      },
    },
    icon('eye', 17),
  );
  const saveKey = h('button', { type: 'submit', class: 'btn btn-primary' }, icon('check', 16, 2.4), state.hasKey ? 'Replace' : 'Save & test');
  const form = h('form', { class: 'key-form' }, h('div', { class: 'input-group' }, keyInput, reveal), saveKey);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void (async () => {
      const done = busy(saveKey, 'Testing…');
      keyInput.removeAttribute('aria-invalid');
      try {
        const res = await send('key/set', { key: keyInput.value });
        models = res.models;
        await load();
        toast(`Connected · ${res.models.length} models · ${res.latencyMs} ms`);
        render();
      } catch (err) {
        done();
        keyInput.setAttribute('aria-invalid', 'true');
        toast(errorText(err), 'error', 5000);
      }
    })();
  });

  const status = state.hasKey
    ? h(
        'div',
        { class: 'key-status' },
        h('span', { class: 'badge ok' }, h('span', { class: 'dot' }), 'Connected'),
        h('div', { class: 'ks-body' }, h('code', { text: state.keyHint }), h('div', { class: 'muted', text: 'Encrypted on this device. Only ever sent to api.groq.com.' })),
        h('button', {
          type: 'button',
          class: 'btn btn-ghost btn-sm',
          text: 'Test',
          on: {
            click: (e) => {
              const btn = e.currentTarget as HTMLButtonElement;
              const done = busy(btn, 'Testing…');
              void send('key/test', {})
                .then((r) => toast(`Working · ${r.latencyMs} ms`))
                .catch((err: unknown) => toast(errorText(err), 'error', 5000))
                .finally(done);
            },
          },
        }),
        h('button', {
          type: 'button',
          class: 'btn btn-danger btn-sm',
          text: 'Remove',
          on: {
            click: () =>
              void confirmDialog({ title: 'Remove your Groq key?', text: 'Reply AI will stop suggesting replies until you add a key again.', confirm: 'Remove key', danger: true }).then(
                (ok) => {
                  if (!ok) return;
                  void send('key/clear', {}).then(async () => {
                    await load();
                    toast('Key removed');
                    render();
                  });
                },
              ),
          },
        }),
      )
    : null;

  const keyBlock = block(
    'key',
    'Groq API key',
    'Reply AI runs on Groq’s super-fast models. A personal key is free and needs no card.',
    status,
    form,
    state.hasKey
      ? null
      : h(
          'div',
          { class: 'steps' },
          h(
            'ol',
            null,
            h('li', null, h('span', null, 'Open ', h('a', { href: GROQ_KEYS_URL, target: '_blank', rel: 'noopener', text: 'console.groq.com/keys' }), ' and sign in (Google works).')),
            h('li', { text: 'Click “Create API Key”, name it “Reply AI”, and copy it.' }),
            h('li', { text: 'Paste it above and press Save & test.' }),
          ),
        ),
  );

  // Models
  const modelList = h('div', { class: 'models' });
  const renderModels = (list: ModelInfo[]): void => {
    const recommended = list.filter((m) => m.recommended);
    const others = list.filter((m) => !m.recommended);
    const option = (m: ModelInfo): HTMLElement => {
      const input = h('input', { type: 'radio', name: 'model', value: m.id, checked: m.id === state.settings.model });
      const el = h(
        'label',
        { class: 'model', dataset: { selected: String(m.id === state.settings.model) } },
        input,
        h(
          'div',
          { class: 'm-body' },
          h('div', { class: 'm-name' }, m.name, m.badge ? h('span', { class: `badge${m.badge === 'Preview' ? ' warn' : ''}`, text: m.badge }) : null),
          m.description ? h('div', { class: 'm-desc', text: m.description }) : null,
          h('code', { text: m.id }),
        ),
      );
      input.addEventListener('change', () => {
        for (const x of modelList.querySelectorAll<HTMLElement>('.model')) x.dataset.selected = 'false';
        el.dataset.selected = 'true';
        void update({ model: m.id }, `Using ${m.name}`);
      });
      return el;
    };
    modelList.replaceChildren(
      ...recommended.map(option),
      others.length ? h('details', { class: 'more-models' }, h('summary', { text: `${others.length} more models on your account` }), h('div', { class: 'models' }, others.map(option))) : '',
    );
  };
  if (models) renderModels(models);
  else if (state.hasKey) {
    renderModels(RECOMMENDED_MODELS.slice());
    void send('models/list', {}).then(
      (list) => {
        models = list;
        renderModels(list);
      },
      () => undefined,
    );
  } else renderModels(RECOMMENDED_MODELS.slice());

  const fallback = h(
    'select',
    { class: 'select', attrs: { 'aria-label': 'Backup model' } },
    RECOMMENDED_MODELS.map((m) => h('option', { value: m.id, text: m.name, selected: m.id === s.fallbackModel })),
  );
  fallback.style.setProperty('max-width', '220px');
  fallback.addEventListener('change', () => void update({ fallbackModel: fallback.value }));

  const temp = h('input', { type: 'range', min: '0.2', max: '1.2', step: '0.1', value: String(s.temperature), attrs: { 'aria-label': 'Creativity' } });
  temp.addEventListener('change', () => void update({ temperature: Number(temp.value) }));

  const u = state.usage;
  const rl = u.rateLimit;
  return h(
    'div',
    { class: 'section' },
    head('Groq & model', 'Connect your free Groq account and choose which AI writes your replies.'),
    keyBlock,
    block(
      'cpu',
      'Model',
      'All of these are free on Groq’s free plan. If a model is retired, Reply AI switches to your backup automatically.',
      modelList,
      h(
        'div',
        { class: 'setting' },
        h('div', { class: 's-body' }, h('div', { class: 's-title', text: 'Backup model' }), h('div', { class: 's-help', text: 'Used if your main model is unavailable.' })),
        fallback,
      ),
      h(
        'div',
        { class: 'setting' },
        h(
          'div',
          { class: 's-body' },
          h('div', { class: 's-title', text: 'Creativity' }),
          h('div', { class: 'range-row' }, h('span', { text: 'Predictable' }), temp, h('span', { text: 'Creative' })),
        ),
      ),
    ),
    block(
      'activity',
      'Usage',
      'Groq’s free plan has per-minute and per-day limits. Reply AI keeps each request small.',
      h(
        'div',
        { class: 'grid-3' },
        h('div', { class: 'tile' }, h('div', { class: 't-label', text: 'Suggestions today' }), h('div', { class: 't-value', text: formatNumber(u.requests) })),
        h('div', { class: 'tile' }, h('div', { class: 't-label', text: 'Tokens today' }), h('div', { class: 't-value', text: formatNumber(u.tokens) })),
        h(
          'div',
          { class: 'tile' },
          h('div', { class: 't-label', text: 'Requests left today' }),
          h('div', { class: 't-value', text: rl?.remainingRequests !== undefined ? formatNumber(rl.remainingRequests) : '—' }),
          h('div', { class: 't-help', text: rl ? `as of ${timeAgo(rl.updatedAt)}` : 'after your first suggestion' }),
        ),
      ),
      h('p', { class: 'muted' }, 'All-time: ', `${formatNumber(u.totalRequests)} suggestions, ${formatNumber(u.totalInsertions)} used. `, h('a', { href: GROQ_LIMITS_URL, target: '_blank', rel: 'noopener', text: 'See your Groq limits' })),
    ),
  );
}

// ------------------------------------------------------------------------------ Replies & shortcuts

function repliesSection(): HTMLElement {
  const s = state.settings;
  const toneGrid = h('div', { class: 'tone-grid' });
  const renderTones = (selected: Tone): void => {
    toneGrid.replaceChildren(
      ...TONES.map((t) =>
        h(
          'button',
          {
            type: 'button',
            class: 'tone-card',
            attrs: { 'aria-pressed': String(t.id === selected) },
            on: {
              click: () => {
                renderTones(t.id);
                void update({ defaultTone: t.id }, `Default tone: ${t.label}`);
              },
            },
          },
          h('span', { class: 'te', text: t.emoji }),
          h('strong', { text: t.label }),
          h('span', { text: t.hint }),
        ),
      ),
    );
  };
  renderTones(s.defaultTone);

  const autoOptions: { value: Settings['autoSuggest']; title: string; text: string }[] = [
    { value: 'off', title: 'Only when I ask', text: 'Click “Replies” or press Alt+R. Uses the least quota.' },
    { value: 'panel-open', title: 'While the panel is open (recommended)', text: 'New messages refresh the suggestions automatically.' },
    { value: 'always', title: 'Prepare in the background', text: 'Replies are ready the moment a message arrives in the open chat.' },
  ];
  const auto = h(
    'div',
    { class: 'radio-list' },
    autoOptions.map((o) =>
      h(
        'label',
        { class: 'radio' },
        h('input', {
          type: 'radio',
          name: 'auto',
          value: o.value,
          checked: s.autoSuggest === o.value,
          on: { change: () => void update({ autoSuggest: o.value }) },
        }),
        h('div', null, h('strong', { text: o.title }), h('span', { text: o.text })),
      ),
    ),
  );

  const ctx = h('input', { type: 'range', min: '6', max: '40', step: '2', value: String(s.contextMessages), attrs: { 'aria-label': 'Messages of context' } });
  const ctxValue = h('strong', { text: String(s.contextMessages) });
  ctx.addEventListener('input', () => (ctxValue.textContent = ctx.value));
  ctx.addEventListener('change', () => void update({ contextMessages: Number(ctx.value) }));

  const sc = (keys: string[], text: string): HTMLElement =>
    h(
      'div',
      { class: 'shortcut' },
      h('span', { text }),
      h(
        'span',
        null,
        keys.flatMap((k, i) => (i ? [' + ', h('kbd', { text: k })] : [h('kbd', { text: k })])),
      ),
    );

  return h(
    'div',
    { class: 'section' },
    head('Replies & shortcuts', 'Fine-tune how suggestions look and when they appear.'),
    block(
      'sliders',
      'Replies',
      '',
      setting('Show Reply AI on WhatsApp Web', 'The “Replies” button above the message box.', switchEl(s.enabled, (v) => void update({ enabled: v }), 'Show on WhatsApp Web')),
      setting(
        'Click a message to reply to it',
        'While the panel is open, click any messages in the chat and the replies answer them; click again to unpick. Links, photos and copying text work as usual.',
        switchEl(s.clickToPick, (v) => void update({ clickToPick: v }), 'Click a message to reply to it'),
      ),
      setting(
        'Language',
        'Auto matches whatever you and the other person use.',
        seg<LanguagePref>(
          [
            { value: 'auto', label: 'Auto' },
            { value: 'hinglish', label: 'Hinglish' },
            { value: 'english', label: 'English' },
            { value: 'hindi', label: 'हिंदी Hindi' },
          ],
          s.language,
          (v) => void update({ language: v }),
          'Language',
        ),
      ),
      setting(
        'Reply length',
        'Auto copies your usual length.',
        seg<LengthPref>(
          [
            { value: 'auto', label: 'Auto' },
            { value: 'short', label: 'Short' },
            { value: 'medium', label: 'Medium' },
            { value: 'long', label: 'Long' },
          ],
          s.replyLength,
          (v) => void update({ replyLength: v }),
          'Reply length',
        ),
      ),
      h(
        'div',
        { class: 'setting' },
        h(
          'div',
          { class: 's-body' },
          h('div', { class: 's-title' }, 'Messages of context: ', ctxValue),
          h('div', { class: 's-help', text: 'How much of the conversation the AI reads. More = better context, uses more quota.' }),
          ctx,
        ),
      ),
    ),
    block('smile', 'Default tone', 'You can switch tone any time from the panel, or set one per chat.', toneGrid),
    block('zap', 'When to suggest', '', auto),
    block(
      'keyboard',
      'Keyboard shortcuts',
      'Work inside WhatsApp Web.',
      setting('Enable shortcuts', null, switchEl(s.shortcuts, (v) => void update({ shortcuts: v }), 'Enable shortcuts')),
      h(
        'div',
        { class: 'shortcuts' },
        sc(['Alt', 'R'], 'Open the panel / get new suggestions'),
        sc(['Alt', '1 · 2 · 3'], 'Insert suggestion 1, 2 or 3'),
        sc(['Alt', 'N'], 'Next chat waiting for a reply (@mentions first)'),
        sc(['Alt', 'C'], 'Catch me up on this chat'),
        sc(['Alt', 'click'], 'Pick a message to reply to (pick several and one reply covers them all)'),
        sc(['Esc'], 'Close the panel'),
        sc(['Alt', 'Shift', 'R'], 'From any tab: jump to WhatsApp and suggest'),
      ),
      h(
        'p',
        { class: 'muted' },
        'Change the global shortcut in ',
        h('button', { type: 'button', class: 'link-btn', text: 'Chrome’s shortcut settings', on: { click: () => void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }) } }),
        '.',
      ),
    ),
    block(
      'sun',
      'Appearance',
      'For these settings pages. The WhatsApp panel follows WhatsApp’s own theme.',
      seg(
        [
          { value: 'system', label: 'System' },
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ] as const,
        s.theme,
        (v) => void update({ theme: v }, ''),
        'Theme',
      ),
    ),
  );
}

// ------------------------------------------------------------------------------ Privacy & data

function privacySection(): HTMLElement {
  const s = state.settings;
  const importInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  importInput.addEventListener('change', () => {
    const f = importInput.files?.[0];
    importInput.value = '';
    if (!f) return;
    void (async () => {
      try {
        const data = JSON.parse(await f.text()) as Record<string, unknown>;
        state = await send('data/import', { data });
        toast('Backup restored');
        render();
      } catch (err) {
        toast(errorText(err), 'error', 5000);
      }
    })();
  });

  const keepKey = h('input', { type: 'checkbox', checked: true });
  return h(
    'div',
    { class: 'section' },
    head('Privacy & data', 'Private by design: no accounts, no servers of ours, no tracking. Here is exactly what happens with your data.'),
    h(
      'div',
      { class: 'privacy-grid' },
      h(
        'div',
        { class: 'pv local' },
        h('h3', null, icon('lock', 17), 'Stays on this device'),
        h('ul', null, h('li', { text: 'Your style profile and learned messages' }), h('li', { text: 'Chat names, notes and settings' }), h('li', { text: 'Your Groq key (encrypted)' })),
      ),
      h(
        'div',
        { class: 'pv groq' },
        h('h3', null, icon('send', 17), 'Sent to Groq, only when you ask'),
        h(
          'ul',
          null,
          h('li', { text: 'Recent messages of the open chat' }),
          h('li', { text: 'A few of your past replies as style examples' }),
          h('li', { text: 'Phone numbers, e-mails & links masked first' }),
          h('li', { text: 'Groq is a US company: for office or government chats, check your organisation’s rules on AI tools first' }),
        ),
      ),
      h(
        'div',
        { class: 'pv never' },
        h('h3', null, icon('eyeOff', 17), 'Never'),
        h('ul', null, h('li', { text: 'Sold, shared or used for ads' }), h('li', { text: 'Sent to us — we have no servers' }), h('li', { text: 'Messages sent without you pressing Enter' })),
      ),
    ),
    block(
      'shield',
      'Protection',
      '',
      setting(
        'Mask personal details',
        'Replaces phone numbers, e-mail/UPI ids, links and OTP codes with placeholders before anything is sent to Groq.',
        switchEl(s.maskPII, (v) => void update({ maskPII: v }), 'Mask personal details'),
      ),
      setting('Pause Reply AI for a chat', 'Use “Pause for this chat” in the panel’s ⋯ menu, or the Chats page.', h('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Open Chats', on: { click: () => go('chats') } })),
    ),
    block(
      'download',
      'Your data',
      'Back up everything Reply AI learned (your key is never included), or move it to another computer.',
      h(
        'div',
        { class: 'actions-row' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-ghost',
            on: {
              click: () =>
                void send('data/export', {}).then((data) => {
                  download(`reply-ai-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2));
                  toast('Backup downloaded');
                }),
            },
          },
          icon('download', 16),
          'Export my data',
        ),
        h('button', { type: 'button', class: 'btn btn-ghost', on: { click: () => importInput.click() } }, icon('upload', 16), 'Restore a backup'),
        importInput,
      ),
    ),
    h(
      'section',
      { class: 'card block danger-zone' },
      h(
        'div',
        { class: 'block-head' },
        h('div', { class: 'bh-icon' }, icon('trash', 20)),
        h('div', { class: 'bh-body' }, h('h2', { text: 'Delete everything' }), h('p', { text: 'Erases your style profile, learned messages, chats and usage from this device.' })),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn-danger',
          on: {
            click: () =>
              void confirmDialog({
                title: 'Delete all Reply AI data?',
                text: 'This permanently erases everything Reply AI learned on this device. It cannot be undone.',
                confirm: 'Delete everything',
                danger: true,
                extra: h('label', { class: 'muted', style: { display: 'flex', gap: '8px', marginTop: '14px' } }, keepKey, 'Keep my Groq key'),
              }).then((ok) => {
                if (!ok) return;
                void send('data/wipe', { keepKey: keepKey.checked }).then((s2) => {
                  state = s2;
                  toast('All data deleted');
                  render();
                });
              }),
          },
        },
        icon('trash', 16),
        'Delete all data',
      ),
    ),
  );
}

// ------------------------------------------------------------------------------ About

function aboutSection(): HTMLElement {
  return h(
    'div',
    { class: 'section' },
    head('About', ''),
    h(
      'section',
      { class: 'card block' },
      h(
        'div',
        { class: 'about-hero' },
        logo(64),
        h('div', null, h('h2', { text: PRODUCT_NAME }), h('p', { class: 'muted', text: `Version ${state.version} · Replies that sound exactly like you.` })),
      ),
    ),
    block(
      'book',
      'Help & links',
      '',
      h(
        'div',
        { class: 'actions-row' },
        h('a', { class: 'btn btn-ghost', href: `${SITE_URL}/setup`, target: '_blank', rel: 'noopener' }, icon('book', 16), 'Setup guide'),
        h('a', { class: 'btn btn-ghost', href: `${SITE_URL}/faq`, target: '_blank', rel: 'noopener' }, icon('info', 16), 'FAQ'),
        h('a', { class: 'btn btn-ghost', href: `${SITE_URL}/privacy`, target: '_blank', rel: 'noopener' }, icon('shield', 16), 'Privacy policy'),
        h('button', { type: 'button', class: 'btn btn-ghost', on: { click: () => void send('open/welcome', {}) } }, icon('sparkles', 16), 'Replay the welcome tour'),
      ),
    ),
    h(
      'p',
      { class: 'disclaimer' },
      `${PRODUCT_NAME} is an independent project. It is not affiliated with, endorsed or sponsored by WhatsApp or Meta Platforms, Inc. WhatsApp is a trademark of its owner. AI replies are powered by Groq using your own API key.`,
    ),
  );
}

// ------------------------------------------------------------------------------ Shell

const RENDER: Record<SectionId, () => HTMLElement> = {
  style: styleSection,
  learning: learningSection,
  chats: chatsSection,
  ai: aiSection,
  replies: repliesSection,
  privacy: privacySection,
  about: aboutSection,
};

function renderNav(): void {
  nav.replaceChildren(
    ...SECTIONS.map((s) =>
      h(
        'button',
        {
          type: 'button',
          class: 'nav-item',
          attrs: { 'aria-current': s.id === current ? 'page' : false },
          on: { click: () => go(s.id) },
        },
        icon(s.icon, 18),
        s.label,
        s.id === 'ai' && !state.hasKey ? h('span', { class: 'badge warn', text: 'Setup' }) : null,
        s.id === 'learning' && !state.settings.learningConsent ? h('span', { class: 'badge', text: 'Off' }) : null,
      ),
    ),
  );
}

function render(): void {
  renderNav();
  content.replaceChildren(RENDER[current]());
}

function go(id: SectionId): void {
  current = id;
  history.replaceState(null, '', `#${id}`);
  render();
  content.focus({ preventScroll: true });
  window.scrollTo({ top: 0 });
}

async function main(): Promise<void> {
  await load();
  watchSystemTheme(() => state.settings.theme);
  (document.getElementById('brand') as HTMLElement).replaceChildren(
    logo(36),
    h('div', null, h('strong', { text: 'Reply AI' }), h('span', { text: 'Settings' })),
  );
  (document.getElementById('side-foot') as HTMLElement).replaceChildren(
    h('span', { text: `Version ${state.version}` }),
    h('a', { href: `${SITE_URL}/faq`, target: '_blank', rel: 'noopener', text: 'Help & FAQ' }),
  );
  const hash = location.hash.slice(1) as SectionId;
  current = hash in RENDER ? hash : state.hasKey ? 'style' : 'ai';
  render();
  window.addEventListener('hashchange', () => {
    const next = location.hash.slice(1) as SectionId;
    if (next in RENDER && next !== current) {
      current = next;
      render();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && current !== 'learning' && current !== 'chats') {
      void load().then(render);
    }
  });
}

void main();
