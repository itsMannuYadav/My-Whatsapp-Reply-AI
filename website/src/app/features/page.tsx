import type { Metadata } from 'next';
import { FinalCta } from '@/components/FinalCta';
import { Icon, type IconName } from '@/components/Icon';
import { Reveal } from '@/components/motion';
import { FeatureCard, PageHeader, SectionHead, Shot } from '@/components/ui';
import { TONES } from '@/data/content';

export const metadata: Metadata = {
  title: 'Features',
  description: 'Style learning, Hinglish, 13 tones, steering, per-chat memory, keyboard shortcuts and privacy controls: everything My WhatsApp Reply AI does.',
};

function Row({ eyebrow, icon, title, children, shot, alt, flip = false }: { eyebrow: string; icon: IconName; title: string; children: React.ReactNode; shot: string; alt: string; flip?: boolean }) {
  return (
    <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
      <Reveal className={flip ? 'lg:order-2' : ''}>
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-ink">
          <Icon name={icon} size={16} /> {eyebrow}
        </span>
        <h2 className="mt-3 text-3xl leading-tight font-bold tracking-tight text-balance md:text-4xl">{title}</h2>
        <div className="mt-4 space-y-4 text-lg leading-relaxed text-muted">{children}</div>
      </Reveal>
      <Reveal delay={0.1} className={flip ? 'lg:order-1' : ''}>
        <Shot src={shot} alt={alt} />
      </Reveal>
    </div>
  );
}

function Check({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5 text-base">
      <Icon name="check" size={18} stroke={2.6} className="mt-1 shrink-0 text-mint" />
      <span>{children}</span>
    </li>
  );
}

export default function Features() {
  return (
    <>
      <PageHeader
        eyebrow="Features"
        icon="sparkles"
        title={
          <>
            Everything it does, <span className="grad-text">and why</span>
          </>
        }
        text="Reply AI is built around one idea: a suggestion is only useful if you would actually send it. Here’s how it gets there."
      />

      <div className="mx-auto max-w-6xl space-y-28 px-5 py-16">
        <Row eyebrow="Three replies" icon="message" title="Three different ways to answer" shot="/shots/11-chat-suggestions.png" alt="Three suggested replies: say yes, ask, not today">
          <p>Not three versions of the same sentence. Each suggestion takes a different direction (say yes, ask a question, politely decline), so one of them is usually what you meant.</p>
          <ul className="space-y-2">
            <Check>A one-line summary of what they’re asking, so you can glance and pick</Check>
            <Check>Reads the whole conversation, not just the last message, including group chats and who said what</Check>
            <Check>After you send, it offers follow-ups or conversation starters</Check>
          </ul>
        </Row>

        <Row flip eyebrow="Your style" icon="wand" title="It learns how you text" shot="/shots/30-options-style.png" alt="The My style page showing language mix, typical length and emoji habits">
          <p>With your permission, Reply AI studies your own messages: language mix, how long your messages are, which emojis you use, whether you start with a capital, skip full stops, stretch words (“sooo”), or say “bhai” a lot.</p>
          <ul className="space-y-2">
            <Check>A written style guide the AI follows, which you can read and edit</Check>
            <Check>A few of your real past replies picked as examples for each request</Check>
            <Check>Import a WhatsApp chat export to sound like you from day one</Check>
          </ul>
        </Row>

        <Row eyebrow="Continuous learning" icon="history" title="Every edit makes it better" shot="/shots/12-chat-inserted.png" alt="A suggestion inserted into the message box, ready to edit or send">
          <p>When you change a suggestion before sending (dropping the full stop, swapping “okay” for “ok”, making it shorter), Reply AI notices and does it that way next time.</p>
          <ul className="space-y-2">
            <Check>Messages you send yourself become new examples</Check>
            <Check>Clear, honest states for everything: loading, offline, rate limits with a countdown and auto-retry</Check>
            <Check>Nothing is learned from chats you pause</Check>
          </ul>
        </Row>
      </div>

      <section className="border-y border-line bg-surface py-20">
        <div className="mx-auto max-w-6xl px-5">
          <SectionHead eyebrow="Tones" icon="smile" title="13 tones, one tap away" text="Auto matches the chat like you normally would. Or pick a tone for this reply, or make it the default for a chat." />
          <Reveal className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {TONES.map((t) => (
              <div key={t.label} className="flex items-center gap-3.5 rounded-2xl border border-line bg-bg px-4 py-3.5">
                <span className="text-2xl" aria-hidden="true">
                  {t.emoji}
                </span>
                <div>
                  <div className="font-semibold">{t.label}</div>
                  <div className="text-sm text-muted">{t.hint}</div>
                </div>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-28 px-5 py-20">
        <Row eyebrow="Per-chat memory" icon="users" title="Knows who you’re talking to" shot="/shots/13-chat-sheet.png" alt="The About this chat sheet with relationship, tone and notes">
          <p>Your mom, your boss and your college group shouldn’t get the same reply. Tell Reply AI who someone is to you, pick a default tone, and add notes like “we talk in Hindi” or “inside joke about chai”.</p>
          <ul className="space-y-2">
            <Check>Saved only on your device</Check>
            <Check>Pause Reply AI completely for private chats</Check>
          </ul>
        </Row>

        <Row flip eyebrow="Your words" icon="pencil" title="Tell it what to say, it says it your way" shot="/shots/14-tone-menu.png" alt="The tone menu open above the suggestions">
          <p>
            Know what you want to say but not how? Type it in the <strong className="text-ink">“Tell it what to say…”</strong> box (“say yes but after 7”, “ask if she’s feeling better”, “politely say no”) and all three replies are rewritten around it.
          </p>
        </Row>
      </div>

      <section className="mx-auto max-w-6xl px-5 pb-8">
        <SectionHead eyebrow="And more" icon="plus" title="The details that make it feel right" />
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {(
            [
              ['listChecks', 'Catch me up', '200 messages in the group? One click: what’s going on, what’s asked of you (each with a Reply button), and the plans and dates.', 'brand'],
              ['chevronRight', 'Next chat (Alt+N)', 'Jumps to the next chat waiting for your reply, @mentions first, muted groups skipped. Alt+1, Enter, Alt+N: a whole inbox in minutes.', 'mint'],
              ['reply', 'Reads the whole thread', 'Sees who replied to what, keeps older messages that tag you, and answers the message you picked with Reply.', 'amber'],
              ['pointer', 'Pick what to answer', 'With the panel open, just click the messages a reply should cover, from anyone and any time. One reply answers them all, the chatter stays out.', 'brand'],
              ['keyboard', 'Keyboard shortcuts', 'Alt+R for suggestions, Alt+1–3 to insert, Alt+N next chat, Alt+C catch up, Esc to close.', 'mint'],
              ['undo', 'Undo', 'Inserting a suggestion over your draft? One click on Undo brings your draft back.', 'mint'],
              ['moon', 'Light and dark', 'Follows WhatsApp’s theme automatically, so it never looks out of place.', 'amber'],
              ['shield', 'Masks personal details', 'Phone numbers, e-mails, UPI ids, links, card numbers and OTPs are replaced before anything reaches Groq.', 'mint'],
              ['cpu', 'Pick your model', 'GPT-OSS 120B by default, 20B as automatic backup, or any chat model your Groq key can use.', 'brand'],
              ['download', 'Your data, portable', 'Export a backup, restore it on another computer, or delete everything in one click.', 'amber'],
              ['globe', 'Indian languages', 'Hindi, Marathi, Bengali, Tamil, Telugu, Gujarati, Punjabi and more, in their own script or in English letters. Hindi verbs about you match you: “aa rahi hu” or “aa raha hu”.', 'brand'],
              ['zap', 'Made for the free plan', 'A request is about 1,000–1,600 tokens. When one free model is busy, the next takes over, so you rarely wait.', 'mint'],
            ] as const
          ).map(([icon, title, text, tint], i) => (
            <Reveal key={title} delay={(i % 3) * 0.06}>
              <FeatureCard icon={icon} title={title} tint={tint}>
                {text}
              </FeatureCard>
            </Reveal>
          ))}
        </div>
      </section>

      <FinalCta />
    </>
  );
}
