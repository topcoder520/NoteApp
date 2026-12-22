import { sanitizeContentHtml } from './sanitize.js';

const BLOCK_TAGS = new Set([
  'DIV',
  'P',
  'UL',
  'OL',
  'LI',
  'TABLE',
  'BLOCKQUOTE',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'PRE',
  'HR',
]);

function removeUnsafeElements(root) {
  root
    .querySelectorAll('script, style, iframe, object, embed, form, meta, link, base')
    .forEach((element) => element.remove());
}

function isRemoteUrl(value) {
  return /^https?:\/\//i.test(String(value || ''));
}

function normalizeResolution(result) {
  if (!result) return {};
  if (typeof result === 'string') return { resourceId: result };
  return result;
}

function convertStyledElements(root) {
  const elements = Array.from(root.querySelectorAll('span, font'));
  for (const element of elements) {
    if (!element.parentNode) continue;
    const styles = element.style;
    const backgroundColor =
      styles.backgroundColor ||
      element.getAttribute('bgcolor') ||
      null;
    const color = styles.color || element.getAttribute('color') || null;
    const isFont = element.tagName === 'FONT';
    if (!backgroundColor && !color && !isFont) continue;
    if (!backgroundColor && !color) continue;

    const children = Array.from(element.childNodes);
    if (backgroundColor) {
      const mark = document.createElement('mark');
      mark.setAttribute('data-color', backgroundColor);
      mark.setAttribute('style', `background-color: ${backgroundColor}; color: inherit`);
      for (const child of children) mark.append(child);
      if (color) {
        const span = document.createElement('span');
        span.setAttribute('style', `color: ${color}`);
        span.append(mark);
        element.replaceWith(span);
      } else {
        element.replaceWith(mark);
      }
    } else {
      const span = document.createElement('span');
      span.setAttribute('style', `color: ${color}`);
      for (const child of children) span.append(child);
      element.replaceWith(span);
    }
  }
}

function convertNoteLinks(root) {
  for (const element of Array.from(root.querySelectorAll('.appUrl'))) {
    if (!element.parentNode) continue;
    const noteId = element.getAttribute('data-Id') || element.getAttribute('data-id');
    if (!noteId) {
      element.replaceWith(...Array.from(element.childNodes));
      continue;
    }
    const link = document.createElement('a');
    link.setAttribute('href', `appnote:Id=${noteId}`);
    for (const child of Array.from(element.childNodes)) link.append(child);
    element.replaceWith(link);
  }
}

function appendTaskContent(contentDiv, nodes) {
  let inlineParagraph = null;
  const flush = () => {
    if (inlineParagraph) {
      contentDiv.append(inlineParagraph);
      inlineParagraph = null;
    }
  };
  for (const node of nodes) {
    if (node.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.has(node.tagName)) {
      flush();
      contentDiv.append(node);
    } else {
      if (!inlineParagraph) {
        inlineParagraph = document.createElement('p');
      }
      inlineParagraph.append(node);
    }
  }
  flush();
  if (contentDiv.childNodes.length === 0) {
    contentDiv.append(document.createElement('p'));
  }
}

function convertLegacyCheckboxes(root) {
  for (const element of Array.from(root.querySelectorAll('.checkdiv'))) {
    if (!element.parentNode) continue;
    const input = element.querySelector('input[type="checkbox"], input.checkbox');
    const checked =
      Boolean(input?.checked) ||
      Boolean(input?.hasAttribute('checked')) ||
      element.classList.contains('checkdivChecked');
    const contentNodes = Array.from(element.childNodes)
      .filter((node) => !(node.nodeType === Node.ELEMENT_NODE && node.tagName === 'INPUT'))
      .map((node) => node.cloneNode(true));

    const taskList = document.createElement('ul');
    taskList.setAttribute('data-type', 'taskList');
    const item = document.createElement('li');
    item.setAttribute('data-type', 'taskItem');
    item.setAttribute('data-checked', checked ? 'true' : 'false');
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.setAttribute('type', 'checkbox');
    if (checked) checkbox.setAttribute('checked', 'checked');
    label.append(checkbox, document.createElement('span'));
    const content = document.createElement('div');
    appendTaskContent(content, contentNodes);
    item.append(label, content);
    taskList.append(item);
    element.replaceWith(taskList);
  }
}

async function convertUploadFiles(root, resolveFile, resourceIds) {
  for (const element of Array.from(root.querySelectorAll('.uploadfile'))) {
    if (!element.parentNode) continue;
    const path = element.getAttribute('data-path') || '';
    const name = (element.textContent || '').trim() || '附件';
    const resolved = normalizeResolution(
      resolveFile ? await resolveFile(path, { name }) : null,
    );
    if (resolved.resourceId) {
      resourceIds.add(String(resolved.resourceId));
    }
    const span = document.createElement('span');
    span.className = 'note-attachment';
    span.setAttribute('data-attachment-name', name);
    if (resolved.resourceId) {
      span.setAttribute('data-resource-id', String(resolved.resourceId));
    } else if (path) {
      span.setAttribute('data-source-url', path);
    }
    if (resolved.mime) span.setAttribute('data-mime', resolved.mime);
    span.textContent = name;
    element.replaceWith(span);
  }
}

function unwrapImageContainers(root) {
  for (const element of Array.from(root.querySelectorAll('.photobox'))) {
    if (!element.parentNode) continue;
    element.replaceWith(...Array.from(element.childNodes));
  }
}

async function convertImages(root, resolveImage, resourceIds) {
  for (const image of Array.from(root.querySelectorAll('img'))) {
    if (!image.parentNode) continue;
    const src = image.getAttribute('src') || '';
    if (!src || /^javascript:/i.test(src)) {
      image.remove();
      continue;
    }
    const resolved = normalizeResolution(
      resolveImage
        ? await resolveImage(src, {
            alt: image.getAttribute('alt') || '',
            title: image.getAttribute('title') || '',
          })
        : null,
    );
    if (resolved.resourceId) {
      resourceIds.add(String(resolved.resourceId));
      image.setAttribute('data-resource-id', String(resolved.resourceId));
    }

    const originalSource =
      image.getAttribute('data-source-url') ||
      (isRemoteUrl(src) || !src.startsWith('data:') ? src : null);
    const sourceUrl = resolved.sourceUrl || (!resolved.resourceId ? originalSource : isRemoteUrl(src) ? src : null);
    if (sourceUrl) image.setAttribute('data-source-url', sourceUrl);
    else image.removeAttribute('data-source-url');
    image.removeAttribute('src');
  }
}

/**
 * Converts the legacy RichTextView HTML structure into the Tiptap content
 * contract. Resource callbacks are async; callers should run this in the
 * content-migration batch and persist the returned HTML only after success.
 *
 * @returns {Promise<{html: string, resourceIds: string[]}>}
 */
export async function convertLegacyHtml(html, { resolveImage, resolveFile } = {}) {
  if (!html) return { html: '', resourceIds: [] };
  const template = document.createElement('template');
  template.innerHTML = String(html);
  const root = template.content;
  const resourceIds = new Set();

  removeUnsafeElements(root);
  convertStyledElements(root);
  convertNoteLinks(root);
  await convertUploadFiles(root, resolveFile, resourceIds);
  convertLegacyCheckboxes(root);
  unwrapImageContainers(root);
  await convertImages(root, resolveImage, resourceIds);

  const container = document.createElement('div');
  container.append(root);
  return {
    html: sanitizeContentHtml(container.innerHTML),
    resourceIds: Array.from(resourceIds),
  };
}
