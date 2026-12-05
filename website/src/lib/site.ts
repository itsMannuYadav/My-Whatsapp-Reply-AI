/**
 * Site configuration. Empty values hide the related links; nothing is invented.
 * Fill in the store URL after the Chrome Web Store listing is published.
 */
export const SITE = {
  name: 'My WhatsApp Reply AI',
  short: 'Reply AI',
  /** Production URL (canonical / Open Graph). The extension links here for help and privacy. */
  url: 'https://replyai.mannuyadav.me',
  /** Chrome Web Store listing: empty until published, then the "Add to Chrome" buttons link to it. */
  chromeStoreUrl: '',
  /** Public source repository, if you publish one. */
  sourceUrl: '',
  /** Support page or mailto: link. */
  supportUrl: '',
  groqKeysUrl: 'https://console.groq.com/keys',
  version: '1.1.0',
  /** The extension as a zip, for loading it yourself until the store listing is live (npm run package copies it here). */
  download: { href: '/download/my-whatsapp-reply-ai.zip', size: '150 KB' },
} as const;

export const NAV = [
  { href: '/features/', label: 'Features' },
  { href: '/how-it-works/', label: 'How it works' },
  { href: '/setup/', label: 'Setup guide' },
  { href: '/faq/', label: 'FAQ' },
  { href: '/privacy/', label: 'Privacy' },
] as const;

export const DISCLAIMER =
  'My WhatsApp Reply AI is an independent project. It is not affiliated with, endorsed by or sponsored by WhatsApp or Meta. WhatsApp is a trademark of its owner.';
