import type { Metadata } from 'next';
import Link from 'next/link';
import { FinalCta } from '@/components/FinalCta';
import { Icon, type IconName } from '@/components/Icon';
import { Reveal } from '@/components/motion';
import { Callout, PageHeader, SectionHead } from '@/components/ui';

export const metadata: Metadata = {
  title: 'How it works',
  description: 'What happens between tapping “Replies” and seeing three suggestions: reading the chat, masking personal details, your style profile, Groq, and learning from edits.',
};

const PIPELINE: { icon: IconName; where: 'device' | 'groq' | 'you'; title: string; text: string }[] = [
  { icon: 'message', where: 'device', title: 'Reads the open chat', text: 'The recent messages on screen, when you ask for replies. Paused chats are skipped entirely.' },
  { icon: 'shield', where: 'device', title: 'Masks personal details', text: 'Phone numbers, e-mail and UPI ids, links, card numbers and OTP codes become placeholders like [number].' },
  { icon: 'user', where: 'device', title: 'Adds your style', text: 'Your style guide, your habits, who this person is to you, and a few of your real replies to similar messages.' },
  { icon: 'zap', where: 'groq', title: 'Groq writes three replies', text: 'Sent directly from your browser to Groq with your own key. Usually back in about a second.' },
  { icon: 'send', where: 'you', title: 'You pick and press Enter', text: 'Click a suggestion to put it in the message box. Edit freely. Nothing is ever sent for you.' },
  { icon: 'history', where: 'device', title: 'It learns from you', text: 'If learning is on, your own messages in chats you open, what you send, and how you changed the suggestion all improve the next ones.' },
];

const WHERE = {
  device: { label: 'On your device', cls: 'bg-mint-soft text-mint' },
  groq: { label: 'Groq', cls: 'bg-brand-soft text-brand-ink' },
  you: { label: 'You', cls: 'bg-amber-soft text-amber' },
} as const;

export default function HowItWorks() {
  return (
    <>
      <PageHeader
        eyebrow="How it works"
        icon="zap"
        title={
          <>
            From “typing…” to <span className="grad-text">sent</span>, step by step
          </>
        }
        text="No magic and no hidden servers. Here is exactly what happens when you tap Replies."
      />

      <section className="mx-auto max-w-4xl px-5 py-12">
        <ol className="relative space-y-4">
          <div className="absolute top-6 bottom-6 left-[27px] w-px bg-gradient-to-b from-violet/50 via-indigo/40 to-teal/50 md:left-[31px]" aria-hidden="true" />
          {PIPELINE.map((step, i) => (
            <Reveal key={step.title} delay={i * 0.05}>
              <li className="relative flex gap-5">
                <div className="grad relative z-10 grid size-14 shrink-0 place-items-center rounded-2xl text-white shadow-lg md:size-16">
                  <Icon name={step.icon} size={24} />
                </div>
                <div className="card flex-1 p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-faint">Step {i + 1}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${WHERE[step.where].cls}`}>{WHERE[step.where].label}</span>
                  </div>
                  <h2 className="mt-1.5 text-xl font-semibold tracking-tight">{step.title}</h2>
                  <p className="mt-1.5 leading-relaxed text-muted">{step.text}</p>
                </div>
              </li>
            </Reveal>
          ))}
        </ol>
      </section>

      <section className="border-y border-line bg-surface py-20">
        <div className="mx-auto max-w-6xl px-5">
          <SectionHead eyebrow="Style learning" icon="wand" title="How it learns to sound like you" text="Three sources, all optional, all stored on your computer." />
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {(
              [
                ['message', 'Chats you open', 'Your own messages already on screen become examples, each paired with what the other person had said.'],
                ['pencil', 'Your edits', 'Removed a full stop? Swapped “okay” for “ok”? Made it shorter? Those patterns become rules.'],
                ['upload', 'Chat exports', 'Import a WhatsApp “Export chat” file (.txt or .zip) to give it hundreds of your real replies at once.'],
              ] as const
            ).map(([icon, title, text], i) => (
              <Reveal key={title} delay={i * 0.06} className="rounded-3xl border border-line bg-bg p-6">
                <Icon name={icon} size={22} className="text-brand-ink" />
                <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                <p className="mt-2 leading-relaxed text-muted">{text}</p>
              </Reveal>
            ))}
          </div>
          <Reveal className="mx-auto mt-10 max-w-3xl">
            <Callout icon="bulb">
              Once it has enough of your messages, Reply AI asks the AI to write a short <strong>style guide</strong> about you (“lowercase, rarely uses full stops, mixes Hindi and English, 🔥 for excitement”). You can read and edit it in Settings → My style, and your words always win.
            </Callout>
          </Reveal>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-5 py-20">
        <SectionHead eyebrow="Transparency" icon="eye" title="What goes where" />
        <Reveal className="card mt-10 overflow-x-auto p-2">
          <table className="w-full min-w-[560px] text-left text-[15px]">
            <thead>
              <tr className="text-sm text-faint">
                <th className="px-4 py-3 font-semibold">Data</th>
                <th className="px-4 py-3 font-semibold">Stored</th>
                <th className="px-4 py-3 font-semibold">Sent to Groq</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(
                [
                  ['Recent messages of the open chat', 'Only if learning is on: your own replies, each with the message it answered', 'Yes, masked, when you ask for replies'],
                  ['Your style guide and habits', 'Your browser', 'Yes, as instructions'],
                  ['A few of your past replies', 'Your browser', 'Yes, as examples'],
                  ['Chat names, relationship notes, tones', 'Your browser', 'Only for the chat you’re in'],
                  ['Your Groq API key', 'Your browser, encrypted', 'Only as the request’s login'],
                  ['Usage counts (requests today)', 'Your browser', 'No'],
                  ['Anything at all', 'Never on our servers (we have none)', '—'],
                ] as const
              ).map(([what, stored, sent]) => (
                <tr key={what}>
                  <td className="px-4 py-3.5 font-medium">{what}</td>
                  <td className="px-4 py-3.5 text-muted">{stored}</td>
                  <td className="px-4 py-3.5 text-muted">{sent}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Reveal>
        <p className="mt-6 text-center text-muted">
          Full details in the{' '}
          <Link href="/privacy/" className="font-semibold text-brand-ink hover:underline">
            privacy policy
          </Link>
          .
        </p>
      </section>

      <section className="mx-auto max-w-4xl px-5">
        <SectionHead eyebrow="Under the hood" icon="cpu" title="Built to be fast and reliable" />
        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          {(
            [
              ['Small, careful prompts', 'Each request is about 1,000–1,600 tokens: the newest messages first and the best-matching examples, counted per script so Hindi, Tamil or Bengali chats fit Groq’s free limits too.'],
              ['Structured answers', 'Replies come back as strict JSON, with fallbacks if a model doesn’t support it, so cards never show garbled text.'],
              ['Switches models at the limit', 'Groq’s free limits are per model. When your model’s minute is used up, the request goes to another free model instead of waiting. If your model is retired, it switches to your backup and remembers.'],
              ['Minimal permissions, no remote code', 'Everything it runs ships inside the extension. It can only reach web.whatsapp.com (to show the panel), api.groq.com and its own storage.'],
            ] as const
          ).map(([title, text]) => (
            <Reveal key={title} className="card p-5">
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-1.5 leading-relaxed text-muted">{text}</p>
            </Reveal>
          ))}
        </div>
      </section>

      <FinalCta />
    </>
  );
}
