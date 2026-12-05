import Link from 'next/link';
import { DISCLAIMER, SITE } from '@/lib/site';
import { Logo } from './Icon';

const COLUMNS = [
  {
    title: 'Product',
    links: [
      { href: '/features/', label: 'Features' },
      { href: '/how-it-works/', label: 'How it works' },
      { href: '/setup/', label: 'Setup guide' },
    ],
  },
  {
    title: 'Help',
    links: [
      { href: '/faq/', label: 'FAQ' },
      { href: '/setup/#troubleshooting', label: 'Troubleshooting' },
      ...(SITE.supportUrl ? [{ href: SITE.supportUrl, label: 'Contact' }] : []),
    ],
  },
  {
    title: 'Legal',
    links: [
      { href: '/privacy/', label: 'Privacy policy' },
      { href: '/terms/', label: 'Terms of use' },
    ],
  },
];

export function Footer() {
  return (
    <footer className="mt-24 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <Link href="/" className="flex items-center gap-2.5 font-semibold">
            <Logo size={30} />
            <span className="text-[17px]">{SITE.name}</span>
          </Link>
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">
            Reply suggestions for WhatsApp Web that sound like you. Free, private, and you always press Enter yourself.
          </p>
        </div>
        {COLUMNS.map((c) => (
          <div key={c.title}>
            <h2 className="text-sm font-semibold">{c.title}</h2>
            <ul className="mt-3 space-y-1 text-sm md:mt-4 md:space-y-1.5">
              {c.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="inline-block py-1.5 text-muted transition-colors hover:text-ink md:py-0.5">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-6 text-xs leading-relaxed text-faint md:flex-row md:items-center md:justify-between">
          <p className="max-w-3xl">{DISCLAIMER}</p>
          <p className="shrink-0">This site uses no cookies, analytics or trackers.</p>
        </div>
      </div>
    </footer>
  );
}
