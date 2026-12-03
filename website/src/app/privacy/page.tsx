import type { Metadata } from 'next';
import { Markdown, readDoc } from '@/components/Markdown';
import { Eyebrow } from '@/components/ui';

export const metadata: Metadata = {
  title: 'Privacy policy',
  description: 'How My WhatsApp Reply AI handles your data: stored only in your browser, sent only to Groq when you ask, never to us.',
};

/**
 * Rendered at build time from the repository's PRIVACY_POLICY.md, so the website, the extension
 * and the Chrome Web Store listing always show the same text.
 */
export default function Privacy() {
  return (
    <div className="mx-auto max-w-3xl px-5 pt-32 pb-12 md:pt-40">
      <Eyebrow icon="shield">Legal</Eyebrow>
      <article className="prose-doc mt-6">
        <Markdown source={readDoc('PRIVACY_POLICY.md')} />
      </article>
      <p className="mt-12 border-t border-line pt-6 text-sm text-muted">This website itself uses no cookies, analytics or trackers, and loads no third-party resources.</p>
    </div>
  );
}
