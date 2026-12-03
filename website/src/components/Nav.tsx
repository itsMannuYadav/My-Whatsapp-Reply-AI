'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { NAV, SITE } from '@/lib/site';
import { Icon, Logo } from './Icon';
import { GetButton } from './Get';

export function Nav() {
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => setOpen(false), [path]);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-[background,border-color,box-shadow] duration-300 ${
        scrolled || open ? 'border-b border-line bg-bg/80 shadow-[0_8px_30px_-20px_rgb(40_30_110/30%)] backdrop-blur-xl' : 'border-b border-transparent'
      }`}
    >
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5" aria-label="Main">
        <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
          <Logo size={30} />
          <span className="text-[17px]">{SITE.short}</span>
        </Link>
        <ul className="hidden items-center gap-1 text-sm lg:flex">
          {NAV.map((l) => {
            const active = path === l.href || path === l.href.replace(/\/$/, '');
            return (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={active ? 'page' : undefined}
                  className={`rounded-full px-3.5 py-2 transition-colors ${active ? 'bg-brand-soft font-medium text-brand-ink' : 'text-muted hover:text-ink'}`}
                >
                  {l.label}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center gap-2">
          <GetButton size="sm" className="hidden sm:inline-flex" />
          <button
            type="button"
            className="rounded-lg p-2 text-muted hover:text-ink lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? (
              <Icon name="x" size={22} />
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            )}
          </button>
        </div>
      </nav>
      {open && (
        <ul id="mobile-menu" className="border-t border-line px-5 py-3 lg:hidden">
          {NAV.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="block rounded-lg px-2 py-2.5 text-muted hover:bg-surface-2 hover:text-ink">
                {l.label}
              </Link>
            </li>
          ))}
          <li className="pt-2 pb-1 sm:hidden">
            <GetButton size="sm" />
          </li>
        </ul>
      )}
    </header>
  );
}
