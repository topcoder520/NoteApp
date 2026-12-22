import { mimeFromExtension, normalizeExtension } from '@/core/mime.js';

function pickFileFromInput({ accept = '', capture = null } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    if (capture) input.setAttribute('capture', capture);
    input.style.position = 'fixed';
    input.style.left = '-10000px';
    input.style.opacity = '0';

    let settled = false;
    const cleanup = () => {
      window.removeEventListener('focus', onWindowFocus);
      input.remove();
    };
    const finish = (file) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(file || null);
    };
    const onWindowFocus = () => {
      // Some WebViews do not emit the modern 'cancel' event.
      window.setTimeout(() => {
        if (!input.files || input.files.length === 0) finish(null);
      }, 1200);
    };

    input.addEventListener('change', () => finish(input.files?.[0] || null));
    input.addEventListener('cancel', () => finish(null));
    document.body.appendChild(input);
    window.addEventListener('focus', onWindowFocus, { once: true });
    input.click();
  });
}

function describeFile(file, fallbackName = 'file') {
  const name = file.name || fallbackName;
  const extension = normalizeExtension(name, file.type, '.bin');
  return {
    blob: file,
    name,
    mime: file.type || mimeFromExtension(extension),
  };
}

export async function pickWebImage({ source = 'gallery' } = {}) {
  const file = await pickFileFromInput({
    accept: 'image/*',
    capture: source === 'camera' ? 'environment' : null,
  });
  return file ? describeFile(file, 'image') : null;
}

export async function pickWebFile() {
  const file = await pickFileFromInput({ accept: '' });
  return file ? describeFile(file) : null;
}

export async function downloadWebImage(url) {
  let parsed;
  try {
    parsed = new URL(url, window.location.href);
  } catch {
    throw new Error('图片地址无效');
  }
  if (!/^https?:$/.test(parsed.protocol)) {
    throw new Error('仅支持 HTTP/HTTPS 图片地址');
  }

  const response = await fetch(parsed.href);
  if (!response.ok) {
    throw new Error(`图片下载失败：HTTP ${response.status}`);
  }
  const blob = await response.blob();
  if (!blob.type.startsWith('image/')) {
    throw new Error('该地址返回的不是图片');
  }
  let name;
  try {
    name = decodeURIComponent(parsed.pathname.split('/').pop() || '');
  } catch {
    name = parsed.pathname.split('/').pop() || '';
  }
  if (!name) name = 'image';
  if (!/\.[a-z0-9]{1,10}$/i.test(name)) {
    name += normalizeExtension('', blob.type, '.jpg');
  }
  return { blob, name, mime: blob.type };
}

export async function readWebFileUri(uri, { fallbackName = 'file', fallbackMime = '' } = {}) {
  const value = String(uri || '');
  if (!/^(?:https?:|blob:|data:)/i.test(value)) {
    throw new Error('浏览器无法读取本地文件路径');
  }
  const response = await fetch(value);
  if (!response.ok) throw new Error(`文件读取失败：HTTP ${response.status}`);
  const blob = await response.blob();
  let name = fallbackName;
  try {
    if (!value.startsWith('data:')) {
      name = decodeURIComponent(new URL(value, window.location.href).pathname.split('/').pop() || '');
    }
  } catch {
    name = fallbackName;
  }
  if (!name) name = fallbackName;
  return { blob, name, mime: blob.type || fallbackMime || '' };
}
