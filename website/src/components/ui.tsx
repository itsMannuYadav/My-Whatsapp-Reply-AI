import { Icon, type IconName } from './Icon';
import { Reveal } from './motion';

export function Eyebrow({ icon, children }: { icon?: IconName; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/20 bg-brand-soft px-3 py-1 text-xs font-semibold tracking-wide text-brand-ink uppercase">
      {icon && <Icon name={icon} size={13} stroke={2.2} />}
      {children}
    </span>
  );
}

export function SectionHead({ eyebrow, icon, title, text, center = true }: { eyebrow?: string; icon?: IconName; title: React.ReactNode; text?: React.ReactNode; center?: boolean }) {
  return (
    <Reveal className={`max-w-2xl ${center ? 'mx-auto text-center' : ''}`}>
      {eyebrow && <Eyebrow icon={icon}>{eyebrow}</Eyebrow>}
      <h2 className="mt-4 text-3xl leading-tight font-bold tracking-tight text-balance md:text-[2.6rem]">{title}</h2>
      {text && <p className="mt-4 text-lg leading-relaxed text-pretty text-muted">{text}</p>}
    </Reveal>
  );
}

/** Top of every inner page. */
export function PageHeader({ eyebrow, icon, title, text }: { eyebrow: string; icon?: IconName; title: React.ReactNode; text: React.ReactNode }) {
  return (
    <section className="aurora relative overflow-hidden pt-32 pb-14 md:pt-40">
      <div className="mx-auto max-w-3xl px-5 text-center">
        <Eyebrow icon={icon}>{eyebrow}</Eyebrow>
        <h1 className="mt-5 text-4xl leading-[1.08] font-bold tracking-tight text-balance md:text-6xl">{title}</h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-pretty text-muted">{text}</p>
      </div>
    </section>
  );
}

export function FeatureCard({ icon, title, children, tint = 'brand' }: { icon: IconName; title: string; children: React.ReactNode; tint?: 'brand' | 'mint' | 'amber' }) {
  const tints = {
    brand: 'bg-brand-soft text-brand-ink',
    mint: 'bg-mint-soft text-mint',
    amber: 'bg-amber-soft text-amber',
  } as const;
  return (
    <div className="card h-full p-6 transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)]">
      <div className={`grid size-11 place-items-center rounded-xl ${tints[tint]}`}>
        <Icon name={icon} size={21} />
      </div>
      <h3 className="mt-5 text-lg font-semibold tracking-tight">{title}</h3>
      <div className="mt-2 leading-relaxed text-muted">{children}</div>
    </div>
  );
}

/** A real screenshot of the extension in a simple browser frame. */
export function Shot({ src, alt, caption, className = '' }: { src: string; alt: string; caption?: string; className?: string }) {
  return (
    <figure className={className}>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-lift)]">
        <div className="flex items-center gap-1.5 border-b border-line bg-surface-2 px-3.5 py-2.5" aria-hidden="true">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
        </div>
        <img src={src} alt={alt} loading="lazy" decoding="async" className="block h-auto w-full" />
      </div>
      {caption && <figcaption className="mt-3 text-center text-sm text-muted">{caption}</figcaption>}
    </figure>
  );
}

export function Callout({ icon = 'info', tone = 'brand', children }: { icon?: IconName; tone?: 'brand' | 'mint' | 'amber'; children: React.ReactNode }) {
  const tones = {
    brand: 'border-brand/20 bg-brand-soft/70 text-ink',
    mint: 'border-mint/25 bg-mint-soft text-ink',
    amber: 'border-amber/25 bg-amber-soft text-ink',
  } as const;
  const iconTone = { brand: 'text-brand-ink', mint: 'text-mint', amber: 'text-amber' } as const;
  return (
    <div className={`flex gap-3 rounded-2xl border p-4 leading-relaxed ${tones[tone]}`}>
      <Icon name={icon} size={20} className={`mt-0.5 shrink-0 ${iconTone[tone]}`} />
      <div className="text-[15px]">{children}</div>
    </div>
  );
}
