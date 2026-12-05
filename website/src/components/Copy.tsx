'use client';

import { useState } from 'react';
import { Icon } from './Icon';

/** Inline code with a copy button, for addresses a link can't open (like chrome://extensions). */
export function CopyCode({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // No clipboard access: the address is still there to select by hand.
    }
  };
  return (
    <span className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-2 py-0.5 pr-1 pl-2 align-middle">
      <code className="font-mono text-sm text-ink">{text}</code>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={copied ? 'Copied' : `Copy ${text}`}
        className="grid size-7 place-items-center rounded-md text-muted transition hover:bg-surface hover:text-ink"
      >
        <Icon name={copied ? 'check' : 'copy'} size={14} stroke={2.4} className={copied ? 'text-mint' : ''} />
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Copied' : ''}
      </span>
    </span>
  );
}
