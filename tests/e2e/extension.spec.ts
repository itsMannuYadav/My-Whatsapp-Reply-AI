import { expect, test, type Page } from '@playwright/test';
import { extensionPage, launch, panel, shot, storage, TEST_KEY, type GroqCall, type Harness } from './helpers.ts';

interface Stored {
  settings?: { learningConsent?: boolean; onboarded?: boolean };
  corpus?: { reply: string; source: string; chatKey: string }[];
  editPrefs?: { edits: number; acceptedAsIs: number };
}

test.describe.serial('My WhatsApp Reply AI', () => {
  let h: Harness;
  const pageErrors: string[] = [];

  function watch(page: Page): Page {
    page.on('pageerror', (err) => pageErrors.push(`${page.url()}: ${err.message}`));
    return page;
  }

  const completions = (): GroqCall[] => h.calls.filter((c) => c.path.endsWith('/chat/completions'));

  test.beforeAll(async () => {
    h = await launch();
  });

  test.afterAll(async () => {
    await h?.context.close();
  });

  test.afterEach(() => {
    expect(pageErrors, 'uncaught page errors').toEqual([]);
  });

  test('onboarding connects Groq, asks consent and saves the key encrypted', async () => {
    const page = watch(
      h.context.pages().find((p) => p.url().includes('welcome.html')) ??
        (await h.context.waitForEvent('page', { predicate: (p) => p.url().includes('welcome.html') })),
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.getByRole('heading', { name: /exactly like you/ })).toBeVisible();
    await shot(page, '01-welcome');

    await page.getByRole('button', { name: 'Get started' }).click();
    const key = page.getByLabel('Groq API key');
    await key.fill('sk-not-a-groq-key');
    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(page.locator('.key-result')).toContainText('does not look like a Groq key');
    await shot(page, '02-key-error');

    await key.fill(TEST_KEY);
    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(page.locator('.key-result')).toContainText('Connected — 3 models available');
    await shot(page, '03-key-ok');

    await expect(page.getByRole('heading', { name: 'Let it learn how you text?' })).toBeVisible();
    await shot(page, '04-consent');
    await page.getByRole('button', { name: 'Allow & continue' }).click();

    await expect(page.getByRole('heading', { name: 'How do you usually text?' })).toBeVisible();
    await shot(page, '05-style');
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('heading', { name: 'Teach it with a real chat' })).toBeVisible();
    await shot(page, '06-import');
    await page.getByRole('button', { name: /learn as I chat/ }).click();

    await expect(page.getByRole('heading', { name: /You’re ready/ })).toBeVisible();
    await page.waitForTimeout(1200);
    await shot(page, '07-done');

    const data = await storage<Stored>(h);
    expect(data.settings?.learningConsent).toBe(true);
    expect(data.settings?.onboarded).toBe(true);
    expect(JSON.stringify(data)).not.toContain(TEST_KEY);
    expect(h.calls.some((c) => c.path.endsWith('/models'))).toBe(true);
    await page.close();
  });

  test('suggests three replies, inserts one and learns from the edited send', async () => {
    const page = watch(await h.context.newPage());
    await page.goto('https://web.whatsapp.com/');
    const root = panel(page);
    const fab = root.locator('.fab');
    await expect(fab).toBeVisible();

    // With consent, the user's own messages on screen become style examples.
    await expect.poll(async () => (await storage<Stored>(h)).corpus?.length ?? 0).toBeGreaterThanOrEqual(2);
    await shot(page, '10-chat-fab');

    await fab.click();
    const cards = root.locator('.card:not(.skeleton)');
    await expect(cards).toHaveCount(3);
    await expect(cards.nth(0).locator('.reply')).toHaveText('haan pakka 🔥 main aa raha, popcorn meri taraf se');
    await expect(root.locator('.status')).toContainText('7 pm movie');
    await shot(page, '11-chat-suggestions');

    const call = completions().at(-1);
    expect(call?.body?.model).toBe('openai/gpt-oss-120b');
    expect(call?.body?.response_format?.type).toBe('json_schema');
    expect(call?.body?.reasoning_effort).toBe('low');
    const [system, user] = [call?.body?.messages?.[0]?.content ?? '', call?.body?.messages?.at(-1)?.content ?? ''];
    expect(system).toMatch(/Hinglish/);
    expect(user).toContain('Them: kal movie chal rahe ho? 🍿');
    expect(user).toContain('Me: acha sun, tickets tu book kar dega na?');

    await cards.nth(0).locator('.card-main').click();
    const composer = page.locator('footer [contenteditable="true"]');
    await expect(composer).toHaveText('haan pakka 🔥 main aa raha, popcorn meri taraf se');
    await expect(root.locator('.toast')).toContainText('Ready');
    await shot(page, '12-chat-inserted');

    // The user tweaks the suggestion, then sends it themselves.
    await composer.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' bro');
    await page.keyboard.press('Enter');
    await expect(page.locator('.msg.out').last()).toContainText('popcorn meri taraf se bro');

    await expect
      .poll(async () => (await storage<Stored>(h)).corpus?.find((e) => e.reply.endsWith('taraf se bro'))?.source)
      .toBe('edited');
    expect((await storage<Stored>(h)).editPrefs?.edits).toBe(1);

    // Esc closes the panel and leaves the chat open; only the next Esc is WhatsApp's (it closes the chat).
    await fab.click();
    await expect(root.locator('.panel')).toBeVisible();
    await composer.click();
    await page.keyboard.press('Escape');
    await expect(root.locator('.panel')).toBeHidden();
    await expect(page.locator('#main')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#main')).toBeHidden();
    await page.close();
  });

  test('group chats, keyboard shortcuts, tones and dark mode', async () => {
    const page = watch(await h.context.newPage());
    await page.goto('https://web.whatsapp.com/');
    const root = panel(page);
    await expect(root.locator('.fab')).toBeVisible();

    // Alt+R right after switching chats (before the extension's layout loop notices the switch)
    // must still make exactly one request, for the new chat.
    await page.locator('.chat-item[data-chat="trip"]').click();
    await page.locator('footer [contenteditable="true"]').click();
    const requestsBefore = completions().length;
    await page.keyboard.press('Alt+R');
    const cards = root.locator('.card:not(.skeleton)');
    // The mock model wrote "main le aaunga": Me's gender is unknown here, so the gender-free form is shown.
    await expect(cards.nth(0).locator('.reply')).toHaveText('hum le aayenge snacks 😎 chips + maggi done');
    await page.waitForTimeout(1200);
    expect(completions().length - requestsBefore, 'one request per Alt+R').toBe(1);
    expect(completions().at(-1)?.body?.messages?.at(-1)?.content).toContain('Priya: who is bringing snacks for the train? 😋');

    // A half-typed draft gets replaced by Alt+2; Undo in the toast brings the draft back.
    const composer = page.locator('footer [contenteditable="true"]');
    await page.keyboard.type('mera draft');
    await page.keyboard.press('Alt+2');
    await expect(composer).toHaveText('sab thoda thoda le aao na, hum cold drinks laate hain');
    await root.locator('.toast button', { hasText: 'Undo' }).click();
    await expect(composer).toHaveText('mera draft');

    // "More" menu → per-chat sheet; the relationship is saved and used in the next prompt.
    await root.getByRole('button', { name: 'More options' }).click();
    await root.locator('.menu-item', { hasText: 'About this group' }).click();
    await root.locator('.sheet input[type="text"]').fill('college friends');
    await shot(page, '13-chat-sheet');
    await root.locator('.sheet button[type="submit"]').click();
    await expect(root.locator('.sheet')).toBeHidden();

    // Tone menu
    await root.locator('.tone-btn').click();
    await expect(root.locator('.menu-item').first()).toBeVisible();
    await shot(page, '14-tone-menu');
    const before = completions().length;
    await root.locator('.menu-item', { hasText: 'Funny' }).first().click();
    await expect.poll(() => completions().length).toBeGreaterThan(before);
    await expect(cards).toHaveCount(3);
    const prompt = completions().at(-1)?.body?.messages?.map((m) => m.content).join('\n') ?? '';
    expect(prompt).toMatch(/funny|witty|playful/i);
    expect(prompt).toContain('college friends');

    await page.evaluate(() => (window as unknown as { __fixture: { setDark: (on: boolean) => void } }).__fixture.setDark(true));
    await page.waitForTimeout(2000);
    await shot(page, '15-dark-mode');
    await page.close();
  });

  test('answers the exact message picked with WhatsApp’s Reply', async () => {
    const page = watch(await h.context.newPage());
    await page.goto('https://web.whatsapp.com/');
    const root = panel(page);
    await page.locator('.chat-item[data-chat="trip"]').click();
    await page.waitForTimeout(1000); // let the extension notice the chat switch
    await root.locator('.fab').click();
    const cards = root.locator('.card:not(.skeleton)');
    // Nothing picked: the newest message is answered.
    await expect(cards.nth(0).locator('.reply')).toHaveText('hum le aayenge snacks 😎 chips + maggi done');
    await expect(root.locator('.replying')).toBeHidden();

    // Reply on Aman's older message: the panel says so and the suggestions answer that message.
    type Fixture = { __fixture: { reply: (i: number) => void; cancelReply: () => void } };
    await page.evaluate(() => (window as unknown as Fixture).__fixture.reply(0));
    await expect(root.locator('.replying')).toBeVisible();
    await expect(root.locator('.replying')).toContainText('Replying to Aman');
    await expect(root.locator('.replying')).toContainText('flight book ho gayi sabki?');
    await expect(cards.nth(0).locator('.reply')).toHaveText('haan bhai meri ho gayi ✅');
    // WhatsApp's own preview of the quoted message stays in sight, above the message box.
    const previewTop = (await page.locator('.reply-preview').boundingBox())?.y ?? 0;
    await expect.poll(async () => {
      const box = await root.locator('.panel').boundingBox();
      return box ? box.y + box.height : Infinity;
    }).toBeLessThanOrEqual(previewTop);
    const call = completions().at(-1)?.body?.messages ?? [];
    expect(call.at(-1)?.content).toContain('Replying to Aman: "flight book ho gayi sabki?"');
    expect(call.at(0)?.content).toContain('all 3 options must answer THAT message');
    await shot(page, '19-reply-to-message');

    // Cancelling the Reply goes back to answering the newest message.
    await page.evaluate(() => (window as unknown as Fixture).__fixture.cancelReply());
    await expect(root.locator('.replying')).toBeHidden();
    await expect(cards.nth(0).locator('.reply')).toHaveText('hum le aayenge snacks 😎 chips + maggi done');

    // Sending the reply clears the strip without asking Groq again.
    await page.evaluate(() => (window as unknown as Fixture).__fixture.reply(0));
    await expect(cards.nth(0).locator('.reply')).toHaveText('haan bhai meri ho gayi ✅');
    const sentBefore = completions().length;
    await page.locator('footer [contenteditable="true"]').click();
    await page.keyboard.type('haan meri bhi');
    await page.keyboard.press('Enter');
    await expect(root.locator('.replying')).toBeHidden();
    await page.waitForTimeout(1500);
    expect(completions().length, 'no request after sending').toBe(sentBefore);
    await page.close();
  });

  test('catches up on a busy group and answers what was asked, with the whole thread in context', async () => {
    // Tell Reply AI what people call the user.
    const options = watch(await h.context.newPage());
    await options.goto(extensionPage(h, 'options.html#style'));
    const names = options.getByLabel('Names people call you, separated by commas');
    await names.fill('Mannu, Manish');
    await options.locator('section.block', { has: names }).getByRole('button', { name: 'Save' }).click();
    await expect.poll(async () => (await storage<{ profile?: { self?: { names?: string[] } } }>(h)).profile?.self?.names).toEqual(['Mannu', 'Manish']);
    await options.close();

    const page = watch(await h.context.newPage());
    await page.goto('https://web.whatsapp.com/');
    const root = panel(page);
    await expect(root.locator('.fab')).toBeVisible();
    await page.locator('.chat-item[data-chat="release"]').click();
    await page.waitForTimeout(1000);
    await root.locator('.fab').click();
    const cards = root.locator('.card:not(.skeleton)');
    await expect(cards).toHaveCount(3);

    // Replies see threads (who replied to what), and know which messages are for the user.
    const reply = completions().at(-1)?.body?.messages ?? [];
    expect(reply.at(-1)?.content).toContain('Rohit (↩ Arjun: "meeting 4 baje?"): yes 4 pm');
    expect(reply.at(-1)?.content).toContain('Rohit: @Mannu can you review the payment PR today?');
    expect(reply.at(0)?.content).toContain('Me is called Mannu, Manish');

    // 12 unread: the panel offers a catch-up.
    const hint = root.locator('.catch-hint');
    await expect(hint).toBeVisible();
    await expect(hint).toContainText('12 unread messages');
    await hint.click();
    const summary = root.locator('.summary:not([aria-busy])');
    await expect(summary).toContainText('Asked of you');
    await expect(summary).toContainText('Rohit: can you review the payment PR today?');
    await expect(summary).toContainText('Release on Friday 6 pm');
    await expect(hint).toBeHidden();
    const asked = completions().at(-1)?.body;
    expect(asked?.response_format?.json_schema?.name).toBe('chat_summary');
    const askedText = asked?.messages?.at(-1)?.content ?? '';
    expect(askedText).toMatch(/— unread from here —\nRohit: QA starts Thursday/);
    expect(asked?.messages?.at(0)?.content).toContain('Me is called Mannu, Manish');
    await shot(page, '20-catch-me-up');

    // "Reply" on an ask writes replies for it, and the summary now informs every reply in this chat.
    await summary.locator('.asks li').first().getByRole('button', { name: /Write a reply to/ }).click();
    await expect(cards).toHaveCount(3);
    const answer = completions().at(-1)?.body?.messages ?? [];
    expect(answer.at(-1)?.content).toContain('Answer this: Rohit: can you review the payment PR today?');
    expect(answer.at(0)?.content).toContain('## Earlier in this chat');
    expect(answer.at(0)?.content).toContain('Asked of Me: Neha: send the release notes draft');
    await page.close();
  });

  test('replies to several messages the user picks, in chat order, and lets them go once sent', async () => {
    const page = watch(await h.context.newPage());
    await page.goto('https://web.whatsapp.com/');
    const root = panel(page);
    await expect(root.locator('.fab')).toBeVisible();
    await page.locator('.chat-item[data-chat="release"]').click();
    await page.waitForTimeout(1000);
    await root.locator('.fab').click();
    const cards = root.locator('.card:not(.skeleton)');
    await expect(cards).toHaveCount(3);
    const newest = await cards.nth(0).locator('.reply').textContent();
    const strip = root.locator('.replying');
    const numbers = page.locator('mwra-picks .n');
    const pr = page.locator('.msg', { hasText: '@Mannu can you review the payment PR today?' });
    const notes = page.locator('.msg', { hasText: 'Mannu release notes ka draft bhej dena' });

    // Pick mode: the panel shrinks to its strip and clicks on messages pick them.
    await root.locator('.pick-btn').click();
    await expect(strip).toContainText('Click the messages to reply to');
    await expect(strip).toContainText('none picked yet');
    await expect(root.locator('.body')).toBeHidden();
    await expect(root.locator('.status')).toHaveText('Picking messages');
    await notes.click();
    await expect(strip).toContainText('1 picked');
    await expect(numbers).toHaveText(['1']);
    // Picked out of order, they are still numbered in chat order; a second click unpicks.
    await pr.click();
    await expect(strip).toContainText('2 picked');
    await expect(numbers).toHaveText(['1', '2']);
    const prBox = await pr.boundingBox();
    const first = await numbers.first().boundingBox();
    expect(Math.abs((first?.y ?? 0) - (prBox?.y ?? 0)), 'number 1 sits on the PR message').toBeLessThan(40);
    await page.locator('.msg', { hasText: 'QA starts Thursday' }).click();
    await expect(strip).toContainText('3 picked');
    await page.locator('.msg', { hasText: 'QA starts Thursday' }).click();
    await expect(strip).toContainText('2 picked');
    await shot(page, '22-pick-messages');

    // Done: the three replies answer both picked messages together.
    await strip.getByRole('button', { name: 'Done' }).click();
    await expect(cards.nth(0).locator('.reply')).toHaveText('PR shaam tak review kar denge, notes ka draft bhi aaj bhej denge 👍');
    await expect(strip).toContainText('Replying to 2 messages');
    await expect(strip).toContainText('from Rohit, Neha');
    const call = completions().at(-1)?.body?.messages ?? [];
    expect(call.at(-1)?.content).toContain(
      'Picked messages (oldest first):\n1. Rohit: "@Mannu can you review the payment PR today?"\n2. Neha: "Mannu release notes ka draft bhej dena"',
    );
    expect(call.at(-1)?.content).toContain('Rohit: @Mannu can you review the payment PR today?   ← picked (1)');
    expect(call.at(0)?.content).toContain('Me picked several messages to reply to');
    await shot(page, '23-picked-replies');

    // Edit, then Esc with nothing changed: back to the same suggestions, no new request, chat still open.
    const before = completions().length;
    await strip.getByRole('button', { name: 'Edit' }).click();
    await expect(strip).toContainText('Click the messages to reply to');
    await page.keyboard.press('Escape');
    await expect(cards).toHaveCount(3);
    await expect(root.locator('.status')).toHaveText('Rohit wants a PR review and Neha the release notes');
    await expect(strip).toContainText('Replying to 2 messages');
    await page.waitForTimeout(800);
    expect(completions().length, 'nothing changed, nothing asked').toBe(before);
    await expect(page.locator('#main header')).toContainText('Release War Room');

    // Clear: back to the suggestions for the newest messages (from the cache, no new request).
    await strip.getByRole('button', { name: 'Clear' }).click();
    await expect(strip).toBeHidden();
    await expect(numbers).toHaveCount(0);
    await expect(cards.nth(0).locator('.reply')).toHaveText(newest ?? '');
    expect(completions().length).toBe(before);

    // Alt+click picks without opening pick mode first; sending the reply lets the picks go.
    await notes.click({ modifiers: ['Alt'] });
    await pr.click({ modifiers: ['Alt'] });
    await expect(strip).toContainText('2 picked');
    await page.keyboard.press('Alt+R');
    await expect(cards.nth(0).locator('.reply')).toHaveText('PR shaam tak review kar denge, notes ka draft bhi aaj bhej denge 👍');
    await page.keyboard.press('Alt+1');
    await expect(page.locator('footer [contenteditable="true"]')).toHaveText('PR shaam tak review kar denge, notes ka draft bhi aaj bhej denge 👍');
    await page.keyboard.press('Enter');
    await expect(page.locator('.msg.out').last()).toContainText('PR shaam tak review kar denge');
    await expect(numbers).toHaveCount(0);
    await expect(strip).toBeHidden();
    await page.close();
  });

  test('with the panel open, clicking messages picks them and the replies follow by themselves', async () => {
    const page = watch(await h.context.newPage());
    // Tall enough that the messages clicked here all show above the open panel, as they would for
    // someone clicking them (Playwright would otherwise scroll a message into view behind the panel).
    await page.setViewportSize({ width: 1360, height: 1100 });
    await page.goto('https://web.whatsapp.com/');
    const root = panel(page);
    await expect(root.locator('.fab')).toBeVisible();
    await page.locator('.chat-item[data-chat="release"]').click();
    await page.waitForTimeout(1000);
    await root.locator('.fab').click();
    const cards = root.locator('.card:not(.skeleton)');
    await expect(cards).toHaveCount(3);
    const strip = root.locator('.replying');
    const numbers = page.locator('mwra-picks .n');
    const pr = page.locator('.msg', { hasText: '@Mannu can you review the payment PR today?' });
    const notes = page.locator('.msg', { hasText: 'Mannu release notes ka draft bhej dena' });
    const meeting = page.locator('.msg', { hasText: 'meeting 4 baje?' }).first(); // ("yes 4 pm" quotes it)

    // No pick button, no Done: two quick clicks pick both, the panel stays open, one request answers them.
    // (Not the pair the pick-mode test picks: the same picks would come from the reply cache.)
    // Scrolled up, with the message just above the panel: the "Replying to" strip the click adds
    // makes the panel taller, and the chat moves so it doesn't cover the message.
    const scroller = page.locator('.scroller');
    const panelTop = async (): Promise<number> => (await root.locator('.panel').boundingBox())?.y ?? 0;
    const bottomOf = async (l: typeof meeting): Promise<number> => {
      const b = await l.boundingBox();
      return (b?.y ?? 0) + (b?.height ?? 0);
    };
    const gap = (await panelTop()) - 6 - (await bottomOf(meeting));
    await scroller.evaluate((el, by) => (el.scrollTop -= by), gap);
    expect(await bottomOf(meeting)).toBeGreaterThan((await panelTop()) - 12);
    const before = completions().length;
    await meeting.click();
    await expect(numbers).toHaveText(['1']);
    await expect(strip).toContainText('Replying to Arjun');
    await expect(root.locator('.body')).toBeVisible();
    expect(await bottomOf(meeting), 'the clicked message stays above the panel').toBeLessThanOrEqual(await panelTop());
    await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await notes.click();
    await expect(numbers).toHaveText(['1', '2']);
    await expect(strip).toContainText('Replying to 2 messages');
    await expect(cards.nth(0).locator('.reply')).toHaveText('PR shaam tak review kar denge, notes ka draft bhi aaj bhej denge 👍');
    await page.waitForTimeout(1200);
    expect(completions().length - before, 'one request for both clicks').toBe(1);
    expect(completions().at(-1)?.body?.messages?.at(-1)?.content).toContain('Picked messages (oldest first):\n1. Neha: "Mannu release notes ka draft bhej dena"\n2. Arjun: "meeting 4 baje?"');

    // A second click unpicks; a click on the chat background beside a bubble (still inside the
    // message's full-width row) and a double-click (selecting a word to copy) pick nothing.
    await meeting.click();
    await expect(numbers).toHaveText(['1']);
    await expect(strip).toContainText('Replying to Neha');
    const prRow = page.locator('[data-id]', { has: pr });
    const rowBox = await prRow.boundingBox();
    await prRow.click({ position: { x: (rowBox?.width ?? 0) - 40, y: (rowBox?.height ?? 0) / 2 } });
    await page.waitForTimeout(600);
    await expect(numbers).toHaveText(['1']);
    await pr.dblclick();
    await page.waitForTimeout(600);
    await expect(numbers).toHaveText(['1']);

    // With the panel closed, the chat looks as usual and clicks on messages are WhatsApp's again;
    // the pick comes back with the panel.
    await root.getByRole('button', { name: 'Close (Esc)' }).click();
    await expect(root.locator('.body')).toBeHidden();
    await expect(numbers).toHaveCount(0);
    await pr.click();
    await page.waitForTimeout(600);
    await expect(numbers).toHaveCount(0);
    await root.locator('.fab').click();
    await expect(numbers).toHaveText(['1']);
    await expect(strip).toContainText('Replying to Neha');
    await page.close();
  });

  test('Alt+N goes through the chats waiting for a reply, mentions first, muted ones skipped', async () => {
    const page = watch(await h.context.newPage());
    await page.goto('https://web.whatsapp.com/');
    const root = panel(page);
    await expect(root.locator('.fab')).toBeVisible();
    type Fixture = { __fixture: { incoming: (text: string, from: string, key?: string) => void; chatName: () => string } };
    const chatName = (): Promise<string> => page.evaluate(() => (window as unknown as Fixture).__fixture.chatName());
    await page.locator('.chat-item[data-chat="rahul"]').click();
    await page.waitForTimeout(800);

    // An @mention in another group jumps the queue.
    await page.evaluate(() => (window as unknown as Fixture).__fixture.incoming('@Mannu flight details bhej do', 'Aman', 'trip'));
    await root.locator('.fab').click();
    const next = root.locator('.next-btn');
    await expect(next).toBeVisible();
    await expect(next).toContainText('3'); // trip (mention), release (mention), Mummy; muted Memes doesn't count
    await shot(page, '21-next-chat');

    const cards = root.locator('.card:not(.skeleton)');
    await page.keyboard.press('Alt+N');
    await expect.poll(chatName).toBe('Goa Trip 🏖️');
    // Wait for this chat's own suggestions: the previous chat's stay on screen for a moment.
    await expect(cards.nth(0).locator('.reply')).toHaveText('hum le aayenge snacks 😎 chips + maggi done');
    // The group sits in a community, whose name the chat list shows above the group's: still the right chat.
    await page.waitForTimeout(1700);
    await expect(root.locator('.toast')).not.toContainText('Couldn’t open');
    await page.keyboard.press('Alt+N');
    await expect.poll(chatName).toBe('Release War Room 🚀');
    await expect(cards.nth(0).locator('.reply')).toHaveText('haan pakka 🔥 main aa raha, popcorn meri taraf se');

    // Insert, send, and the toast offers the next chat.
    await page.locator('footer [contenteditable="true"]').click();
    await page.keyboard.press('Alt+1');
    await page.keyboard.press('Enter');
    const toast = root.locator('.toast');
    await expect(toast).toContainText('1 chat waiting');
    await toast.getByRole('button', { name: /Next: Mummy/ }).click();
    await expect.poll(chatName).toBe('Mummy');
    await expect(cards).toHaveCount(3);

    // Nothing left but the muted group.
    await page.keyboard.press('Alt+N');
    await expect(toast).toContainText('No other chats are waiting');
    expect(await chatName()).toBe('Mummy');
    await page.close();
  });

  test('moves to another free model when one hits its limit, and waits when all have', async () => {
    const page = watch(await h.context.newPage());
    await page.goto('https://web.whatsapp.com/');
    const root = panel(page);
    await expect(root.locator('.fab')).toBeVisible();
    await page.locator('.chat-item[data-chat="meera"]').click();
    await page.waitForTimeout(1000); // let the extension notice the chat switch

    const limited = { error: { message: 'Rate limit reached for model on tokens per minute (TPM). Please try again in 2.5s.', type: 'tokens' } };
    // One model's minute is used up: the same request goes to the next model, no waiting.
    h.failNext(429, limited, { 'retry-after': '3' });
    const before = completions().length;
    await page.locator('footer [contenteditable="true"]').click();
    await page.keyboard.press('Alt+R');
    const cards = root.locator('.card:not(.skeleton)');
    await expect(cards.nth(0).locator('.reply')).toHaveText('11 works for me, see you then!');
    const tried = completions().slice(before).map((c) => c.body?.model);
    expect(tried).toEqual(['openai/gpt-oss-120b', 'qwen/qwen3.8-27b']);
    await page.waitForTimeout(3200); // let the first model's block run out

    // Every model is limited: say so, count down, and retry on its own.
    h.failNext(429, limited, { 'retry-after': '3' }, 3);
    await page.keyboard.press('Alt+R');
    await expect(root.locator('.notice .n-title')).toHaveText('Taking a quick breather');
    const noticeAt = Date.now();
    await expect(root.locator('.notice')).toContainText('Retrying in');
    await shot(page, '16-rate-limit');

    await expect(cards.nth(0).locator('.reply')).toHaveText('11 works for me, see you then!', { timeout: 15_000 });
    expect(Date.now() - noticeAt, 'waits for the cool-down before retrying').toBeGreaterThan(2000);
    await shot(page, '17-recovered');
    await page.close();
  });

  test('the panel can be dragged away and never hides the newest messages', async () => {
    const page = watch(await h.context.newPage());
    await page.goto('https://web.whatsapp.com/');
    const root = panel(page);
    await root.locator('.fab').click();
    await expect(root.locator('.card:not(.skeleton)')).toHaveCount(3);
    const box = root.locator('.panel');
    const scroller = page.locator('#scroller');

    // Docked above the message box: the chat gets room at the bottom for its newest messages.
    await expect
      .poll(async () => {
        const height = (await box.boundingBox())?.height ?? 0;
        const pad = await scroller.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
        return pad >= height;
      })
      .toBe(true);
    const lastBottom = async (): Promise<number> => (await page.locator('[data-id]').last().boundingBox())?.y ?? 0;
    expect(await lastBottom()).toBeLessThan((await box.boundingBox())?.y ?? 0);

    // Drag it by its title bar to the top-left of the chat.
    const brand = root.locator('.brand');
    const start = await brand.boundingBox();
    if (!start) throw new Error('no bar');
    await page.mouse.move(start.x + 10, start.y + 8);
    await page.mouse.down();
    await page.mouse.move(start.x - 200, start.y - 300, { steps: 8 });
    await page.mouse.move(start.x - 300, 420, { steps: 4 });
    await page.mouse.up();
    await expect(root.locator('.root')).toHaveAttribute('data-float', 'true');
    const moved = await box.boundingBox();
    expect(moved?.y ?? 0).toBeLessThan(start.y - 150);
    await expect.poll(async () => (await storage<{ panelFloat?: { x: number; y: number } }>(h)).panelFloat?.y ?? 0).toBeGreaterThan(300);
    // Nothing covers the bottom of the chat any more, so the padding goes back to normal.
    await expect.poll(() => scroller.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom))).toBeLessThan(30);
    await expect(root.getByRole('button', { name: 'Put back above the message box' })).toBeVisible();
    await shot(page, '18-panel-dragged');

    // The spot is remembered.
    await page.reload();
    await root.locator('.fab').click();
    await expect(root.locator('.root')).toHaveAttribute('data-float', 'true');

    // Double-clicking the title bar puts it back.
    await root.locator('.brand').dblclick();
    await expect(root.locator('.root')).toHaveAttribute('data-float', 'false');
    await expect.poll(async () => (await storage<{ panelFloat?: unknown }>(h)).panelFloat).toBeUndefined();
    await page.close();
  });

  test('still reads WhatsApp’s older page markup', async () => {
    const page = watch(await h.context.newPage());
    await page.goto('https://web.whatsapp.com/?legacy');
    const root = panel(page);
    await expect(root.locator('.fab')).toBeVisible();
    await page.locator('.chat-item[data-chat="trip"]').click();
    const before = completions().length;
    await root.locator('.fab').click();
    await expect(root.locator('.card:not(.skeleton)')).toHaveCount(3);
    await expect.poll(() => completions().length).toBeGreaterThan(before);
    const user = completions().at(-1)?.body?.messages?.at(-1)?.content ?? '';
    expect(user).toContain('Me: meri ho gayi ✅');
    expect(user).toContain('Priya: who is bringing snacks for the train? 😋');
    await page.close();
  });

  test('popup and settings pages render without errors', async () => {
    const popup = watch(await h.context.newPage());
    await popup.setViewportSize({ width: 380, height: 600 });
    await popup.goto(extensionPage(h, 'popup.html'));
    await expect(popup.locator('body')).toContainText('Reply AI');
    await popup.waitForTimeout(500);
    await shot(popup, '20-popup');
    await popup.close();

    const options = watch(await h.context.newPage());
    await options.setViewportSize({ width: 1280, height: 900 });
    for (const section of ['style', 'learning', 'chats', 'ai', 'replies', 'privacy', 'about']) {
      await options.goto(extensionPage(h, `options.html#${section}`));
      await expect(options.locator('.section-head h1').first()).toBeVisible();
      await options.waitForTimeout(250);
      await shot(options, `3${['style', 'learning', 'chats', 'ai', 'replies', 'privacy', 'about'].indexOf(section)}-options-${section}`);
    }

    // "In Hindi, I say": the user can set the verb forms replies use for them.
    await options.goto(extensionPage(h, 'options.html#style'));
    const about = options.locator('section.block', { hasText: 'How you describe yourself' });
    const verbs = about.getByRole('group', { name: 'Verb forms Reply AI uses for you in Hindi' });
    await verbs.getByRole('button', { name: '“aa rahi hu”' }).click();
    await about.getByRole('button', { name: 'Save' }).click();
    await expect
      .poll(async () => (await storage<{ profile?: { self?: { gender?: string } } }>(h)).profile?.self?.gender)
      .toBe('female');
    await about.scrollIntoViewIfNeeded();
    await shot(about, '37-options-about-you');
    await options.close();
  });
});
