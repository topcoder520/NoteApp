import { showLoadingToast } from 'vant';
import { convertLegacyHtml } from '@/core/content/legacyHtml.js';
import { sanitizeContentHtml } from '@/core/content/sanitize.js';
import { normalizeExtension } from '@/core/mime.js';
import { dataUrlToBlob } from '@/core/content/dataUrl.js';
import { getAppContext } from '@/app/context.js';
import { Toast } from '@/util/toast';

function collectClipboardFiles(clipboard) {
  const files = [];
  const seen = new Set();
  const add = (file) => {
    if (!file) return;
    const key = `${file.name || ''}:${file.size || 0}:${file.type || ''}:${file.lastModified || 0}`;
    if (seen.has(key)) return;
    seen.add(key);
    files.push(file);
  };
  for (const file of Array.from(clipboard.files || [])) add(file);
  for (const item of Array.from(clipboard.items || [])) {
    if (item.kind !== 'file') continue;
    try {
      add(item.getAsFile());
    } catch {
      // Ignore unavailable clipboard entries.
    }
  }
  return files;
}

async function importImageBlob(blob, name) {
  const resource = await getAppContext().services.resources.importBlob(blob, {
    kind: 'image',
    originalName: name,
    mime: blob.type || '',
  });
  return { resourceId: resource.id, sourceUrl: null };
}

async function resolveRemoteImage(src) {
  const media = await getAppContext().platform.downloadImage(src);
  const resource = await getAppContext().services.resources.importBlob(media.blob, {
    kind: 'image',
    originalName: media.name || '网络图片',
    mime: media.mime || media.blob?.type || '',
  });
  return { resourceId: resource.id, sourceUrl: src };
}

async function resolveImageSource(src) {
  if (/^https?:\/\//i.test(src)) {
    return resolveRemoteImage(src);
  }
  if (src.startsWith('data:')) {
    const blob = dataUrlToBlob(src);
    const extension = normalizeExtension('', blob.type, '.png');
    return importImageBlob(blob, `粘贴图片${extension}`);
  }
  if (src.startsWith('blob:')) {
    const response = await fetch(src);
    const blob = await response.blob();
    const extension = normalizeExtension('', blob.type, '.png');
    return importImageBlob(blob, `粘贴图片${extension}`);
  }
  return null;
}

function fallbackFileName(file, defaultName) {
  if (file.name) return file.name;
  const extension = normalizeExtension('', file.type, '.bin');
  return `${defaultName}${extension}`;
}

async function insertFileAsResource(file) {
  const isImage = /^image\//i.test(file.type || '');
  const name = fallbackFileName(file, isImage ? '粘贴图片' : '附件');
  const resource = await getAppContext().services.resources.importBlob(file, {
    kind: isImage ? 'image' : 'file',
    originalName: name,
    mime: file.type || '',
  });
  return {
    id: String(resource.id),
    node: isImage
      ? {
          type: 'resourceImage',
          attrs: { resourceId: String(resource.id), sourceUrl: null, alt: name },
        }
      : {
          type: 'attachment',
          attrs: {
            resourceId: String(resource.id),
            fileName: name,
            mime: resource.mime || file.type || '',
            sourceUrl: null,
          },
        },
  };
}

async function processPastedMedia(editor, { html, files, text }) {
  const toast = showLoadingToast({
    message: '正在处理粘贴内容…',
    forbidClick: true,
    duration: 0,
  });
  let failureMessage = '';
  let inserted = false;
  try {
    let preparedHtml = '';
    const insertedIds = new Set();
    let failedImages = 0;

    if (html && /<img\b/i.test(html)) {
      const converted = await convertLegacyHtml(html, {
        resolveImage: async (src) => {
          try {
            const resolved = await resolveImageSource(src);
            if (resolved?.resourceId) insertedIds.add(String(resolved.resourceId));
            else failedImages += 1;
            return resolved;
          } catch (error) {
            failedImages += 1;
            console.warn('Pasted image was not imported', src, error);
            return null;
          }
        },
      });
      preparedHtml = converted.html;
      for (const id of converted.resourceIds) insertedIds.add(String(id));
    } else if (html) {
      preparedHtml = sanitizeContentHtml(html);
    }

    if (preparedHtml.trim()) {
      editor.chain().focus().insertContent(preparedHtml).run();
      inserted = true;
    }

    const fileNodes = [];
    let failedFiles = 0;
    for (const file of files) {
      try {
        const result = await insertFileAsResource(file);
        if (insertedIds.has(result.id)) continue;
        insertedIds.add(result.id);
        fileNodes.push(result.node);
      } catch (error) {
        failedFiles += 1;
        console.warn('Pasted file was not imported', file?.name, error);
      }
    }
    if (fileNodes.length > 0) {
      editor.chain().focus().insertContent(fileNodes).run();
      inserted = true;
    }
    if (!inserted && text) {
      editor.chain().focus().insertContent(text).run();
      inserted = true;
    }
    if (failedImages || failedFiles) {
      const parts = [];
      if (failedImages) parts.push(`${failedImages} 张图片`);
      if (failedFiles) parts.push(`${failedFiles} 个附件`);
      failureMessage = `${parts.join('、')}导入失败，已保留可重试的占位`;
    }
  } catch (error) {
    if (!inserted && text) {
      try {
        editor.chain().focus().insertContent(text).run();
        inserted = true;
      } catch {
        // The toast below is the remaining feedback.
      }
    }
    failureMessage = `粘贴内容处理失败：${error?.message || error}`;
  } finally {
    toast.close();
  }
  if (failureMessage) Toast.fail(failureMessage);
}

/**
 * Intercepts only pastes that carry image HTML or clipboard files. Text-only
 * pastes fall through to ProseMirror's fast default path.
 */
export function handleEditorPaste(event, editor) {
  const clipboard = event.clipboardData;
  if (!clipboard || !editor) return false;
  const html = clipboard.getData('text/html') || '';
  const files = collectClipboardFiles(clipboard);
  if (!/<img\b/i.test(html) && files.length === 0) return false;
  event.preventDefault();
  const text = clipboard.getData('text/plain') || '';
  void processPastedMedia(editor, { html, files, text });
  return true;
}
