import html2canvas from 'html2canvas-pro';
import {
  removeTempFile,
  writeTempFile,
} from '@/platform/cordova/cordovaTempFiles.js';

const MIN_SEGMENT_HEIGHT_PX = 1200;
const MAX_SEGMENT_HEIGHT_PX = 2400;
const MAX_SEGMENT_PIXELS = 4_000_000;
const MAX_LONG_IMAGE_PIXELS = 16_000_000;
const MIN_LONG_IMAGE_SCALE = 0.75;
const MAX_CAPTURE_SCALE = 2;
export const MAX_LONG_SCREENSHOT_SEGMENTS = 80;

export class LongScreenshotTooLongError extends Error {
  constructor(segmentCount) {
    super(
      `内容过长：预计需要 ${segmentCount} 段渲染，超过一次性导出上限 `
      + `${MAX_LONG_SCREENSHOT_SEGMENTS} 段。请改用“导出文本”，或分段后再导出。`,
    );
    this.name = 'LongScreenshotTooLongError';
    this.code = 'SCREENSHOT_TOO_LONG';
    this.segmentCount = segmentCount;
  }
}

export function resolveSegmentHeight(width, scale) {
  const pixelLimited = Math.floor(
    MAX_SEGMENT_PIXELS / Math.max(1, width * scale * scale),
  );
  return Math.max(
    MIN_SEGMENT_HEIGHT_PX,
    Math.min(MAX_SEGMENT_HEIGHT_PX, pixelLimited),
  );
}

function startFrameKeepAlive() {
  if (typeof requestAnimationFrame !== 'function') return () => {};
  let active = true;
  const tick = () => {
    if (!active) return;
    // A synchronous rAF stub (used by unit tests) must not recurse forever.
    let scheduled = true;
    requestAnimationFrame(() => {
      if (!scheduled && active) tick();
    });
    scheduled = false;
  };
  tick();
  return () => {
    active = false;
  };
}

function callNative(method, options) {
  return new Promise((resolve, reject) => {
    const native = window.NoteNative;
    if (!native?.[method]) {
      reject(new Error('当前环境不支持长截图'));
      return;
    }
    native[method](
      options,
      resolve,
      (error) => reject(new Error(error?.message || error || '长截图操作失败')),
    );
  });
}

function pad(value) {
  return String(value).padStart(2, '0');
}

function timestamp(date = new Date()) {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
    + `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
    + pad(date.getMilliseconds(), 3);
}

function waitForImages(element) {
  const images = Array.from(element.querySelectorAll('img'));
  return Promise.all(images.map((image) => {
    if (image.complete && image.naturalWidth > 0) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => resolve();
      image.addEventListener('load', done, { once: true });
      image.addEventListener('error', done, { once: true });
      setTimeout(done, 3000);
    });
  }));
}

function emitProgress(onProgress, progress) {
  if (typeof onProgress !== 'function') return;
  try {
    onProgress(progress);
  } catch (error) {
    console.warn('Long screenshot progress callback failed', error);
  }
}

async function prepareDom(element) {
  if (document.fonts?.ready) await document.fonts.ready;
  // html2canvas still needs to read every image. Trigger eager loading here so
  // lazy reader images in off-screen segments do not stall the first segment.
  for (const image of element.querySelectorAll('img[loading="lazy"]')) {
    image.loading = 'eager';
  }
  await waitForImages(element);
  await new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

function loadImageElement(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片加载失败'));
    image.src = source;
  });
}

async function createImageReplacements(element, scale) {
  const replacements = new Map();
  const images = Array.from(element.querySelectorAll('img'));
  await Promise.all(images.map(async (image) => {
    const source = image.currentSrc || image.src;
    if (!source) return;
    let loaded = image;
    if (!image.complete || !image.naturalWidth) {
      try {
        loaded = await loadImageElement(source);
      } catch {
        return;
      }
    }

    const rect = image.getBoundingClientRect();
    const cssWidth = rect.width || image.clientWidth;
    const cssHeight = rect.height || image.clientHeight;
    if (!cssWidth || !cssHeight) return;
    const width = Math.max(1, Math.ceil(cssWidth * scale));
    const height = Math.max(1, Math.ceil(cssHeight * scale));
    if (width >= loaded.naturalWidth && height >= loaded.naturalHeight) return;

    try {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) return;
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(loaded, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/webp', 0.9);
      canvas.width = 0;
      canvas.height = 0;
      if (!dataUrl) return;
      const resourceId = image.getAttribute('data-resource-id');
      if (resourceId) replacements.set(`id:${resourceId}`, dataUrl);
      replacements.set(`src:${source}`, dataUrl);
    } catch (error) {
      console.warn('Unable to downscale screenshot image', error);
    }
  }));
  return replacements;
}

async function captureSegments(element, format, onProgress) {
  await prepareDom(element);
  const width = Math.max(1, Math.ceil(element.scrollWidth || element.clientWidth));
  const height = Math.max(1, Math.ceil(element.scrollHeight || element.clientHeight));

  let scale = MAX_CAPTURE_SCALE;
  let imageScaleTooSmall = false;
  if (format === 'image') {
    const computedScale = Math.min(
      MAX_CAPTURE_SCALE,
      Math.sqrt(MAX_LONG_IMAGE_PIXELS / (width * height)),
    );
    if (!Number.isFinite(computedScale) || computedScale < MIN_LONG_IMAGE_SCALE) {
      imageScaleTooSmall = true;
    } else {
      scale = computedScale;
    }
  }

  const segmentHeight = resolveSegmentHeight(width, scale);
  const total = Math.max(1, Math.ceil(height / segmentHeight));
  if (total > MAX_LONG_SCREENSHOT_SEGMENTS) {
    throw new LongScreenshotTooLongError(total);
  }
  if (imageScaleTooSmall) {
    const error = new Error('内容较长，无法生成清晰长图，请改用“导出文本”或分段导出。');
    error.code = 'SCREENSHOT_IMAGE_TOO_LONG';
    throw error;
  }
  const imageReplacements = await createImageReplacements(element, scale);
  const applyImageReplacements = (clonedDocument) => {
    if (imageReplacements.size === 0) return;
    for (const image of clonedDocument.querySelectorAll('img')) {
      const resourceId = image.getAttribute('data-resource-id');
      const source = image.getAttribute('src');
      const replacement = (
        resourceId ? imageReplacements.get(`id:${resourceId}`) : null
      ) || (source ? imageReplacements.get(`src:${source}`) : null);
      if (!replacement) continue;
      image.setAttribute('src', replacement);
      image.removeAttribute('srcset');
      image.removeAttribute('loading');
    }
  };
  emitProgress(onProgress, { phase: 'prepare', completed: 0, total, format });
  const token = `noteshot-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const segments = [];
  try {
    let index = 0;
    for (let y = 0; y < height; y += segmentHeight) {
      const currentHeight = Math.min(segmentHeight, height - y);
      const canvas = await html2canvas(element, {
        scale,
        x: 0,
        y,
        width,
        height: currentHeight,
        backgroundColor: '#ffffff',
        useCORS: true,
        allowTaint: false,
        imageTimeout: 20000,
        logging: false,
        onclone: applyImageReplacements,
      });
      const blob = await new Promise((resolve) => {
        canvas.toBlob(resolve, 'image/jpeg', 0.95);
      });
      if (!blob) throw new Error('无法生成截图片段');
      const name = `${token}-${index}.jpg`;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const path = await writeTempFile(name, bytes, 'image/jpeg');
      segments.push({ name, path });
      canvas.width = 0;
      canvas.height = 0;
      index += 1;
      emitProgress(onProgress, { phase: 'capture', completed: index, total, format });
    }
    return { segments, token, width, height, scale, total };
  } catch (error) {
    await Promise.all(segments.map((segment) => (
      removeTempFile(segment.name).catch(() => {})
    )));
    throw error;
  }
}

async function saveResult({ sourcePath, name, mime, kind }) {
  try {
    const result = await callNative('saveFileToMediaStore', {
      sourcePath,
      name,
      mime,
      kind,
    });
    return { ...result, fallback: false };
  } catch (error) {
    console.warn('MediaStore save failed, falling back to SAF', error);
  }
  const result = await callNative('exportFile', {
    sourcePath,
    name,
    mime,
  });
  return { ...result, fallback: true };
}

/**
 * Captures the note reader in viewport-width slices, lets the native layer
 * compose a JPEG or multi-page PDF, then saves it to MediaStore or SAF.
 */
export async function exportLongScreenshot(
  element,
  { format = 'image', title = 'NoteApp', onProgress = null } = {},
) {
  if (!element) throw new Error('没有可截图的内容');
  if (!window.NoteNative) throw new Error('当前环境不支持长截图');
  const isPdf = format === 'pdf';
  const logoPrefix = String(title || 'NoteApp')
    .replace(/\p{Cc}/gu, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 40) || 'NoteApp';
  const baseName = `${logoPrefix}-${timestamp()}`;
  const outputName = `${baseName}.${isPdf ? 'pdf' : 'jpg'}`;
  const displayName = outputName;

  // Chromium/WebView deprioritises image decoding and canvas work while no
  // frame is being requested. Without this loop export is materially slower
  // in normal use than when automated tests keep polling with requestAnimationFrame.
  const stopFrameKeepAlive = startFrameKeepAlive();
  let capture;
  try {
    capture = await captureSegments(element, format, onProgress);
    const segmentPaths = capture.segments.map((segment) => segment.path);
    const { total } = capture;
    emitProgress(onProgress, { phase: 'compose', completed: total, total, format });
    const composed = isPdf
      ? await callNative('createPdfFromImages', { segments: segmentPaths, outputName })
      : await callNative('composeLongImage', {
          segments: segmentPaths,
          outputName,
          format: 'jpg',
          quality: 92,
        });
    if (!composed?.path) throw new Error('长截图缓存文件未生成');
    emitProgress(onProgress, { phase: 'save', completed: total, total, format });
    const saved = await saveResult({
      sourcePath: composed.path,
      name: displayName,
      mime: isPdf ? 'application/pdf' : 'image/jpeg',
      kind: isPdf ? 'download' : 'image',
    });
    emitProgress(onProgress, { phase: 'done', completed: total, total, format });
    return {
      cancelled: saved?.cancelled === true,
      format,
      fallback: saved?.fallback === true,
      name: saved?.name || displayName,
      path: composed.path,
    };
  } finally {
    stopFrameKeepAlive();
    if (capture) {
      await Promise.all(capture.segments.map((segment) => (
        removeTempFile(segment.name).catch(() => {})
      )));
    }
    await removeTempFile(outputName).catch(() => {});
  }
}

export async function exportLongImage(element, options = {}) {
  return exportLongScreenshot(element, { ...options, format: 'image' });
}

export async function exportLongPdf(element, options = {}) {
  return exportLongScreenshot(element, { ...options, format: 'pdf' });
}
