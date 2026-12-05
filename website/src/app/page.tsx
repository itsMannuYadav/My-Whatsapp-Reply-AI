import Link from 'next/link';
import { Demo } from '@/components/Demo';
import { GetButton, GhostButton } from '@/components/Get';
import { Icon, type IconName } from '@/components/Icon';
import { Reveal } from '@/components/motion';
import { OnComputer } from '@/components/OnComputer';
import { Eyebrow, FeatureCard, SectionHead, Shot } from '@/components/ui';
import { FAQS } from '@/data/content';
import { FinalCta } from '@/components/FinalCta';

const TRUST: { icon: IconName; text: string }[] = [
  { icon: 'lock', text: 'No account, no servers' },
  { icon: 'shield', text: 'Chats stay on your device' },
  { icon: 'pencil', text: 'Never sends on its own' },
];

const STEPS: { icon: IconName; title: string; text: React.ReactNode }[] = [
  {
    icon: 'message',
    title: 'Open any chat',
    text: 'In WhatsApp Web, as usual. A small “Replies” button waits above the message box.',
  },
  {
    icon: 'sparkles',
    title: 'Tap Replies',
    text: (
      <>
        Or press <kbd>Alt</kbd> + <kbd>R</kbd>. In about a second you get three replies, each a different way to answer, all in your voice.
      </>
    ),
  },
  {
    icon: 'send',
    title: 'Pick, tweak, press Enter',
    text: 'One click puts it in the message box. Edit it if you like and send it yourself. Your edits teach it for next time.',
  },
];

export default function Home() {
  return (
    <>
      {/* Hero */}
      <section className="aurora relative overflow-hidden pt-28 pb-20 md:pt-36">
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <Reveal>
              <Eyebrow icon="sparkles">Free Chrome extension for WhatsApp Web</Eyebrow>
              <h1 className="mt-6 text-5xl leading-[1.04] font-bold tracking-tight text-balance md:text-7xl">
                Replies that sound <span className="grad-text">exactly like you.</span>
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-pretty text-muted md:text-xl">
                Reply AI reads the conversation, learns how <em>you</em> text (your words, your Hinglish, your emojis) and suggests three replies you can send in one click.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <GetButton size="lg" />
                <GhostButton href="/how-it-works/">
                  See how it works
                  <Icon name="arrowRight" size={17} />
                </GhostButton>
              </div>
              <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
                {TRUST.map((t) => (
                  <li key={t.text} className="flex items-center gap-2">
                    <Icon name={t.icon} size={16} className="text-mint" />
                    {t.text}
                  </li>
                ))}
              </ul>
              <OnComputer className="mt-6" />
            </Reveal>
          </div>
          <Reveal delay={0.15}>
            <Demo />
          </Reveal>
        </div>
      </section>

      {/* Not a robot */}
      <section className="mx-auto max-w-6xl px-5 py-20">
        <SectionHead
          eyebrow="Your voice"
          icon="wand"
          title={
            <>
              Sounds like you. <span className="grad-text">Not like a chatbot.</span>
            </>
          }
          text="Most AI replies are polite, long and obviously written by AI. Reply AI copies how you actually text, down to the spelling."
        />
        <Reveal className="mx-auto mt-12 grid max-w-4xl gap-5 md:grid-cols-2">
          <div className="card p-6">
            <div className="text-xs font-semibold tracking-wide text-faint uppercase">They wrote</div>
            <div className="mt-3 inline-block rounded-2xl rounded-bl-md bg-surface-2 px-4 py-2.5">bhai kal ka plan final? 🤔</div>
            <div className="mt-6 flex items-center gap-2 text-xs font-semibold tracking-wide text-faint uppercase">
              <Icon name="x" size={14} className="text-[#d92d3a]" /> A generic AI reply
            </div>
            <div className="mt-3 rounded-2xl rounded-br-md bg-surface-2 px-4 py-2.5 text-muted">
              Yes, the plan for tomorrow has been finalized. Please let me know if you need any further details. Looking forward to it!
            </div>
          </div>
          <div className="card relative overflow-hidden p-6 ring-2 ring-brand/25">
            <div className="grad absolute inset-x-0 top-0 h-1" />
            <div className="text-xs font-semibold tracking-wide text-faint uppercase">Reply AI, after learning you</div>
            <div className="mt-3 space-y-2">
              {['haan pakka 🔥 7 baje milte', 'final hi samjh, tu bas time pe aa jaana 😂', 'haan bhai, venue bhejta hu'].map((t, i) => (
                <div key={t} className="flex items-start gap-3 rounded-2xl rounded-br-md bg-[#e3e1ff] px-4 py-2.5">
                  <kbd className="mt-0.5 shrink-0">Alt {i + 1}</kbd>
                  <span>{t}</span>
                </div>
              ))}
            </div>
            <p className="mt-5 text-sm text-muted">Lowercase, no full stops, “haan pakka”, 🔥. Because that’s how this person texts.</p>
          </div>
        </Reveal>
      </section>

      {/* Steps */}
      <section className="border-y border-line bg-surface py-20">
        <div className="mx-auto max-w-6xl px-5">
          <SectionHead eyebrow="How it works" icon="zap" title="Three replies in about a second" text="No new app to learn. It lives right inside WhatsApp Web." />
          <ol className="mt-14 grid gap-6 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <Reveal key={s.title} delay={i * 0.08}>
                <li className="relative h-full rounded-3xl border border-line bg-bg p-7">
                  <div className="flex items-center gap-3">
                    <span className="grad grid size-9 place-items-center rounded-full text-sm font-bold text-white">{i + 1}</span>
                    <Icon name={s.icon} size={20} className="text-brand-ink" />
                  </div>
                  <h3 className="mt-5 text-xl font-semibold tracking-tight">{s.title}</h3>
                  <p className="mt-2 leading-relaxed text-muted">{s.text}</p>
                </li>
              </Reveal>
            ))}
          </ol>
          <div className="mt-10 text-center">
            <Link href="/how-it-works/" className="inline-flex items-center gap-1.5 font-semibold text-brand-ink hover:underline">
              What happens behind the scenes <Icon name="arrowRight" size={16} />
            </Link>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-5 py-20">
        <SectionHead eyebrow="Features" icon="sparkles" title="Small panel. A lot of thought." />
        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {(
            [
              ['wand', 'Learns your voice', 'From your own messages and every edit you make. The more you chat, the more it sounds like you.', 'brand'],
              ['globe', 'Fluent in Hinglish', 'English, Hinglish, Roman Hindi or हिंदी, matched to each chat. It keeps your spellings: nhi, kr, acha.', 'mint'],
              ['smile', '13 tones', 'Auto, friendly, funny, caring, professional, sorry, firm… Set a default per chat, like formal for your boss.', 'amber'],
              ['pencil', 'Tell it what to say', '“Say yes but after 7.” Type what the reply should say and all three are rewritten around it.', 'brand'],
              ['users', 'Knows who’s who', 'Tell it someone is your mom, your college gang or a client, and replies are pitched right.', 'mint'],
              ['keyboard', 'Keyboard first', 'Alt+R for replies, Alt+1 to 3 to insert, Alt+N for the next chat waiting on you. Your hands never leave the keyboard.', 'amber'],
            ] as const
          ).map(([icon, title, text, tint], i) => (
            <Reveal key={title} delay={(i % 3) * 0.06}>
              <FeatureCard icon={icon} title={title} tint={tint}>
                {text}
              </FeatureCard>
            </Reveal>
          ))}
        </div>
        <div className="mt-10 text-center">
          <GhostButton href="/features/">
            All features <Icon name="arrowRight" size={17} />
          </GhostButton>
        </div>
      </section>

      {/* Screenshots */}
      <section className="mx-auto max-w-6xl px-5 pb-8">
        <SectionHead eyebrow="The real thing" icon="eye" title="Designed to stay out of your way" text="It follows your WhatsApp theme, sits just above the message box and closes when you’re done." />
        <div className="mt-12 grid gap-8 lg:grid-cols-2">
          <Reveal>
            <Shot src="/shots/11-chat-suggestions.png" alt="The Reply AI panel above the message box with three suggested replies" caption="Three suggestions, each a different way to answer" />
          </Reveal>
          <Reveal delay={0.1}>
            <Shot src="/shots/15-dark-mode.png" alt="The Reply AI panel in dark mode with the Funny tone selected" caption="Dark mode, with the Funny tone picked" />
          </Reveal>
        </div>
      </section>

      {/* Privacy band */}
      <section className="mx-auto max-w-6xl px-5 py-20">
        <Reveal>
          <div className="relative overflow-hidden rounded-[2rem] bg-night px-7 py-14 text-white md:px-14">
            <div className="pointer-events-none absolute -top-24 -right-24 size-80 rounded-full bg-indigo/30 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-28 -left-10 size-72 rounded-full bg-teal/20 blur-3xl" />
            <div className="relative grid gap-10 md:grid-cols-[1.1fr_1fr] md:items-center">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide uppercase">
                  <Icon name="shield" size={13} /> Private by design
                </span>
                <h2 className="mt-5 text-3xl leading-tight font-bold tracking-tight md:text-4xl">Your chats never touch our servers. We don’t have any.</h2>
                <p className="mt-4 text-lg leading-relaxed text-white/70">
                  Your style profile, learned messages and Groq key live only in your browser. Suggestions go straight from your computer to Groq, with phone numbers, e-mails and links masked first.
                </p>
                <Link href="/privacy/" className="mt-6 inline-flex items-center gap-1.5 font-semibold text-teal hover:underline">
                  Read the privacy policy <Icon name="arrowRight" size={16} />
                </Link>
              </div>
              <ul className="grid gap-3">
                {(
                  [
                    ['lock', 'Learning is off until you say yes'],
                    ['pause', 'Pause it for any chat, any time'],
                    ['download', 'Export or delete everything in one click'],
                    ['key', 'Your Groq key is encrypted on your device'],
                  ] as const
                ).map(([icon, text]) => (
                  <li key={text} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3.5">
                    <Icon name={icon} size={19} className="text-teal" />
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Reveal>
      </section>

      {/* Groq */}
      <section className="mx-auto max-w-6xl px-5 pb-20">
        <div className="grid gap-8 md:grid-cols-2 md:items-center">
          <SectionHead
            center={false}
            eyebrow="Free forever"
            icon="zap"
            title="Free, thanks to Groq"
            text={
              <>
                The AI runs on <strong className="text-ink">Groq</strong>, which serves open models at incredible speed and gives everyone a free API key. You bring your own key in about a minute, so there’s no middleman, no bill and no limit we set.
              </>
            }
          />
          <Reveal className="card p-6">
            <ul className="divide-y divide-line">
              {(
                [
                  ['GPT-OSS 120B', 'Default. The most natural, nuanced replies.', 'Best quality'],
                  ['GPT-OSS 20B', 'Automatic backup. Snappy and light on quota.', 'Fastest'],
                  ['Any chat model on your key', 'Switch in settings whenever you like.', 'Your choice'],
                ] as const
              ).map(([name, text, tag]) => (
                <li key={name} className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
                  <div>
                    <div className="font-semibold">{name}</div>
                    <div className="text-sm text-muted">{text}</div>
                  </div>
                  <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-ink">{tag}</span>
                </li>
              ))}
            </ul>
            <Link href="/setup/#groq-key" className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-ink hover:underline">
              How to get your free key <Icon name="arrowRight" size={15} />
            </Link>
          </Reveal>
        </div>
      </section>

      {/* FAQ teaser */}
      <section className="border-t border-line bg-surface py-20">
        <div className="mx-auto max-w-3xl px-5">
          <SectionHead eyebrow="Questions" icon="info" title="Good to know" />
          <div className="mt-10 space-y-3">
            {FAQS.filter((f) => ['Is it really free?', 'Where are my chats stored?', 'Will WhatsApp ban me for using it?', 'Does it understand Hindi and Hinglish?'].includes(f.q)).map((f) => (
              <details key={f.q} className="group rounded-2xl border border-line bg-bg pb-1 [&:not([open])]:pb-0">
                <summary className="flex items-center justify-between gap-4 px-5 py-4 font-semibold">
                  {f.q}
                  <Icon name="chevronDown" size={18} className="chev shrink-0 text-muted transition-transform" />
                </summary>
                {f.a.map((p, i) => (
                  <p key={p} className={`px-5 pb-3 leading-relaxed text-muted ${i === 0 ? '-mt-1' : ''}`}>
                    {p}
                  </p>
                ))}
              </details>
            ))}
          </div>
          <div className="mt-8 text-center">
            <Link href="/faq/" className="inline-flex items-center gap-1.5 font-semibold text-brand-ink hover:underline">
              All questions <Icon name="arrowRight" size={16} />
            </Link>
          </div>
        </div>
      </section>

      <FinalCta />
    </>
  );
}
