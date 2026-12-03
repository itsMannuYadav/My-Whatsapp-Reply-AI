import { createElement } from 'react';
import { ICONS, type IconName } from './icon-data';

export type { IconName };

export function Icon({ name, size = 20, stroke = 2, className }: { name: IconName; size?: number; stroke?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {ICONS[name].map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
    </svg>
  );
}

/** The product mark (same artwork as the extension icon). */
export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  const id = `logo-grad-${size}`;
  return (
    <svg viewBox="0 0 128 128" width={size} height={size} aria-hidden="true" focusable="false" className={className}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8B5CF6" />
          <stop offset="0.55" stopColor="#6366F1" />
          <stop offset="1" stopColor="#14B8A6" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="120" height="120" rx="32" fill={`url(#${id})`} />
      <path
        d="M40 34h48a16 16 0 0 1 16 16v24a16 16 0 0 1-16 16H62l-17 14a2 2 0 0 1-3.3-1.5V90H40a16 16 0 0 1-16-16V50a16 16 0 0 1 16-16z"
        fill="#fff"
      />
      <path
        d="M64 46.5c1.2 6.8 3.7 9.3 10.5 10.5-6.8 1.2-9.3 3.7-10.5 10.5-1.2-6.8-3.7-9.3-10.5-10.5 6.8-1.2 9.3-3.7 10.5-10.5z"
        fill={`url(#${id})`}
        transform="translate(0 5)"
      />
      <circle cx="100" cy="26" r="6" fill="#fff" opacity="0.85" />
    </svg>
  );
}
