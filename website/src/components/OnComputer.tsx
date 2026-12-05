'use client';

import { SITE } from '@/lib/site';
import { Icon } from './Icon';

/**
 * Shown only on phones: Reply AI runs in WhatsApp Web on a computer, so instead of a download a
 * phone visitor can't use, it offers to send the setup link to themselves (share sheet, or WhatsApp).
 */
export function OnComputer({ className = '' }: { className?: string }) {
  const send = async (): Promise<void> => {
    const url = `${SITE.url}/setup/`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: SITE.name, text: 'Set up Reply AI on my computer', url });
      } catch {
        // Closed the share sheet: nothing to do.
      }
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`Reply AI setup, to open on my computer: ${url}`)}`, '_blank', 'noopener');
  };
  return (
    <div className={`flex flex-col gap-3 rounded-2xl border border-brand/20 bg-brand-soft/70 p-4 md:hidden ${className}`}>
      <p className="text-[15px] leading-relaxed text-ink">
        <strong>Reply AI works on a computer,</strong> inside WhatsApp Web in Chrome, Edge or Brave. On your phone now? Send yourself the link and set it up there.
      </p>
      <button
        type="button"
        onClick={() => void send()}
        className="inline-flex items-center justify-center gap-2 self-start rounded-full border border-line-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition active:scale-[0.98]"
      >
        <Icon name="send" size={16} /> Send me the link
      </button>
    </div>
  );
}
