import { removeTempFile, writeTempFile } from '@/platform/cordova/cordovaTempFiles.js';
import { saveFileToDownloads } from '@/plugin/file.js';

const BLOCK_TAGS = new Set([
  'P',
  'DIV',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'BLOCKQUOTE',
  'PRE',
  'SECTION',
  'ARTICLE',
]);

function pad(value) {
  return String(value).padStart(2, '0');
}

function timestamp(date = new Date()) {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
    + `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
    + pad(date.getMilliseconds(), 3);
}

export function safeExportBaseName(title, fallback = 'NoteApp') {
  return String(title || '')
    .replace(/\p{Cc}/gu, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/^\.+/, '')
    .replace(/^_+|_+$/g, '')
    .trim()
    .slice(0, 40) || fallback;
}

export function htmlToExportText(html) {
  if (!html) return '';
  const template = document.createElement('template');
  template.innerHTML = String(html);
  const chunks = [];

  const append = (node) => {
    if (node.nodeType === 3) {
      chunks.push((node.nodeValue || '').replace(/\s+/g, ' '));
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE') return;
    if (tag === 'BR') {
      chunks.push('\n');
      return;
    }
    if (tag === 'HR') {
      chunks.push('\n---\n');
      return;
    }
    if (tag === 'IMG') {
      const alt = node.getAttribute('alt') || '';
      chunks.push(alt ? `[图片: ${alt}]` : '[图片]');
      return;
    }
    if (tag === 'INPUT') {
      if ((node.getAttribute('type') || '').toLowerCase() === 'checkbox') {
        chunks.push(node.hasAttribute('checked') ? '[x] ' : '[ ] ');
      }
      return;
    }
    if (tag === 'PRE') {
      chunks.push((node.textContent || '').replace(/\u00a0/g, ' '));
      chunks.push('\n');
      return;
    }
    if (tag === 'LI') chunks.push('- ');

    for (const child of node.childNodes) append(child);

    if (tag === 'TD' || tag === 'TH') chunks.push('\t');
    else if (tag === 'TR' || tag === 'LI' || BLOCK_TAGS.has(tag)) chunks.push('\n');
  };

  for (const child of template.content.childNodes) append(child);

  return chunks.join('')
    .replace(/\u00a0/g, ' ')
    .replace(/ {2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n+/g, '\n')
    .trim();
}

export async function exportNoteText({ html, title = 'NoteApp', now = Date.now() } = {}) {
  const text = htmlToExportText(html);
  if (!text) throw new Error('没有可导出的文本内容');

  const name = `${safeExportBaseName(title)}-${timestamp(new Date(now))}.txt`;
  const bytes = new TextEncoder().encode(`\uFEFF${text}`);
  const path = await writeTempFile(name, bytes, 'text/plain');
  try {
    const result = await saveFileToDownloads(path, name, 'text/plain');
    return { ...result, name: result?.name || name };
  } finally {
    await removeTempFile(name).catch(() => {});
  }
}
