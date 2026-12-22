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

export function resolveSegmentHeight(width, scale) {
  const pixelLimited = Math.floor(
    MAX_SEGMENT_PIXELS / Math.max(1, width * scale * scale),
  );
  return Math.max(
    MIN_SEGMENT_HEIGHT_PX,
    Math.min(MAX_SEGMENT_HEIGHT_PX, pixelLimited),
  );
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
  await waitForImages(element);
  await new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

async function captureSegments(element, format, onProgress) {
  await prepareDom(element);
  const width = Math.max(1, Math.ceil(element.scrollWidth || element.clientWidth));
  const height = Math.max(1, Math.ceil(element.scrollHeight || element.clientHeight));

  let scale = MAX_CAPTURE_SCALE;
  if (format === 'image') {
    scale = Math.min(
      MAX_CAPTURE_SCALE,
      Math.sqrt(MAX_LONG_IMAGE_PIXELS / (width * height)),
    );
    if (!Number.isFinite(scale) || scale < MIN_LONG_IMAGE_SCALE) {
      throw new Error('内容过长，无法生成清晰长图，请改用 PDF 导出');
    }
  }

  const segmentHeight = resolveSegmentHeight(width, scale);
  const total = Math.max(1, Math.ceil(height / segmentHeight));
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
