import { sanitizeContentFragment } from '@/core/content/sanitize.js';
import { hasMeaningfulContent } from '@/core/content/plainText.js';
import { removeTempFile, writeTempFile } from '@/platform/cordova/cordovaTempFiles.js';
import { saveFileToDownloads } from '@/plugin/file.js';
import { safeExportBaseName } from './noteTextExport.js';

const HTML_EXPORT_STYLES = `
* { box-sizing: border-box; }
html { background: #F9F6F0; -webkit-text-size-adjust: 100%; }
body {
  margin: 0;
  padding: 24px 16px 40px;
  background: #F9F6F0;
  color: #4A4036;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
    "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif;
  font-size: 15px;
  line-height: 1.8;
  -webkit-font-smoothing: antialiased;
}
.noteapp-page {
  max-width: 820px;
  margin: 0 auto;
  padding: 32px 36px 40px;
  border: 1px solid #EBE5DA;
  border-radius: 16px;
  background: #FFFDF9;
  box-shadow: 0 8px 30px rgba(74, 64, 54, 0.06);
}
.noteapp-header {
  margin-bottom: 22px;
  padding-bottom: 16px;
  border-bottom: 1px solid #EBE5DA;
}
.noteapp-header h1 {
  margin: 0 0 10px;
  font-size: 28px;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.noteapp-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin: 0;
  color: #9B8E7E;
  font-size: 12px;
  line-height: 1.5;
}
.note-reader {
  color: #4A4036;
  font-size: 15px;
  line-height: 1.8;
  text-align: left;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.note-reader > :first-child { margin-top: 0; }
.note-reader > :last-child { margin-bottom: 0; }
.note-reader p { margin: 0 0 8px; }
.note-reader h1 { margin: 18px 0 10px; font-size: 24px; line-height: 1.35; }
.note-reader h2 { margin: 16px 0 8px; font-size: 20px; line-height: 1.4; }
.note-reader h3 { margin: 14px 0 6px; font-size: 17px; line-height: 1.45; }
.note-reader h4, .note-reader h5, .note-reader h6 { margin: 12px 0 6px; line-height: 1.45; }
.note-reader h4 { font-size: 16px; }
.note-reader h5, .note-reader h6 { font-size: 15px; }
.note-reader ul, .note-reader ol { margin: 8px 0; padding-left: 24px; }
.note-reader ul { list-style: disc; }
.note-reader ol { list-style: decimal; }
.note-reader ul ul { list-style-type: circle; }
.note-reader ul ul ul { list-style-type: square; }
.note-reader li { margin: 3px 0; }
.note-reader blockquote {
  margin: 10px 0;
  padding: 4px 12px;
  border-left: 3px solid #8B9E8B;
  background: #F0EDE5;
  color: #9B8E7E;
}
.note-reader code {
  padding: 1px 4px;
  border-radius: 4px;
  background: #F0EDE5;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.92em;
}
.note-reader pre {
  margin: 10px 0;
  padding: 12px;
  overflow-x: auto;
  border-radius: 10px;
  background: #F1ECE2;
}
.note-reader pre code { padding: 0; background: transparent; }
.note-reader a {
  color: #6B7E6B;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.note-reader mark { padding: 0 1px; border-radius: 2px; background: #FFE58A; }
.note-reader hr { margin: 16px 0; border: 0; border-top: 1px solid #EBE5DA; }
.note-reader img { max-width: 100%; height: auto; vertical-align: middle; }
.note-reader ul[data-type="taskList"] { padding-left: 2px; list-style: none; }
.note-reader li[data-type="taskItem"] {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.note-reader li[data-type="taskItem"] > label {
  flex: 0 0 auto;
  margin-top: 4px;
  user-select: none;
}
.note-reader li[data-type="taskItem"] > label input {
  width: 16px;
  height: 16px;
  accent-color: #8B9E8B;
  opacity: 1;
}
.note-reader li[data-type="taskItem"] > div { flex: 1; min-width: 0; }
.note-reader li[data-type="taskItem"][data-checked="true"] > div {
  color: #BFB5A5;
  text-decoration: line-through;
}
.note-reader table {
  width: 100%;
  margin: 12px 0;
  border-collapse: collapse;
  table-layout: fixed;
}
.note-reader th, .note-reader td {
  min-width: 40px;
  padding: 6px 8px;
  border: 1px solid #D4CFC6;
  vertical-align: top;
  word-break: break-word;
}
.note-reader th { background: #F0EDE5; font-weight: 600; }
.note-reader .note-attachment {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 1px 6px;
  border: 1px solid #EBE5DA;
  border-radius: 6px;
  background: #FFFDF9;
  color: #6B7E6B;
  font-size: 0.92em;
  text-decoration: none;
  cursor: default;
}
.note-reader .note-attachment[data-resource-id] { border-color: #8B9E8B; }
.note-reader .note-image-node { margin: 10px 0; }
.note-reader [data-resource-missing="true"] {
  display: inline-block;
  min-width: 120px;
  min-height: 64px;
  padding: 10px;
  border: 1px dashed #D4CFC6;
  border-radius: 10px;
  background: #F9F6F0;
  color: #9B8E7E;
  font-size: 12px;
  vertical-align: middle;
}
@media (max-width: 640px) {
  body { padding: 16px 12px 32px; }
  .noteapp-page { padding: 22px 18px 28px; border-radius: 12px; }
  .noteapp-header h1 { font-size: 23px; }
}
@media print {
  html, body { background: #fff; }
  body { padding: 0; }
  .noteapp-page {
    max-width: none;
    padding: 0;
    border: 0;
    border-radius: 0;
    box-shadow: none;
  }
}
`;

function pad(value) {
  return String(value).padStart(2, '0');
}

function exportTimestamp(date = new Date()) {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
    + `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
    + pad(date.getMilliseconds(), 3);
}

function formatExportTime(timestamp) {
  const date = new Date(Number(timestamp));
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    + ` ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));
}

export function bytesToBase64(input) {
  const bytes = input instanceof Uint8Array
    ? input
    : input instanceof ArrayBuffer
      ? new Uint8Array(input)
      : ArrayBuffer.isView(input)
        ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
        : null;
  if (!bytes) throw new Error('无效的资源内容');
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode.apply(
      null,
      bytes.subarray(offset, offset + chunkSize),
    );
  }
  return btoa(binary);
}

function markImageMissing(image) {
  image.removeAttribute('src');
  image.removeAttribute('loading');
  image.setAttribute('data-resource-missing', 'true');
  if (!image.getAttribute('alt')) image.setAttribute('alt', '图片未导入或已丢失');
}

function normalizeTaskItems(container) {
  for (const input of container.querySelectorAll(
    'li[data-type="taskItem"] input[type="checkbox"]',
  )) {
    const item = input.closest('li[data-type="taskItem"]');
    const checked = item?.getAttribute('data-checked') === 'true';
    if (checked) input.setAttribute('checked', 'checked');
    else input.removeAttribute('checked');
    input.setAttribute('disabled', 'disabled');
    input.setAttribute('aria-label', checked ? '已完成' : '未完成');
  }
}

function normalizeLinks(container) {
  for (const anchor of container.querySelectorAll('a')) {
    const href = anchor.getAttribute('href') || '';
    if (/^https?:/i.test(href)) {
      anchor.setAttribute('target', '_blank');
      anchor.setAttribute('rel', 'noopener noreferrer');
    }
  }
}

async function inlineImages(container, resources) {
  const cache = new Map();
  for (const image of container.querySelectorAll('img')) {
    const resourceId = image.getAttribute('data-resource-id');
    if (
      !resourceId
      || typeof resources?.getResource !== 'function'
      || typeof resources?.readBytes !== 'function'
    ) {
      markImageMissing(image);
      continue;
    }
    try {
      let cached = cache.get(resourceId);
      if (!cached) {
        const resource = await resources.getResource(resourceId);
        if (!resource) throw new Error('资源不存在');
        const bytes = await resources.readBytes(resourceId);
        const mime = /^image\/[a-z0-9.+-]+$/i.test(resource.mime || '')
          ? resource.mime
          : 'image/png';
        cached = { mime, base64: bytesToBase64(bytes) };
        cache.set(resourceId, cached);
      }
      image.setAttribute('src', `data:${cached.mime};base64,${cached.base64}`);
      image.removeAttribute('data-resource-missing');
      image.removeAttribute('loading');
    } catch {
      markImageMissing(image);
    }
  }
}

export async function buildNoteHtml({
  html = '',
  title = '',
  createTime = '',
  now = Date.now(),
  resources,
} = {}) {
  const container = document.createElement('div');
  container.appendChild(sanitizeContentFragment(html));
  if (!hasMeaningfulContent(container.innerHTML)) {
    throw new Error('没有可导出的内容');
  }

  normalizeTaskItems(container);
  normalizeLinks(container);
  await inlineImages(container, resources);

  const safeTitle = String(title || '').trim() || '未命名笔记';
  const timeParts = [createTime, `导出于 ${formatExportTime(now)}`]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .map((part) => `<span>${escapeHtml(part)}</span>`)
    .join('');
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    '  <meta name="generator" content="NoteApp">',
    `  <title>${escapeHtml(safeTitle)}</title>`,
    `  <style>${HTML_EXPORT_STYLES}</style>`,
    '</head>',
    '<body>',
    '<main class="noteapp-page">',
    '  <header class="noteapp-header">',
    `    <h1>${escapeHtml(safeTitle)}</h1>`,
    `    <p class="noteapp-meta">${timeParts}</p>`,
    '  </header>',
    `  <article class="note-reader">${container.innerHTML}</article>`,
    '</main>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

export async function exportNoteHtml({
  html = '',
  title = 'NoteApp',
  createTime = '',
  now = Date.now(),
  resources,
} = {}) {
  const documentHtml = await buildNoteHtml({
    html,
    title,
    createTime,
    now,
    resources,
  });
  const name = `${safeExportBaseName(title)}-${exportTimestamp(new Date(now))}.html`;
  const bytes = new TextEncoder().encode(documentHtml);
  const path = await writeTempFile(name, bytes, 'text/html');
  try {
    const result = await saveFileToDownloads(path, name, 'text/html');
    return { ...result, name: result?.name || name };
  } finally {
    await removeTempFile(name).catch(() => {});
  }
}
