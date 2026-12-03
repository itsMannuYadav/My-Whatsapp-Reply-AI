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
    await expect(page.locator('[data-id^="true_"]').last()).toContainText('popcorn meri taraf se bro');

    await expect
      .poll(async () => (await storage<Stored>(h)).corpus?.find((e) => e.reply.endsWith('taraf se bro'))?.source)
      .toBe('edited');
    expect((await storage<Stored>(h)).editPrefs?.edits).toBe(1);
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
    await expect(cards.nth(0).locator('.reply')).toHaveText('main le aaunga snacks 😎 chips + maggi done');
    await page.waitForTimeout(1200);
    expect(completions().length - requestsBefore, 'one request per Alt+R').toBe(1);
    expect(completions().at(-1)?.body?.messages?.at(-1)?.content).toContain('Priya: who is bringing snacks for the train? 😋');

    // A half-typed draft gets replaced by Alt+2; Undo in the toast brings the draft back.
    const composer = page.locator('footer [contenteditable="true"]');
    await page.keyboard.type('mera draft');
    await page.keyboard.press('Alt+2');
    await expect(composer).toHaveText('sab thoda thoda le aao na, main cold drinks laata hu');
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

  test('explains Groq rate limits and retries on its own', async () => {
    const page = watch(await h.context.newPage());
    await page.goto('https://web.whatsapp.com/');
    const root = panel(page);
    await expect(root.locator('.fab')).toBeVisible();
    await page.locator('.chat-item[data-chat="meera"]').click();
    await page.waitForTimeout(1000); // let the extension notice the chat switch

    h.failNext(429, { error: { message: 'Rate limit reached for model on tokens per minute (TPM). Please try again in 2.5s.', type: 'tokens' } }, { 'retry-after': '3' });
    await page.locator('footer [contenteditable="true"]').click();
    await page.keyboard.press('Alt+R');
    await expect(root.locator('.notice .n-title')).toHaveText('Taking a quick breather');
    const noticeAt = Date.now();
    await expect(root.locator('.notice')).toContainText('Retrying in');
    await shot(page, '16-rate-limit');

    await expect(root.locator('.card:not(.skeleton)').nth(0).locator('.reply')).toHaveText('11 works for me, see you then!', { timeout: 15_000 });
    expect(Date.now() - noticeAt, 'waits for the cool-down before retrying').toBeGreaterThan(2000);
    await shot(page, '17-recovered');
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
    await options.close();
  });
});
