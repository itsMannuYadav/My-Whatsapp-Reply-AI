import type { Metadata } from 'next';
import { FinalCta } from '@/components/FinalCta';
import { Icon } from '@/components/Icon';
import { slug } from '@/components/Markdown';
import { PageHeader } from '@/components/ui';
import { FAQS, type Faq } from '@/data/content';

export const metadata: Metadata = {
  title: 'FAQ',
  description: 'Answers about My WhatsApp Reply AI: cost, privacy, Groq keys, Hinglish, shortcuts and troubleshooting.',
};

const GROUPS: Faq['group'][] = ['Basics', 'Privacy & safety', 'Groq & cost', 'Using it', 'Troubleshooting'];

export default function FaqPage() {
  return (
    <>
      <PageHeader eyebrow="FAQ" icon="info" title="Questions, answered" text="Can’t find yours? The setup guide covers installation and the most common problems step by step." />
      <div className="mx-auto max-w-3xl px-5 py-8">
        <nav aria-label="FAQ sections" className="mb-12 flex flex-wrap justify-center gap-2">
          {GROUPS.map((g) => (
            <a key={g} href={`#${slug(g)}`} className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm font-medium text-muted transition hover:border-brand/40 hover:text-brand-ink">
              {g}
            </a>
          ))}
        </nav>
        <div className="space-y-14">
          {GROUPS.map((g) => (
            <section key={g} id={slug(g)} className="scroll-mt-28">
              <h2 className="text-xl font-bold tracking-tight">{g}</h2>
              <div className="mt-4 space-y-3">
                {FAQS.filter((f) => f.group === g).map((f) => (
                  <details key={f.q} id={slug(f.q)} className="scroll-mt-28 rounded-2xl border border-line bg-surface pb-1 shadow-[var(--shadow-soft)] [&:not([open])]:pb-0">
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
            </section>
          ))}
        </div>
      </div>
      <FinalCta />
    </>
  );
}
