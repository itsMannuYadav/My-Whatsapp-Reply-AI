import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <div className="aurora mx-auto flex min-h-[75vh] max-w-xl flex-col items-center justify-center px-5 pt-24 text-center">
      <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-bl-md bg-surface px-4 py-2.5 shadow-[var(--shadow-soft)]">
        <span className="size-2 animate-bounce rounded-full bg-faint [animation-delay:-0.3s]" />
        <span className="size-2 animate-bounce rounded-full bg-faint [animation-delay:-0.15s]" />
        <span className="size-2 animate-bounce rounded-full bg-faint" />
      </div>
      <p className="mt-8 font-mono text-sm text-brand-ink">404</p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight">This page left you on read.</h1>
      <p className="mt-3 text-muted">It doesn’t exist, or it moved.</p>
      <Link href="/" className="grad mt-8 rounded-full px-5 py-2.5 font-semibold text-white">
        Back home
      </Link>
    </div>
  );
}
