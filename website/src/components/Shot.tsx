'use client';

import { useRef } from 'react';
import { Icon } from './Icon';

/**
 * The part of each screenshot worth showing, as [x, y, width, height] of the full [width, height]:
 * the panel and the messages it answers, or the card on a settings page, without the empty chat and
 * margins around them. That makes the product about a third larger in the same space.
 */
const CROPS: Record<string, { box: [number, number, number, number]; size: [number, number] }> = {
  '/shots/11-chat-suggestions.png': { box: [320, 230, 1040, 630], size: [1360, 860] },
  '/shots/12-chat-inserted.png': { box: [320, 230, 1040, 630], size: [1360, 860] },
  '/shots/13-chat-sheet.png': { box: [320, 230, 1040, 630], size: [1360, 860] },
  '/shots/14-tone-menu.png': { box: [320, 190, 1040, 670], size: [1360, 860] },
  '/shots/15-dark-mode.png': { box: [320, 230, 1040, 630], size: [1360, 860] },
  '/shots/02-key-error.png': { box: [230, 70, 820, 710], size: [1280, 900] },
  '/shots/04-consent.png': { box: [230, 70, 820, 710], size: [1280, 900] },
  '/shots/05-style.png': { box: [230, 70, 820, 710], size: [1280, 900] },
  '/shots/30-options-style.png': { box: [270, 20, 930, 620], size: [1280, 900] },
};

/** A real screenshot of the extension in a simple browser frame. Click it to see the whole screen. */
export function Shot({ src, alt, caption, className = '' }: { src: string; alt: string; caption?: string; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const crop = CROPS[src];
  const image = crop ? (
    <div className="relative overflow-hidden" style={{ aspectRatio: `${crop.box[2]} / ${crop.box[3]}` }}>
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="absolute block h-auto"
        style={{
          maxWidth: 'none',
          width: `${(crop.size[0] / crop.box[2]) * 100}%`,
          left: `${(-crop.box[0] / crop.box[2]) * 100}%`,
          top: `${(-crop.box[1] / crop.box[3]) * 100}%`,
        }}
      />
    </div>
  ) : (
    <img src={src} alt={alt} loading="lazy" decoding="async" className="block h-auto w-full" />
  );
  return (
    <figure className={className}>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-label={`${alt}. Show the whole screen`}
        className="group relative block w-full cursor-zoom-in overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-[var(--shadow-lift)] transition hover:-translate-y-0.5 focus-visible:ring-4 focus-visible:ring-brand/30 focus-visible:outline-none"
      >
        <span className="flex items-center gap-1.5 border-b border-line bg-surface-2 px-3.5 py-2.5" aria-hidden="true">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
          <span className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-faint opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            <Icon name="plus" size={13} stroke={2.4} /> Whole screen
          </span>
        </span>
        {image}
      </button>
      {caption && <figcaption className="mt-3 text-center text-sm text-muted">{caption}</figcaption>}
      <dialog
        ref={dialog}
        onClick={() => dialog.current?.close()}
        aria-label={alt}
        className="m-auto max-h-none max-w-none overflow-visible bg-transparent p-0 backdrop:bg-[rgb(15_12_35/80%)] backdrop:backdrop-blur-sm"
      >
        <img src={src} alt={alt} className="block h-auto max-h-[88vh] w-auto max-w-[94vw] rounded-2xl shadow-2xl" />
        <button
          type="button"
          aria-label="Close"
          autoFocus
          className="absolute -top-4 -right-4 grid size-10 place-items-center rounded-full bg-surface text-ink shadow-lg transition hover:scale-105 max-sm:top-2 max-sm:right-2"
        >
          <Icon name="x" size={18} stroke={2.4} />
        </button>
      </dialog>
    </figure>
  );
}
