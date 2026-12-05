'use client';

import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Icon, Logo } from './Icon';
import { EASE } from './motion';

interface Scenario {
  tab: string;
  name: string;
  sub: string;
  color: string;
  earlier: { me: boolean; text: string }[];
  incoming: string[];
  tone: string;
  understanding: string;
  replies: { label: string; text: string }[];
  pick: number;
  tweak: string;
}

const SCENARIOS: Scenario[] = [
  {
    tab: 'Friend · Hinglish',
    name: 'Rahul',
    sub: 'online',
    color: '#f59e0b',
    earlier: [
      { me: false, text: 'bhai kal free hai?' },
      { me: true, text: 'haan bol, kya scene hai' },
      { me: true, text: 'acha sun, tickets tu book kar dega na?' },
    ],
    incoming: ['kal movie chal rahe ho? 🍿', 'tickets 7 baje ke hain'],
    tone: '✨ Auto',
    understanding: 'Rahul is asking if you’re in for the 7 pm movie',
    replies: [
      { label: 'Say yes', text: 'haan pakka 🔥 main aa raha' },
      { label: 'Ask', text: 'kaunsi movie hai bhai?' },
      { label: 'Not today', text: 'yaar kal nahi ho payega 😕' },
    ],
    pick: 0,
    tweak: ' popcorn meri taraf se',
  },
  {
    tab: 'Mom · Hindi',
    name: 'Mummy',
    sub: 'last seen today',
    color: '#ec4899',
    earlier: [
      { me: false, text: 'pahunch gaye?' },
      { me: true, text: 'haan mummy, office pahunch gaya' },
    ],
    incoming: ['beta khana kha liya? 🍲', 'time pe kha lena'],
    tone: '🤗 Caring',
    understanding: 'Mom is checking whether you have eaten',
    replies: [
      { label: 'Reassure', text: 'haan mummy, abhi khaya 😊' },
      { label: 'Soon', text: 'bas 10 min me kha leta hu' },
      { label: 'Ask back', text: 'haan kha liya, aapne khaya?' },
    ],
    pick: 2,
    tweak: ' ❤️',
  },
  {
    tab: 'Work · English',
    name: 'Meera (Work)',
    sub: 'typing…',
    color: '#8b5cf6',
    earlier: [
      { me: false, text: 'Hi! Could you share the final deck?' },
      { me: true, text: 'Sure, sending it tonight.' },
    ],
    incoming: ['Thanks! Also, can we move tomorrow’s call to 11 am?'],
    tone: '💼 Professional',
    understanding: 'Meera wants to move tomorrow’s call to 11 am',
    replies: [
      { label: 'Agree', text: '11 works for me, see you then!' },
      { label: 'Counter', text: 'Could we do 11:30 instead?' },
      { label: 'Confirm', text: 'Sure, I’ll update the invite.' },
    ],
    pick: 0,
    tweak: '',
  },
];

type Phase = 'chat' | 'loading' | 'cards' | 'picked' | 'inserted' | 'sent';

const T = { open: 2100, cards: 2900, pick: 4700, insert: 5200, type: 5700, send: 7000, next: 9200 };

export function Demo() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '-80px' });
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('chat');
  const [shown, setShown] = useState(0);
  const [composer, setComposer] = useState('');
  const [run, setRun] = useState(0);
  const s = SCENARIOS[index] as Scenario;
  const reply = s.replies[s.pick]?.text ?? '';

  useEffect(() => {
    if (reduce) {
      setShown(s.incoming.length);
      setPhase('cards');
      setComposer('');
      return;
    }
    if (!inView) return;
    setPhase('chat');
    setShown(0);
    setComposer('');
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    s.incoming.forEach((_, i) => at(450 + i * 750, () => setShown(i + 1)));
    at(T.open, () => setPhase('loading'));
    at(T.cards, () => setPhase('cards'));
    at(T.pick, () => setPhase('picked'));
    at(T.insert, () => {
      setPhase('inserted');
      setComposer(reply);
    });
    [...s.tweak].forEach((_, i) => at(T.type + i * 55, () => setComposer(reply + [...s.tweak].slice(0, i + 1).join(''))));
    at(T.send, () => setPhase('sent'));
    at(T.next, () => setIndex((i) => (i + 1) % SCENARIOS.length));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [index, inView, reduce, run, s, reply]);

  const panelOpen = phase === 'loading' || phase === 'cards' || phase === 'picked' || phase === 'inserted';
  const sentText = reply + s.tweak;

  return (
    <div ref={ref} className="relative">
      <div className="card relative flex h-[640px] flex-col overflow-hidden rounded-[1.6rem] shadow-[var(--shadow-lift)] sm:h-[540px]" role="img" aria-label={`Demo: ${s.understanding}. Reply AI suggests three replies, such as “${reply}”.`}>
        {/* header */}
        <div className="flex shrink-0 items-center gap-3 border-b border-line bg-surface px-4 py-3">
          <div className="grid size-9 place-items-center rounded-full text-sm font-bold text-white" style={{ background: s.color }}>
            {s.name[0]}
          </div>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[15px] font-semibold">{s.name}</div>
            <div className="text-xs text-faint">{s.sub}</div>
          </div>
          <div className="ml-auto flex gap-1.5" aria-hidden="true">
            <span className="size-2.5 rounded-full bg-line-strong" />
            <span className="size-2.5 rounded-full bg-line-strong" />
            <span className="size-2.5 rounded-full bg-line-strong" />
          </div>
        </div>

        {/* messages */}
        <div className="relative flex min-h-0 flex-1 flex-col justify-end gap-1.5 overflow-hidden bg-surface-2 px-4 pt-4 pb-3">
          <div className="flex flex-col gap-1.5">
            {s.earlier.map((m, i) => (
              <Bubble key={`e${index}-${i}`} me={m.me} text={m.text} />
            ))}
            <AnimatePresence initial={false}>
              {s.incoming.slice(0, shown).map((t, i) => (
                <Bubble key={`i${index}-${i}-${run}`} me={false} text={t} animate />
              ))}
              {phase === 'sent' && <Bubble key={`s${index}-${run}`} me text={sentText} animate />}
            </AnimatePresence>
          </div>

          <AnimatePresence>
            {phase === 'chat' && shown === s.incoming.length && (
              <motion.div
                key="fab"
                initial={{ opacity: 0, scale: 0.85, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.35, ease: EASE }}
                className="grad absolute right-4 bottom-3 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
              >
                <Icon name="sparkles" size={14} />
                Replies
                <motion.span
                  className="absolute inset-0 rounded-full ring-2 ring-indigo/50"
                  animate={{ scale: [1, 1.25], opacity: [0.8, 0] }}
                  transition={{ duration: 1.1, repeat: Infinity }}
                />
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {phase === 'sent' && (
              <motion.div
                key="toast"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, delay: 0.25 }}
                className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-2 rounded-xl bg-night px-3.5 py-2 text-xs font-medium whitespace-nowrap text-white shadow-lg"
              >
                <Icon name="check" size={14} stroke={2.6} className="text-teal" />
                {s.tweak ? 'Learned from your edit' : 'Sent — and remembered'}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* suggestions panel */}
        <AnimatePresence initial={false}>
          {panelOpen && (
            <motion.div
              key="panel"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.45, ease: EASE }}
              className="shrink-0 overflow-hidden border-t border-line bg-surface"
            >
              <div className="px-3 pt-3 pb-3">
                <div className="mb-2.5 flex items-center gap-2 text-xs">
                  <Logo size={18} />
                  <span className="font-semibold text-brand-ink">Reply AI</span>
                  <span className="h-3 w-px bg-line-strong" />
                  <span className="min-w-0 flex-1 truncate text-muted">{phase === 'loading' ? 'Reading the chat…' : s.understanding}</span>
                  <span className="shrink-0 rounded-full border border-line bg-surface-2 px-2 py-0.5 font-medium">{s.tone}</span>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {s.replies.map((r, i) =>
                    phase === 'loading' ? (
                      <div key={`sk${i}`} className="rounded-xl border border-line p-2.5">
                        <div className="h-2.5 w-12 animate-pulse rounded bg-surface-3" />
                        <div className="mt-2 h-2.5 w-full animate-pulse rounded bg-surface-3" />
                        <div className="mt-1.5 h-2.5 w-2/3 animate-pulse rounded bg-surface-3" />
                      </div>
                    ) : (
                      <motion.div
                        key={`c${index}-${i}`}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.35, delay: i * 0.07, ease: EASE }}
                        className={`relative rounded-xl border p-2.5 text-left transition-colors duration-300 ${
                          (phase === 'picked' || phase === 'inserted') && i === s.pick
                            ? 'border-teal bg-mint-soft/60 ring-2 ring-teal/30'
                            : 'border-line bg-surface'
                        }`}
                      >
                        <span className="inline-block rounded-md bg-brand-soft px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-brand-ink uppercase">{r.label}</span>
                        <div className="mt-1.5 text-[13px] leading-snug">{r.text}</div>
                        <div className="mt-2 flex items-center justify-between">
                          <kbd className="!text-[11px]">Alt {i + 1}</kbd>
                          {phase === 'inserted' && i === s.pick && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-mint">
                              <Icon name="check" size={12} stroke={2.6} /> Inserted
                            </span>
                          )}
                        </div>
                      </motion.div>
                    ),
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* composer */}
        <div className="flex shrink-0 items-center gap-2.5 border-t border-line bg-surface px-3 py-2.5">
          <div className="min-h-10 flex-1 truncate rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm">
            {composer ? (
              <span>
                {composer}
                {phase === 'inserted' && <span className="ml-0.5 inline-block h-4 w-px translate-y-0.5 animate-pulse bg-ink" />}
              </span>
            ) : (
              <span className="text-faint">Type a message</span>
            )}
          </div>
          <div className="grad grid size-10 shrink-0 place-items-center rounded-full text-white">
            <Icon name="send" size={17} />
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap justify-center gap-2" role="group" aria-label="Demo conversations">
        {SCENARIOS.map((sc, i) => (
          <button
            key={sc.tab}
            type="button"
            aria-pressed={i === index}
            onClick={() => {
              setIndex(i);
              setRun((r) => r + 1);
            }}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
              i === index ? 'border-brand/40 bg-brand-soft text-brand-ink' : 'border-line bg-surface text-muted hover:text-ink'
            }`}
          >
            {sc.tab}
          </button>
        ))}
      </div>
    </div>
  );
}

function Bubble({ me, text, animate = false }: { me: boolean; text: string; animate?: boolean }) {
  const cls = `max-w-[78%] rounded-2xl px-3.5 py-2 text-[14px] leading-snug shadow-[0_1px_1px_rgb(0_0_0/5%)] ${
    me ? 'ml-auto rounded-br-md bg-[#e3e1ff]' : 'rounded-bl-md bg-surface'
  }`;
  if (!animate) return <div className={cls}>{text}</div>;
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.35, ease: EASE }}
      className={cls}
    >
      {text}
    </motion.div>
  );
}
