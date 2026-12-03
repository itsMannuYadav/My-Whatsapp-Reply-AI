import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { Footer } from '@/components/Footer';
import { MotionRoot } from '@/components/motion';
import { Nav } from '@/components/Nav';
import { SITE } from '@/lib/site';
import './globals.css';

// Fonts are downloaded at build time and served from this site; visitors make no Google requests.
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });

const description =
  'Free Chrome extension that suggests three WhatsApp Web replies that sound exactly like you. It learns your tone, Hinglish and emojis, runs on Groq, and keeps everything on your device.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.name}: replies that sound like you`, template: `%s · ${SITE.short}` },
  description,
  applicationName: SITE.name,
  openGraph: {
    title: `${SITE.name}: replies that sound like you`,
    description,
    type: 'website',
    siteName: SITE.name,
    images: [{ url: '/og.png', width: 1200, height: 630, alt: SITE.name }],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${SITE.name}: replies that sound like you`,
    description,
    images: ['/og.png'],
  },
};

export const viewport: Viewport = { themeColor: '#f7f6fc', colorScheme: 'light' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable}`}>
      <body className="min-h-screen overflow-x-hidden">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:shadow-lg"
        >
          Skip to content
        </a>
        <MotionRoot>
          <Nav />
          <main id="main">{children}</main>
          <Footer />
        </MotionRoot>
      </body>
    </html>
  );
}
