import Link from 'next/link';
import { SITE } from '@/lib/site';
import { Icon } from './Icon';

const SIZES = {
  sm: 'px-4 py-2 text-sm gap-1.5',
  md: 'px-5 py-3 text-[15px] gap-2',
  lg: 'px-6 py-3.5 text-base gap-2',
} as const;

/**
 * Primary call to action. Links to the Chrome Web Store once SITE.chromeStoreUrl is set;
 * until then it points at the setup guide (which explains loading the extension).
 */
export function GetButton({ size = 'md', className = '' }: { size?: keyof typeof SIZES; className?: string }) {
  const live = SITE.chromeStoreUrl !== '';
  const cls = `grad inline-flex items-center justify-center rounded-full font-semibold text-white shadow-[0_12px_30px_-12px_rgb(99_102_241/70%)] transition hover:brightness-110 active:scale-[0.98] ${SIZES[size]} ${className}`;
  const label = live ? 'Add to Chrome — free' : 'Get it free';
  if (live) {
    return (
      <a href={SITE.chromeStoreUrl} className={cls} rel="noopener">
        {label}
        <Icon name="arrowRight" size={size === 'sm' ? 15 : 18} stroke={2.4} />
      </a>
    );
  }
  return (
    <Link href="/setup/" className={cls}>
      {label}
      <Icon name="arrowRight" size={size === 'sm' ? 15 : 18} stroke={2.4} />
    </Link>
  );
}

export function GhostButton({ href, children, className = '' }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={`inline-flex items-center justify-center gap-2 rounded-full border border-line-strong bg-surface px-5 py-3 text-[15px] font-semibold text-ink transition hover:border-brand/40 hover:text-brand-ink ${className}`}
    >
      {children}
    </Link>
  );
}
