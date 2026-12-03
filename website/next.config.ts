import type { NextConfig } from 'next';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Fully static site (HTML/CSS/JS in out/): fast on any CDN, no server, no runtime data access.
const config: NextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
  // The site has its own lockfile inside the extension repo; build it on its own.
  turbopack: { root: dirname(fileURLToPath(import.meta.url)) },
};

export default config;
