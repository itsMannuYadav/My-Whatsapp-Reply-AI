/**
 * WhatsApp Web content script: watches the open chat, shows the reply panel above the composer,
 * inserts the chosen reply (never sends it), and — with the user's consent — learns from the
 * messages they send and how they edit suggestions.
 */
import { LIMITS, toneInfo } from '../shared/constants.ts';
import { BusError, send, type TabCommand } from '../shared/messages.ts';
import { pendingMessages, replyTargets } from '../shared/prompt.ts';
import type { AppError, ChatMessage, ChatSnapshot, ContactProfile, ReplyTarget, Settings, SuggestionResult, Tone } from '../shared/types.ts';
import css from './panel.css';
import { Panel, type PanelAction } from './panel.ts';
import { Picker, type PickedBy } from './picker.ts';
import * as wa from './wa.ts';

function toTarget(m: ChatMessage): ReplyTarget {
  return { id: m.id, fromMe: m.fromMe, text: m.text, ...(m.sender ? { sender: m.sender } : {}) };
}

/** Pause after switching chats before suggestions are requested automatically. */
const CHAT_SETTLE_MS = 700;
/** Minimum spacing between automatic requests. */
const AUTO_GAP_MS = 4000;
/** After clicking messages to pick them, replies come once the clicking stops for this long. */
const PICK_SETTLE_MS = 900;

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
  /** Whether that newest message came from them (not Me). */
  let lastIncoming = false;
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
  /** When an automatic (not user-asked) request last went out. */
  let lastAutoAt = 0;
  let themeTick = 0;
  /** The message list we added bottom padding to, so the newest messages stay above the panel. */
  let padded: { el: HTMLElement; original: string; applied: number } | null = null;
  let scanning = false;
  /** Fingerprint of WhatsApp's "replying to" preview, to notice when the user picks or cancels a Reply. */
  let replySeen = '';
  /** When the user last sent a message (Enter or the send button). */
  let sentAt = 0;
  /** "Catch me up" is on screen: automatic suggestions must not replace it while it is read. */
  let viewingSummary = false;
  let catchingUp = false;
  /** Name of the chat "Next" just clicked in the chat list, until it opens. */
  let switchingTo = '';
  /** The user is picking the messages to reply to; `pickedAtStart` tells whether the picks changed. */
  let picking = false;
  let pickedAtStart = '';
  /** Picks the shown suggestions answer, so clicking a message and back again costs no request. */
  let answeredPicks = '';
  let pickTimer = 0;

  const picker = new Picker({
    changed: (_picked, by, row) => onPicked(by, row),
    refused: (reason) => panel.showToast(reason, undefined, 2500),
    altAllowed: () => Boolean(!dead && settings?.enabled && settings.shortcuts && chat && !contact?.excluded),
    clickAllowed: () => Boolean(!dead && settings?.enabled && settings.clickToPick && chat && !contact?.excluded && !picking && panel.isOpen()),
  });

  const panel = new Panel(
    {
      generate: (force) => void generate(force),
      insert: (i) => void insert(i),
      copy: (i) => void copy(i),
      tone: (t, remember) => void changeTone(t, remember),
      guide: () => void generate(true),
      openChanged: (open) => {
        if (!open && picking) {
          // Closed while picking: keep what was picked, stop picking.
          picking = false;
          picker.setActive(false);
          syncTargets();
          return;
        }
        if (open && !result && !generating && hasKey && !switchingTo && !catchingUp && !viewingSummary && !picking) void generate(false);
        else if (open && !hasKey) showNoKey();
      },
      action: (a) => void onAction(a),
      saveChat: (patch) => void saveChat(patch),
      moved: (pos) => void send('panel/float', { pos }).catch(() => undefined),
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
    picking = false;
    picker.reset();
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
      panel.setClickToPick(settings.clickToPick);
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
    generating = false; // a request for the previous chat no longer counts
    viewingSummary = false;
    catchingUp = false;
    switchingTo = '';
    picking = false;
    picker.reset();
    clearTimeout(autoTimer);
    if (!snap) {
      chat = null;
      panel.setChat(null);
      return;
    }
    chat = { chatKey: snap.chatKey, nameKey: snap.nameKey, name: snap.chatName, isGroup: snap.isGroup };
    lastMessageId = snap.messages[snap.messages.length - 1]?.id ?? '';
    lastIncoming = snap.messages[snap.messages.length - 1]?.fromMe === false;
    replySeen = wa.replyKey();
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
    // Many unread messages: the panel offers "Catch me up".
    const showUnread = (): void => {
      if (chat?.chatKey === snap.chatKey) panel.setUnread(wa.unreadDivider()?.count ?? 0);
    };
    showUnread();
    window.setTimeout(showUnread, 1200);
    // Learn from what is already on screen once the chat has rendered.
    window.setTimeout(() => void ingest(), 1500);
    const last = snap.messages[snap.messages.length - 1];
    const waiting = last !== undefined && !last.fromMe;
    // Wait a moment before asking: someone flicking through chats would otherwise spend the free
    // quota on every chat they pass.
    if (panel.isOpen() && settings?.autoSuggest !== 'off' && hasKey) {
      panel.showLoading();
      scheduleAuto(CHAT_SETTLE_MS, true);
    } else if (waiting && settings?.autoSuggest === 'always' && hasKey) scheduleAuto(CHAT_SETTLE_MS);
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
    lastIncoming = lastRow !== undefined && !wa.isOutgoing(lastRow);
    if (!lastIncoming) return;
    if (contact?.excluded) return;
    // A new message from them: the current suggestions are stale.
    if (settings?.autoSuggest === 'always' || (settings?.autoSuggest === 'panel-open' && panel.isOpen())) {
      scheduleAuto(1500); // let a burst of messages settle first
    } else if (!panel.isOpen()) {
      panel.setBadge('new');
    }
    if (Date.now() - lastIngest > 20_000) window.setTimeout(() => void ingest(), 2000);
  }

  /**
   * Requests suggestions without the user asking (chat opened, new message). Spaced at least
   * AUTO_GAP_MS apart so a busy chat can't burn through Groq's free per-minute limit; a chat switch
   * may go sooner, since the answer may already be cached.
   */
  function scheduleAuto(delay: number, chatSwitch = false): void {
    clearTimeout(autoTimer);
    const gap = chatSwitch ? 0 : lastAutoAt + AUTO_GAP_MS - Date.now();
    autoTimer = window.setTimeout(() => {
      if (!hasKey || generating || dead || viewingSummary || catchingUp) return;
      lastAutoAt = Date.now();
      void generate(false);
    }, Math.max(delay, gap));
  }

  /** Pads the bottom of the message list by `px` so the overlay never hides the newest messages. */
  function reserveSpace(main: HTMLElement | null, px: number): void {
    const el = main && px > 0 ? wa.messageList(main) : null;
    if (padded && padded.el !== el) {
      padded.el.style.paddingBottom = padded.original;
      padded = null;
    }
    if (!el) return;
    padded ??= { el, original: el.style.paddingBottom, applied: 0 };
    if (Math.abs(padded.applied - px) < 2) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80 + padded.applied;
    el.style.paddingBottom = `${Math.round(px)}px`;
    padded.applied = px;
    if (atBottom) el.scrollTop = el.scrollHeight;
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
    // Read well past the context window: older messages aimed at the user still matter (pickContext).
    const snap = currentSnapshot(LIMITS.readMessages);
    if (!snap) return;
    viewingSummary = false;
    if (picking) {
      picking = false; // asking for suggestions ends picking
      picker.setActive(false);
    }
    // Replying to specific messages (picked here, or with WhatsApp's Reply): the suggestions answer those.
    const target = wa.replyTarget();
    replySeen = wa.replyKey();
    if (target) snap.replyTo = target;
    const picks = picker.list();
    if (picks.length > 0) snap.picked = picks.map(toTarget);
    clearTimeout(pickTimer);
    answeredPicks = pickKey();
    panel.setReplyTarget(target);
    panel.setPicked(picks.length > 0 ? replyTargets(snap) : [], false);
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

  // ------------------------------------------------------------------ picking the messages to reply to

  /** Shows what the suggestions answer: the picked messages (WhatsApp's Reply merged in), or the Reply alone. */
  function syncTargets(): void {
    const replyTo = wa.replyTarget();
    const picks = picker.list();
    panel.setReplyTarget(replyTo);
    panel.setPicked(picks.length > 0 ? replyTargets({ picked: picks.map(toTarget), replyTo: replyTo ?? undefined }) : [], picking);
  }

  function pickKey(): string {
    return picker
      .list()
      .map((m) => m.id)
      .join(',');
  }

  /** Pick mode: clicks on messages pick them; the panel shrinks to its strip so the chat stays in view. */
  function startPicking(): void {
    if (dead || !chat) return;
    if (contact?.excluded) {
      if (!panel.isOpen()) panel.setOpen(true);
      panel.showError({ code: 'EXCLUDED', message: '' });
      return;
    }
    if (!picking) pickedAtStart = pickKey();
    picking = true;
    clearTimeout(autoTimer);
    picker.setActive(true);
    if (!panel.isOpen()) panel.setOpen(true);
    syncTargets();
  }

  /** Done picking: new suggestions if the picks changed, else back to what was shown. */
  function finishPicking(): void {
    if (!picking) return;
    picking = false;
    picker.setActive(false);
    syncTargets();
    if (!hasKey) return;
    if (pickKey() !== pickedAtStart) {
      result = null;
      void generate(false);
    } else if (!result && !generating && !viewingSummary && panel.isOpen()) void generate(false);
  }

  function clearPicks(): void {
    const had = picker.count() > 0;
    picker.clear();
    syncTargets();
    if (!picking && had && hasKey && panel.isOpen()) {
      result = null;
      void generate(false);
    }
  }

  /**
   * The user clicked a message: with the panel open it is picked straight away and the replies
   * follow once the clicking stops; Alt+click starts pick mode; in pick mode it is counted in.
   */
  function onPicked(by: PickedBy, row: HTMLElement): void {
    if (by === 'click' && !picking) {
      syncTargets();
      keepAbovePanel(row);
      clearTimeout(pickTimer);
      pickTimer = window.setTimeout(() => {
        if (dead || picking || !panel.isOpen() || pickKey() === answeredPicks) return;
        if (!hasKey) return showNoKey();
        result = null;
        void generate(false);
      }, PICK_SETTLE_MS);
      return;
    }
    if (!picking) {
      startPicking();
      pickedAtStart = '\u0000'; // the pick already happened: Done must ask afresh
    }
    syncTargets();
  }

  /**
   * The "Replying to" strip makes the panel taller, and when the chat is scrolled up that can cover
   * the message just clicked: the chat scrolls just enough to keep it above the panel.
   */
  function keepAbovePanel(row: HTMLElement): void {
    const main = wa.getMain();
    const list = main ? wa.messageList(main) : null;
    if (!main || !list || !row.isConnected) return;
    reserveSpace(main, panel.coverage());
    const top = panel.dockedTop();
    if (top === null) return;
    const r = row.getBoundingClientRect();
    const covered = r.bottom + 8 - top;
    if (covered > 0) list.scrollTop += Math.min(covered, Math.max(0, r.top - list.getBoundingClientRect().top - 8));
  }

  // ------------------------------------------------------------------ catch me up

  /** Summarises a busy chat: what is going on, what is asked of the user, plans and dates. */
  async function catchUp(): Promise<void> {
    if (dead || catchingUp) return;
    const main = wa.getMain();
    if (!main || !chat) return;
    catchingUp = true;
    if (!panel.isOpen()) panel.setOpen(true);
    if (!hasKey) {
      catchingUp = false;
      showNoKey();
      return;
    }
    if (contact?.excluded) {
      catchingUp = false;
      panel.showError({ code: 'EXCLUDED', message: '' });
      return;
    }
    const seq = ++requestSeq;
    generating = false;
    clearTimeout(autoTimer);
    const divider = wa.unreadDivider(main);
    panel.showSummaryLoading(divider?.count ?? 0);
    try {
      await wa.loadNewest(main); // a long unread stretch opens at its start; load the rest
      const snap = wa.snapshot(LIMITS.summaryMessages);
      if (!snap || snap.chatKey !== chat?.chatKey || seq !== requestSeq) return;
      if (divider?.firstId) snap.unreadFrom = divider.firstId;
      const summary = await send('summarize', { snapshot: snap });
      if (seq !== requestSeq) return;
      result = null;
      viewingSummary = true;
      panel.showSummary(summary);
    } catch (err) {
      if (seq === requestSeq) panel.showError(fail(err));
    } finally {
      catchingUp = false;
    }
  }

  // ------------------------------------------------------------------ next chat waiting for a reply

  /** Opens the next chat with unread messages (mentions first), with suggestions on their way. */
  function nextChat(): void {
    if (dead) return;
    const { next } = wa.nextWaitingChat(chat?.name ?? '');
    if (!next) {
      panel.showToast('No other chats are waiting for a reply 🎉', undefined, 2500);
      return;
    }
    switchingTo = next.name;
    wa.openChatItem(next.el);
    if (!panel.isOpen()) panel.setOpen(true);
    window.setTimeout(() => {
      const main = wa.getMain();
      if (switchingTo && main && wa.getChatName(main) !== switchingTo) {
        panel.showToast(`Couldn’t open ${next.name} — click it in the chat list`, undefined, 3500);
      }
      switchingTo = '';
    }, 1500);
  }

  /**
   * After a send: the picked messages are answered, so they are let go; and the next chat waiting
   * is pointed out, so replying to many chats is a few key presses each.
   */
  function afterSend(): void {
    if (!wa.readComposer()) return; // nothing to send
    window.setTimeout(() => {
      if (dead || wa.readComposer()) return; // not sent
      if (picker.count() > 0 || picking) {
        picking = false;
        picker.reset();
        syncTargets();
      }
      const { next, waiting } = wa.nextWaitingChat(chat?.name ?? '');
      if (!next) return;
      panel.showToast(`Sent · ${waiting} chat${waiting === 1 ? '' : 's'} waiting`, { label: `Next: ${Array.from(next.name).slice(0, 18).join('')} (Alt+N)`, run: nextChat }, 4500);
    }, 900);
  }

  async function insert(index: number): Promise<void> {
    // The chat changed moments ago (Alt+N, a click in the chat list) and the layout loop hasn't
    // noticed yet: the suggestions on screen are for the previous chat, so don't put one in this one.
    const sig = wa.chatSignature();
    if (sig !== chatSig) {
      chatSig = sig;
      await onChatChanged();
      return;
    }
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
        case 'catch-up':
          await catchUp();
          break;
        case 'next-chat':
          nextChat();
          break;
        case 'pick':
          startPicking();
          break;
        case 'pick-done':
          finishPicking();
          break;
        case 'pick-clear':
          clearPicks();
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
    sentAt = Date.now();
    afterSend();
    if (dead || !chat || !settings?.learningConsent) return;
    const text = wa.readComposer();
    if (!text) return;
    const chatKey = chat.chatKey;
    const snap = currentSnapshot(12);
    // What this message answers: the picked messages (or the one picked with Reply), else the latest ones from them.
    const picked = replyTargets({ picked: picker.list().map(toTarget), replyTo: wa.replyTarget() ?? undefined })
      .filter((t) => !t.fromMe)
      .map((t) => t.text);
    const context = picked.length > 0 ? picked.join('\n') : snap ? pendingMessages(snap.messages).slice(-2).map((m) => m.text).join('\n') : '';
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
      if (e.key === 'Escape' && picking) {
        // Esc finishes picking (and must not close the chat in WhatsApp).
        e.preventDefault();
        e.stopPropagation();
        finishPicking();
        return;
      }
      if (e.key === 'Escape' && panel.isOpen() && !(e.target instanceof Element && e.target.closest('mwra-root')) && !wa.popupOpen()) {
        // Esc closes the panel first; the next Esc is WhatsApp's again (it closes the chat).
        // Inside the panel, the panel handles Esc itself (menus, the sheet).
        e.preventDefault();
        e.stopPropagation();
        panel.setOpen(false);
        return;
      }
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
        if (picking) finishPicking();
        else if (!panel.isOpen()) panel.setOpen(true, !typingInComposer());
        else void generate(true);
      } else if (/^Digit[1-3]$/.test(e.code) && panel.isOpen() && panel.hasResults()) {
        e.preventDefault();
        e.stopPropagation();
        void insert(Number(e.code.slice(5)) - 1);
      } else if (e.code === 'KeyN' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        nextChat();
      } else if (e.code === 'KeyC' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        void catchUp();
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
      if (target && footer?.contains(target) && wa.isSendButton(target)) captureOutgoing();
    },
    true,
  );

  // ------------------------------------------------------------------ layout loop

  function tick(): void {
    if (dead) {
      panel.place(null);
      reserveSpace(null, 0);
      return;
    }
    const main = wa.getMain();
    const footer = wa.getFooter(main);
    const visible = Boolean(settings?.enabled && main && footer && wa.composerVisible(footer));
    // Picked messages are marked only while the panel is open: closed, the chat looks as usual, and
    // the picks come back with the panel.
    picker.setShown(visible && (panel.isOpen() || picking));
    if (!settings?.enabled && (picking || picker.count() > 0)) {
      picking = false;
      picker.reset();
    }
    picker.setFloor(panel.dockedTop());
    if (picker.count() > 0 || picking) picker.render(); // new messages move the picked ones
    if (!visible || !main || !footer) {
      panel.place(null);
      reserveSpace(null, 0);
    } else {
      attachObserver(main);
      const r = footer.getBoundingClientRect();
      const width = Math.max(300, Math.min(r.width - 24, 920));
      panel.place({ left: r.left + (r.width - width) / 2, width, bottom: window.innerHeight - wa.footerTop(footer) + 10 });
      reserveSpace(main, panel.coverage());
      if (themeTick++ % 4 === 0) panel.setTheme(wa.isDarkTheme());
      if (themeTick % 5 === 0) {
        const { next, waiting } = wa.nextWaitingChat(chat?.name ?? '');
        panel.setWaiting(waiting, next?.name ?? '');
      }
    }
    const sig = wa.chatSignature();
    if (sig !== chatSig) {
      chatSig = sig;
      void onChatChanged();
    } else if (main && footer && chat) {
      const key = wa.replyKey(main);
      if (key !== replySeen) {
        replySeen = key;
        onReplyChanged(key !== '');
      }
    }
  }

  /** The user picked Reply on a message, or the reply preview went away (cancelled or sent). */
  function onReplyChanged(replying: boolean): void {
    if (dead || contact?.excluded) return;
    if (!replying && Date.now() - sentAt < 3000) {
      // The reply was just sent: the preview is gone, the suggestions have done their job.
      panel.setReplyTarget(null);
      return;
    }
    if (picking) {
      syncTargets(); // counted in with the picks; suggestions come when picking is done
      return;
    }
    // Suggestions for a different message are no longer the right ones.
    result = null;
    resultFor = '';
    requestSeq++;
    generating = false;
    viewingSummary = false;
    clearTimeout(autoTimer);
    syncTargets();
    if (!panel.isOpen()) return; // opening the panel asks afresh
    if (settings?.autoSuggest !== 'off' && hasKey) {
      panel.showLoading();
      scheduleAuto(350, true);
    } else panel.showIdle();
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
  picker.mount();
  void send('panel/float', {})
    .then((pos) => panel.setFloat(pos))
    .catch(() => undefined);
  void refreshState().then(() => {
    tick();
    window.setInterval(tick, 400);
  });

  // Results that answer an older message are stale once a new one arrives.
  window.setInterval(() => {
    if (result && resultFor && lastMessageId && resultFor !== lastMessageId && lastIncoming && !generating) {
      if (!panel.isOpen()) panel.setBadge('new');
    }
  }, 2000);
}
