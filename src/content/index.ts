/**
 * WhatsApp Web content script: watches the open chat, shows the reply panel above the composer,
 * inserts the chosen reply (never sends it), and — with the user's consent — learns from the
 * messages they send and how they edit suggestions.
 */
import { LIMITS, toneInfo } from '../shared/constants.ts';
import { BusError, send, type TabCommand } from '../shared/messages.ts';
import { pendingMessages } from '../shared/prompt.ts';
import type { AppError, ChatSnapshot, ContactProfile, Settings, SuggestionResult, Tone } from '../shared/types.ts';
import css from './panel.css';
import { Panel, type PanelAction } from './panel.ts';
import * as wa from './wa.ts';

if (!(window as unknown as { __mwraLoaded?: boolean }).__mwraLoaded) {
  (window as unknown as { __mwraLoaded?: boolean }).__mwraLoaded = true;
  start();
}

function start(): void {
  let settings: Settings | null = null;
  let hasKey = false;
  let dead = false;

  let chatSig = '';
  let chat: { chatKey: string; nameKey: string; name: string; isGroup: boolean } | null = null;
  let contact: ContactProfile | null = null;
  let tone: Tone = 'auto';
  let lastMessageId = '';
  let result: SuggestionResult | null = null;
  /** Id of the newest message the current result answers. */
  let resultFor = '';
  let requestSeq = 0;
  let generating = false;
  let lastIngest = 0;
  let pendingInsert: { chatKey: string; text: string; at: number } | null = null;
  let observer: MutationObserver | null = null;
  let observedMain: HTMLElement | null = null;
  let mutationTimer = 0;
  let autoTimer = 0;
  let themeTick = 0;
  let scanning = false;

  const panel = new Panel(
    {
      generate: (force) => void generate(force),
      insert: (i) => void insert(i),
      copy: (i) => void copy(i),
      tone: (t, remember) => void changeTone(t, remember),
      guide: () => void generate(true),
      openChanged: (open) => {
        if (open && !result && !generating && hasKey) void generate(false);
        else if (open && !hasKey) showNoKey();
      },
      action: (a) => void onAction(a),
      saveChat: (patch) => void saveChat(patch),
    },
    css,
  );

  // ------------------------------------------------------------------ helpers

  function fail(err: unknown): AppError {
    if (err instanceof BusError) {
      if (err.code === 'DISABLED') shutdown();
      return err.toJSON();
    }
    return { code: 'UNKNOWN', message: err instanceof Error ? err.message : String(err) };
  }

  function shutdown(): void {
    dead = true;
    observer?.disconnect();
  }

  function showNoKey(): void {
    panel.showError({ code: 'NO_KEY', message: '' });
  }

  async function refreshState(): Promise<void> {
    try {
      const state = await send('state/get', {});
      settings = state.settings;
      hasKey = state.hasKey;
      panel.setSetupNeeded(!hasKey);
      if (!chat) tone = settings.defaultTone;
    } catch (err) {
      fail(err);
    }
  }

  function currentSnapshot(limit = 60): ChatSnapshot | null {
    const snap = wa.snapshot(limit);
    if (!snap) return null;
    return snap;
  }

  // ------------------------------------------------------------------ chat tracking

  function attachObserver(main: HTMLElement): void {
    if (observedMain === main) return;
    observer?.disconnect();
    observedMain = main;
    observer = new MutationObserver(() => {
      clearTimeout(mutationTimer);
      mutationTimer = window.setTimeout(onMutations, 250);
    });
    observer.observe(main, { childList: true, subtree: true });
  }

  async function onChatChanged(): Promise<void> {
    const snap = currentSnapshot(30);
    result = null;
    resultFor = '';
    requestSeq++;
    if (!snap) {
      chat = null;
      panel.setChat(null);
      return;
    }
    chat = { chatKey: snap.chatKey, nameKey: snap.nameKey, name: snap.chatName, isGroup: snap.isGroup };
    lastMessageId = snap.messages[snap.messages.length - 1]?.id ?? '';
    contact = null;
    try {
      contact = await send('contact/get', { chatKey: snap.chatKey });
    } catch (err) {
      fail(err);
    }
    if (chat?.chatKey !== snap.chatKey) return; // switched again meanwhile
    tone = contact && contact.tone !== 'default' ? contact.tone : (settings?.defaultTone ?? 'auto');
    panel.setTone(tone);
    panel.setChat({
      name: snap.chatName,
      isGroup: snap.isGroup,
      excluded: contact?.excluded ?? false,
      relationship: contact?.relationship ?? '',
      tone: contact?.tone ?? 'default',
      notes: contact?.notes ?? '',
      learning: Boolean(settings?.learningConsent && settings.learnFromChats),
    });
    if (contact?.excluded) {
      panel.showError({ code: 'EXCLUDED', message: '' });
      return;
    }
    // Learn from what is already on screen once the chat has rendered.
    window.setTimeout(() => void ingest(), 1500);
    const last = snap.messages[snap.messages.length - 1];
    const waiting = last !== undefined && !last.fromMe;
    if (panel.isOpen() && settings?.autoSuggest !== 'off' && hasKey) void generate(false);
    else if (waiting && settings?.autoSuggest === 'always' && hasKey) scheduleAuto(600);
  }

  function onMutations(): void {
    if (dead || !chat) return;
    const main = wa.getMain();
    if (!main) return;
    const rows = wa.getRows(main);
    const lastRow = rows[rows.length - 1];
    const id = lastRow?.dataset.id ?? '';
    if (!id || id === lastMessageId) return;
    lastMessageId = id;
    const incoming = id.startsWith('false_');
    if (!incoming) return;
    if (contact?.excluded) return;
    // A new message from them: the current suggestions are stale.
    if (settings?.autoSuggest === 'always' || (settings?.autoSuggest === 'panel-open' && panel.isOpen())) {
      scheduleAuto(1500); // let a burst of messages settle first
    } else if (!panel.isOpen()) {
      panel.setBadge('new');
    }
    if (Date.now() - lastIngest > 20_000) window.setTimeout(() => void ingest(), 2000);
  }

  function scheduleAuto(delay: number): void {
    clearTimeout(autoTimer);
    autoTimer = window.setTimeout(() => {
      if (!hasKey || generating) return;
      void generate(false);
    }, delay);
  }

  async function ingest(): Promise<void> {
    if (!settings?.learningConsent || !settings.learnFromChats || contact?.excluded || dead) return;
    const snap = currentSnapshot(60);
    if (!snap || snap.chatKey !== chat?.chatKey || snap.messages.length === 0) return;
    lastIngest = Date.now();
    try {
      await send('learn/ingest', { snapshot: snap });
    } catch (err) {
      fail(err);
    }
  }

  // ------------------------------------------------------------------ generation

  async function generate(force: boolean): Promise<void> {
    if (dead) return;
    if (!hasKey) {
      showNoKey();
      return;
    }
    // The user switched chats moments ago and the layout loop hasn't noticed yet: sync first.
    // onChatChanged() requests suggestions itself when the panel is open, so this avoids a
    // duplicate request (and a wasted one on Groq's free quota).
    const sig = wa.chatSignature();
    if (sig !== chatSig) {
      chatSig = sig;
      await onChatChanged();
      return;
    }
    const snap = currentSnapshot(Math.min(60, (settings?.contextMessages ?? 16) + 10));
    if (!snap) return;
    const seq = ++requestSeq;
    generating = true;
    panel.showLoading();
    try {
      const res = await send('suggest', { snapshot: snap, tone, guidance: panel.getGuidance(), force });
      if (seq !== requestSeq) return;
      result = res;
      resultFor = snap.messages[snap.messages.length - 1]?.id ?? '';
      panel.showResult(res);
    } catch (err) {
      if (seq !== requestSeq) return;
      const error = fail(err);
      if (error.code === 'NO_KEY') {
        hasKey = false;
        panel.setSetupNeeded(true);
      }
      result = null;
      panel.showError(error);
    } finally {
      if (seq === requestSeq) generating = false;
    }
  }

  async function insert(index: number): Promise<void> {
    const s = result?.suggestions[index];
    if (!s || !chat) return;
    const previous = wa.readComposer();
    const ok = await wa.setComposerText(s.text);
    if (!ok) {
      await navigator.clipboard.writeText(s.text).catch(() => undefined);
      const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
      panel.showToast(`Copied — press ${mod}+V to paste`, undefined, 4500);
      return;
    }
    pendingInsert = { chatKey: chat.chatKey, text: s.text, at: Date.now() };
    panel.markInserted(index);
    void send('learn/inserted', { chatKey: chat.chatKey, requestId: result?.requestId ?? '', suggestion: s }).catch(() => undefined);
    const undo =
      previous && previous !== s.text
        ? {
            label: 'Undo',
            run: () => {
              pendingInsert = null;
              void wa.setComposerText(previous);
            },
          }
        : undefined;
    panel.showToast('Ready — edit it or press Enter to send', undo, 3500);
    wa.getComposer()?.focus();
  }

  async function copy(index: number): Promise<void> {
    const s = result?.suggestions[index];
    if (!s) return;
    try {
      await navigator.clipboard.writeText(s.text);
      panel.showToast('Copied');
    } catch {
      panel.showToast('Couldn’t copy — select the text instead');
    }
  }

  async function changeTone(next: Tone, remember: boolean): Promise<void> {
    tone = next;
    panel.setTone(next);
    if (chat && (remember || (contact && contact.tone !== 'default'))) {
      try {
        contact = await send('contact/update', {
          chatKey: chat.chatKey,
          name: chat.name,
          isGroup: chat.isGroup,
          patch: { tone: remember ? next : 'default' },
        });
      } catch (err) {
        fail(err);
      }
    }
    panel.showToast(`${toneInfo(next).emoji} ${toneInfo(next).label} tone`, undefined, 1600);
    void generate(false);
  }

  async function saveChat(patch: { relationship: string; tone: Tone | 'default'; notes: string }): Promise<void> {
    if (!chat) return;
    try {
      contact = await send('contact/update', { chatKey: chat.chatKey, name: chat.name, isGroup: chat.isGroup, patch });
      if (patch.tone !== 'default') {
        tone = patch.tone;
        panel.setTone(tone);
      }
      panel.showToast('Saved for this chat');
      result = null;
      void generate(false);
    } catch (err) {
      panel.showError(fail(err));
    }
  }

  async function setExcluded(excluded: boolean): Promise<void> {
    if (!chat) return;
    try {
      contact = await send('contact/update', { chatKey: chat.chatKey, name: chat.name, isGroup: chat.isGroup, patch: { excluded } });
      chatSig = ''; // re-run chat setup
      panel.showToast(excluded ? 'Paused for this chat' : 'Resumed for this chat');
    } catch (err) {
      panel.showError(fail(err));
    }
  }

  async function deepScan(): Promise<void> {
    if (scanning) return;
    const main = wa.getMain();
    if (!main || !chat) return;
    if (!settings?.learningConsent || !settings.learnFromChats) {
      await onAction('learning-settings');
      return;
    }
    const scroller = wa.messageScroller(main);
    scanning = true;
    try {
      if (scroller) {
        let stable = 0;
        let count = wa.getRows(main).length;
        for (let i = 0; i < 30 && stable < 3 && count < LIMITS.deepScanMessages; i++) {
          scroller.scrollTop = 0;
          await new Promise((r) => setTimeout(r, 900));
          const now = wa.getRows(main).length;
          stable = now === count ? stable + 1 : 0;
          count = now;
          panel.showToast(`Reading older messages… ${count}`, undefined, 2000);
        }
        scroller.scrollTop = scroller.scrollHeight;
      }
      const snap = wa.snapshot(LIMITS.deepScanMessages);
      if (!snap || snap.chatKey !== chat.chatKey) return;
      let added = 0;
      // The worker accepts 60 messages per call; overlap chunks so replies keep their context.
      for (let start = 0; start < snap.messages.length; start += 55) {
        const chunk = snap.messages.slice(Math.max(0, start - 5), start + 55);
        const res = await send('learn/ingest', { snapshot: { ...snap, messages: chunk } });
        added += res.added;
      }
      const mine = snap.messages.filter((m) => m.fromMe).length;
      panel.showToast(added > 0 ? `Learned from ${added} new messages of yours` : `Already learned from these ${mine} messages`, undefined, 3500);
    } catch (err) {
      panel.showError(fail(err));
    } finally {
      scanning = false;
    }
  }

  async function onAction(action: PanelAction): Promise<void> {
    try {
      switch (action) {
        case 'setup':
          await send('open/welcome', {});
          break;
        case 'settings':
          await send('open/options', { section: 'ai' });
          break;
        case 'learning-settings':
          await send('open/options', { section: 'learning' });
          break;
        case 'learn-chat':
          await deepScan();
          break;
        case 'pause-chat':
          await setExcluded(true);
          break;
        case 'resume-chat':
          await setExcluded(false);
          break;
        case 'reload':
          location.reload();
          break;
        case 'chat-settings':
          break;
      }
    } catch (err) {
      panel.showError(fail(err));
    }
  }

  // ------------------------------------------------------------------ sent-message learning

  function typingInComposer(): boolean {
    const composer = wa.getComposer();
    return composer !== null && document.activeElement !== null && composer.contains(document.activeElement);
  }

  function captureOutgoing(): void {
    if (dead || !chat || !settings?.learningConsent) return;
    const text = wa.readComposer();
    if (!text) return;
    const chatKey = chat.chatKey;
    const snap = currentSnapshot(12);
    const context = snap ? pendingMessages(snap.messages).slice(-2).map((m) => m.text).join('\n') : '';
    const inserted = pendingInsert && pendingInsert.chatKey === chatKey && Date.now() - pendingInsert.at < 15 * 60_000 ? pendingInsert.text : null;

    const confirm = (attempt: number): void => {
      const now = wa.readComposer();
      if (now && now === text) {
        if (attempt < 3) window.setTimeout(() => confirm(attempt + 1), 500);
        return; // not sent (e.g. Enter inserted a newline)
      }
      pendingInsert = null;
      const messageId = wa.findOutgoingRow(text) ?? '';
      void send('learn/sent', { chatKey, text, context, inserted, messageId })
        .then((res) => {
          if (res.learned === 'edited') panel.showToast('Learned from your edit', undefined, 1800);
        })
        .catch(() => undefined);
      if (panel.isOpen() && inserted) {
        panel.setOpen(false);
        result = null;
        panel.showIdle();
      }
    };
    window.setTimeout(() => confirm(0), 600);
  }

  document.addEventListener(
    'keydown',
    (e) => {
      if (dead || !settings?.enabled) return;
      const composer = wa.getComposer();
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && composer && e.target instanceof Node && composer.contains(e.target)) {
        captureOutgoing();
        return;
      }
      if (!settings.shortcuts || !e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.code === 'KeyR') {
        e.preventDefault();
        e.stopPropagation();
        // From the message box, keep the caret there: Alt+1–3 insert without leaving it.
        if (!panel.isOpen()) panel.setOpen(true, !typingInComposer());
        else void generate(true);
      } else if (/^Digit[1-3]$/.test(e.code) && panel.isOpen() && panel.hasResults()) {
        e.preventDefault();
        e.stopPropagation();
        void insert(Number(e.code.slice(5)) - 1);
      }
    },
    true,
  );

  document.addEventListener(
    'click',
    (e) => {
      if (dead || !settings?.enabled) return;
      const target = e.target instanceof Element ? e.target : null;
      const footer = wa.getFooter();
      if (target && footer?.contains(target) && target.closest(wa.SELECTORS.sendButton)) captureOutgoing();
    },
    true,
  );

  // ------------------------------------------------------------------ layout loop

  function tick(): void {
    if (dead) {
      panel.place(null);
      return;
    }
    const main = wa.getMain();
    const footer = wa.getFooter(main);
    if (!settings?.enabled || !main || !footer || !wa.composerVisible(footer)) {
      panel.place(null);
    } else {
      attachObserver(main);
      const r = footer.getBoundingClientRect();
      const width = Math.max(300, Math.min(r.width - 24, 920));
      panel.place({ left: r.left + (r.width - width) / 2, width, bottom: window.innerHeight - r.top + 10 });
      if (themeTick++ % 4 === 0) panel.setTheme(wa.isDarkTheme());
    }
    const sig = wa.chatSignature();
    if (sig !== chatSig) {
      chatSig = sig;
      void onChatChanged();
    }
  }

  chrome.runtime.onMessage.addListener((msg: TabCommand, _sender, sendResponse) => {
    if (msg?.type === 'ping') {
      sendResponse({ ok: true });
      return false;
    }
    if (msg?.type === 'settings/changed') {
      settings = msg.settings;
      void refreshState();
    } else if (msg?.type === 'panel/suggest' || msg?.type === 'panel/open') {
      if (!panel.isOpen()) panel.setOpen(true, !typingInComposer());
      else if (msg.type === 'panel/suggest') void generate(true);
    }
    return false;
  });

  window.addEventListener('focus', () => void refreshState());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshState();
  });
  window.addEventListener('resize', tick);

  panel.mount();
  void refreshState().then(() => {
    tick();
    window.setInterval(tick, 400);
  });

  // Results that answer an older message are stale once a new one arrives.
  window.setInterval(() => {
    if (result && resultFor && lastMessageId && resultFor !== lastMessageId && lastMessageId.startsWith('false_') && !generating) {
      if (!panel.isOpen()) panel.setBadge('new');
    }
  }, 2000);
}
