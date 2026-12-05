import type { Metadata } from 'next';
import { CopyCode } from '@/components/Copy';
import { GetButton } from '@/components/Get';
import { Icon, type IconName } from '@/components/Icon';
import { Reveal } from '@/components/motion';
import { OnComputer } from '@/components/OnComputer';
import { Callout, PageHeader, Shot } from '@/components/ui';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Setup guide',
  description: 'Install My WhatsApp Reply AI, get a free Groq API key, and send your first suggested reply on WhatsApp Web, in about two minutes.',
};

const TOC: { id: string; label: string }[] = [
  { id: 'install', label: 'Install the extension' },
  { id: 'groq-key', label: 'Get your free Groq key' },
  { id: 'welcome', label: 'Finish the welcome setup' },
  { id: 'first-reply', label: 'Your first reply' },
  { id: 'import', label: 'Import a chat (optional)' },
  { id: 'troubleshooting', label: 'Troubleshooting' },
];

function Step({ id, n, icon, title, children }: { id: string; n: number; icon: IconName; title: string; children: React.ReactNode }) {
  return (
    <Reveal>
      <section id={id} className="scroll-mt-28">
        <div className="flex items-center gap-3">
          <span className="grad grid size-10 place-items-center rounded-xl text-white">
            <Icon name={icon} size={20} />
          </span>
          <div>
            <div className="text-sm font-semibold text-faint">Step {n}</div>
            <h2 className="text-2xl font-bold tracking-tight md:text-3xl">{title}</h2>
          </div>
        </div>
        <div className="mt-6 space-y-5 text-[17px] leading-relaxed text-muted">{children}</div>
      </section>
    </Reveal>
  );
}

function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="space-y-3">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3.5 rounded-2xl border border-line bg-surface px-4 py-3.5 text-ink">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand-ink">{i + 1}</span>
          <span className="pt-0.5">{item}</span>
        </li>
      ))}
    </ol>
  );
}

const TROUBLE: { q: string; a: React.ReactNode }[] = [
  {
    q: 'I don’t see the Replies button',
    a: (
      <>
        Open a chat at <strong>web.whatsapp.com</strong>; the button sits just above the message box. If you installed or updated the extension while WhatsApp Web was open, refresh that tab once. Also check “Show on WhatsApp Web” is on in the extension’s popup.
      </>
    ),
  },
  {
    q: '“Your Groq key isn’t working”',
    a: 'Copy the whole key again (it starts with gsk_) and paste it in Settings → Groq & model. If you deleted it in Groq’s console, create a new one.',
  },
  {
    q: '“Taking a quick breather”',
    a: 'Groq’s free plan limits each model per minute and per day. Reply AI already moves to another free model when yours is busy, so you only see this when all of them are. The panel counts down and retries on its own.',
  },
  {
    q: 'The replies don’t sound like me yet',
    a: 'Give it material: turn on learning, open a few chats where you talk a lot, or import a chat export. Then click “Analyse my style” in Settings → My style. Editing suggestions before sending also teaches it quickly.',
  },
  {
    q: 'Clicking a reply copies it instead of inserting it',
    a: 'That is the safety fallback when WhatsApp’s message box didn’t accept the text. Press Ctrl+V (⌘+V on Mac) to paste. Refreshing WhatsApp Web usually fixes it.',
  },
  {
    q: '“Reply AI was updated”',
    a: 'After an update, refresh your WhatsApp Web tab so the page picks up the new version.',
  },
];

export default function Setup() {
  return (
    <>
      <PageHeader
        eyebrow="Setup guide"
        icon="book"
        title={
          <>
            Up and running in <span className="grad-text">two minutes</span>
          </>
        }
        text="You need Google Chrome (or Edge, Brave or Arc) on a computer, WhatsApp Web, and a free Groq account. No card, no sign-up with us."
      />

      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-10 lg:grid-cols-[220px_1fr]">
        <nav aria-label="On this page" className="hidden lg:block">
          <ul className="sticky top-28 space-y-1 border-l border-line text-sm">
            {TOC.map((t) => (
              <li key={t.id}>
                <a href={`#${t.id}`} className="-ml-px block border-l border-transparent py-1.5 pl-4 text-muted transition-colors hover:border-brand hover:text-ink">
                  {t.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-20">
          <Step id="install" n={1} icon="download" title="Install the extension">
            {SITE.chromeStoreUrl ? (
              <>
                <p>Add it from the Chrome Web Store. It’s free and asks only for what it needs: WhatsApp Web (to show the panel), Groq (to write replies) and its own storage.</p>
                <GetButton size="lg" />
              </>
            ) : (
              <>
                <OnComputer />
                <p>The Chrome Web Store listing is on its way. Until it’s live, download Reply AI and add it to Chrome yourself. It takes about a minute:</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <a
                    href={SITE.download.href}
                    download
                    className="grad inline-flex items-center justify-center gap-2 rounded-full px-6 py-3.5 text-base font-semibold text-white shadow-[0_12px_30px_-12px_rgb(99_102_241/70%)] transition hover:brightness-110 active:scale-[0.98]"
                  >
                    <Icon name="download" size={18} stroke={2.4} /> Download Reply AI
                  </a>
                  <span className="text-sm text-faint">
                    Version {SITE.version} · .zip · {SITE.download.size}
                  </span>
                </div>
                <Steps
                  items={[
                    <>
                      <strong>Unzip it.</strong> On Windows, right-click the file → <strong>Extract All</strong>. On a Mac, double-click it.
                    </>,
                    <>
                      Open <CopyCode text="chrome://extensions" /> in a new tab (in Edge: <CopyCode text="edge://extensions" />) and switch on <strong>Developer mode</strong>.
                    </>,
                    <>
                      Click <strong>Load unpacked</strong> and choose the unzipped folder (the one with <code className="font-mono text-sm">manifest.json</code> inside).
                    </>,
                  ]}
                />
                <p className="text-[15px]">
                  Developer mode is only needed because you’re adding it by hand; once the store version is out, it’s one click. Building from source? Load the <code className="font-mono text-sm">dist/</code> folder instead.
                </p>
              </>
            )}
            <p>A welcome tab opens right after installing. Keep it open for the next steps.</p>
            <Callout icon="sparkles">
              <strong>Pin it:</strong> click the puzzle-piece icon in Chrome’s toolbar, then the 📌 next to Reply AI. The popup shows your style score, today’s usage and quick switches.
            </Callout>
          </Step>

          <Step id="groq-key" n={2} icon="key" title="Get your free Groq key">
            <p>Groq runs the AI that writes your replies: very fast, and free for personal use. You use your own key, so nobody sits in the middle.</p>
            <Steps
              items={[
                <>
                  Open{' '}
                  <a href={SITE.groqKeysUrl} target="_blank" rel="noopener" className="font-semibold text-brand-ink underline underline-offset-2">
                    console.groq.com/keys
                  </a>{' '}
                  and sign in (Google works).
                </>,
                <>
                  Click <strong>Create API Key</strong>, name it “Reply AI”, and copy it. It starts with <code className="font-mono text-sm">gsk_</code>.
                </>,
                <>Paste it on the welcome screen and press <strong>Connect</strong>. Reply AI checks it with Groq straight away.</>,
              ]}
            />
            <Shot src="/shots/02-key-error.png" alt="The welcome screen's key step, showing a helpful error for a key that does not start with gsk_" caption="Paste a wrong key and it tells you exactly what’s off" />
            <Callout icon="lock" tone="mint">
              Your key is encrypted and stored only in this browser, and it is only ever sent to api.groq.com. Groq shows the key just once, so keep a copy somewhere safe if you want to reuse it.
            </Callout>
          </Step>

          <Step id="welcome" n={3} icon="user" title="Finish the welcome setup">
            <p>
              Next, decide whether Reply AI may learn from your messages. It’s <strong className="text-ink">off until you allow it</strong>, and you can choose separately: chats you open, what you send, and your edits.
            </p>
            <div className="grid gap-6 md:grid-cols-2">
              <Shot src="/shots/04-consent.png" alt="Consent screen with three switches for what Reply AI may learn from" caption="You choose what it learns from" />
              <Shot src="/shots/05-style.png" alt="Style questions: language, emojis, message length and vibe" caption="A quick head start on your style" />
            </div>
            <p>Then answer four quick questions about how you text (language, emojis, length, vibe). It refines this automatically as it learns.</p>
          </Step>

          <Step id="first-reply" n={4} icon="message" title="Your first reply">
            <Steps
              items={[
                <>
                  Open{' '}
                  <a href="https://web.whatsapp.com/" target="_blank" rel="noopener" className="font-semibold text-brand-ink underline underline-offset-2">
                    web.whatsapp.com
                  </a>{' '}
                  and any chat.
                </>,
                <>
                  Tap <strong>Replies</strong> above the message box, or press <kbd>Alt</kbd> + <kbd>R</kbd>.
                </>,
                <>
                  Click a suggestion (or press <kbd>Alt</kbd> + <kbd>1</kbd>–<kbd>3</kbd>). It goes into the message box.
                </>,
                <>Edit it if you like, then press Enter yourself.</>,
              ]}
            />
            <Shot src="/shots/11-chat-suggestions.png" alt="Three suggestions above the message box" />
          </Step>

          <Step id="import" n={5} icon="upload" title="Import a chat (optional, but great)">
            <p>
              Want replies that sound like you from day one? Export a chat with someone you talk to a lot and drop the file into the welcome screen or <strong className="text-ink">Settings → Learning</strong>. Choose “Without media”; .txt and .zip both work.
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="card p-5">
                <h3 className="flex items-center gap-2 font-semibold text-ink">
                  <Icon name="message" size={18} className="text-mint" /> Android
                </h3>
                <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[15px]">
                  <li>Open the chat → tap ⋮ (top right)</li>
                  <li>More → Export chat</li>
                  <li>Without media → save or send it to your computer</li>
                </ol>
              </div>
              <div className="card p-5">
                <h3 className="flex items-center gap-2 font-semibold text-ink">
                  <Icon name="message" size={18} className="text-brand-ink" /> iPhone
                </h3>
                <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[15px]">
                  <li>Open the chat → tap the contact’s name</li>
                  <li>Scroll down → Export Chat</li>
                  <li>Without Media → save to Files or AirDrop it to your computer</li>
                </ol>
              </div>
            </div>
            <Callout icon="shield" tone="mint">
              The file is read in your browser and never uploaded anywhere. Only <em>your</em> messages (with the message each one answered) are kept as examples; you pick which participant is you.
            </Callout>
          </Step>

          <section id="troubleshooting" className="scroll-mt-28">
            <h2 className="text-2xl font-bold tracking-tight md:text-3xl">Troubleshooting</h2>
            <div className="mt-6 space-y-3">
              {TROUBLE.map((t) => (
                <details key={t.q} className="rounded-2xl border border-line bg-surface">
                  <summary className="flex items-center justify-between gap-4 px-5 py-4 font-semibold">
                    {t.q}
                    <Icon name="chevronDown" size={18} className="chev shrink-0 text-muted transition-transform" />
                  </summary>
                  <p className="-mt-1 px-5 pb-4 leading-relaxed text-muted">{t.a}</p>
                </details>
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
