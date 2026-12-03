/**
 * "Import a WhatsApp chat export" widget, used by onboarding and settings. The file is read and
 * parsed entirely in this page; only the resulting examples are stored, locally.
 */
import { unzipSync } from 'fflate';
import { exportToExamples, guessMe, parseChatExport, type ParsedExport } from '../../shared/chat-export.ts';
import { nameKeyOf } from '../../shared/learning.ts';
import { send } from '../../shared/messages.ts';
import { h } from '../../ui/dom.ts';
import { icon } from '../../ui/icons.ts';
import { busy, errorText, formatNumber, toast } from './ui.ts';

const MAX_BYTES = 25 * 1024 * 1024;

async function readExport(file: File): Promise<{ text: string; name: string }> {
  if (file.size > MAX_BYTES) throw new Error('That file is larger than 25 MB. Export the chat "Without media".');
  const buf = new Uint8Array(await file.arrayBuffer());
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
  if (!isZip) return { text: new TextDecoder('utf-8').decode(buf), name: file.name };
  const entries = unzipSync(buf, { filter: (f) => /\.txt$/i.test(f.name) && f.originalSize < MAX_BYTES });
  const names = Object.keys(entries).sort((a, b) => Number(/_chat\.txt$/i.test(b)) - Number(/_chat\.txt$/i.test(a)));
  const first = names[0];
  if (!first) throw new Error('No chat text file found inside that .zip.');
  return { text: new TextDecoder('utf-8').decode(entries[first]), name: file.name.replace(/\.zip$/i, '.txt') };
}

export function importer(onImported: (added: number, corpusSize: number) => void): HTMLElement {
  const root = h('div', { class: 'importer' });
  const fileInput = h('input', { type: 'file', accept: '.txt,.zip,text/plain,application/zip', hidden: true });

  const showDrop = (): void => {
    const zone = h(
      'div',
      {
        class: 'dropzone',
        attrs: { role: 'button', tabindex: 0, 'aria-label': 'Choose a WhatsApp chat export file' },
        on: {
          click: () => fileInput.click(),
          keydown: (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInput.click();
            }
          },
          dragover: (e) => {
            e.preventDefault();
            zone.dataset.over = 'true';
          },
          dragleave: () => (zone.dataset.over = 'false'),
          drop: (e) => {
            e.preventDefault();
            zone.dataset.over = 'false';
            const f = e.dataTransfer?.files[0];
            if (f) void handle(f);
          },
        },
      },
      h('div', { class: 'icon-wrap' }, icon('upload', 22)),
      h('strong', { text: 'Drop a chat export here, or click to choose' }),
      h('span', { class: 'muted', text: '.txt or .zip from WhatsApp’s “Export chat → Without media”' }),
    );
    const how = h(
      'details',
      { class: 'how' },
      h('summary', { text: 'How do I export a chat?' }),
      h(
        'ol',
        null,
        h('li', { text: 'On your phone, open a chat with someone you text a lot.' }),
        h('li', { text: 'Android: ⋮ → More → Export chat. iPhone: tap the name → Export chat.' }),
        h('li', { text: 'Choose “Without media” and send the file to yourself (e.g. e-mail or Drive).' }),
        h('li', { text: 'Download it on this computer and drop it above. It is read here and never uploaded.' }),
      ),
    );
    root.replaceChildren(zone, how, fileInput);
  };

  const showParsed = (parsed: ParsedExport, fileName: string): void => {
    let me = guessMe(parsed) ?? '';
    const people = parsed.participants.slice(0, 8);
    const count = (): number => parsed.messages.filter((m) => m.sender === me).length;
    const importBtn = h('button', { type: 'button', class: 'btn btn-primary' });
    const syncBtn = (): void => {
      importBtn.disabled = !me;
      importBtn.replaceChildren(icon('download', 16), me ? `Import ${formatNumber(count())} of your messages` : 'Pick which one is you');
    };
    const chips = h(
      'div',
      { class: 'chips' },
      people.map((p) => {
        const c = h('button', {
          type: 'button',
          class: 'chip',
          text: `${p.name} · ${formatNumber(p.count)}`,
          attrs: { 'aria-pressed': String(p.name === me) },
          on: {
            click: () => {
              me = p.name;
              for (const el of chips.querySelectorAll('.chip')) el.setAttribute('aria-pressed', String(el === c));
              syncBtn();
            },
          },
        });
        return c;
      }),
    );
    syncBtn();
    importBtn.addEventListener('click', () => {
      void (async () => {
        const done = busy(importBtn, 'Importing…');
        try {
          const contactName = parsed.contactHint ?? people.find((p) => p.name !== me)?.name ?? fileName;
          const chatKey = nameKeyOf(contactName);
          const examples = exportToExamples(parsed, me, chatKey);
          const res = await send('style/import', { examples, contact: { chatKey, name: contactName } });
          onImported(res.added, res.corpusSize);
          showDone(res.added, contactName);
        } catch (err) {
          done();
          toast(errorText(err), 'error');
        }
      })();
    });
    const title = parsed.contactHint ? `Chat with ${parsed.contactHint}` : fileName;
    root.replaceChildren(
      h(
        'div',
        { class: 'import-summary' },
        h(
          'div',
          { class: 'import-head' },
          h('div', { class: 'icon-wrap' }, icon('file', 20)),
          h(
            'div',
            null,
            h('strong', { text: title }),
            h('div', { class: 'muted', text: `${formatNumber(parsed.messages.length)} messages · ${parsed.participants.length} people` }),
          ),
        ),
        h('div', { class: 'label', text: 'Which one is you?' }),
        chips,
        h(
          'div',
          { class: 'import-actions' },
          h('button', { type: 'button', class: 'btn btn-ghost', text: 'Cancel', on: { click: showDrop } }),
          importBtn,
        ),
      ),
    );
  };

  const showDone = (added: number, name: string): void => {
    root.replaceChildren(
      h(
        'div',
        { class: 'import-done' },
        h('div', { class: 'icon-wrap ok' }, icon('check', 22, 2.6)),
        h(
          'div',
          null,
          h('strong', { text: added > 0 ? `Learned from ${formatNumber(added)} of your messages` : 'Nothing new to learn from that chat' }),
          h('div', { class: 'muted', text: `From your chat with ${name}. Import another for even better results.` }),
        ),
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Import another', on: { click: showDrop } }),
      ),
    );
  };

  const handle = async (file: File): Promise<void> => {
    try {
      const { text, name } = await readExport(file);
      const parsed = parseChatExport(text, name);
      if (parsed.messages.length === 0) throw new Error('No messages found. Is this a WhatsApp chat export?');
      showParsed(parsed, name);
    } catch (err) {
      toast(errorText(err), 'error', 4000);
      showDrop();
    }
  };

  fileInput.addEventListener('change', () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (f) void handle(f);
  });

  showDrop();
  return root;
}
