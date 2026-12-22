function assertTempName(name) {
  const value = String(name || '');
  if (
    !value ||
    value.length > 200 ||
    value.startsWith('.') ||
    value.includes('/') ||
    value.includes('\\') ||
    value.includes('\0') ||
    value.includes('..')
  ) {
    throw new Error('无效的临时文件名');
  }
  return value;
}

function cacheBaseUrl() {
  const base = window.cordova?.file?.cacheDirectory;
  if (!base) throw new Error('应用缓存目录不可用');
  return base.endsWith('/') ? base : `${base}/`;
}

function resolveEntry(url) {
  return new Promise((resolve, reject) => {
    window.resolveLocalFileSystemURL(url, resolve, reject);
  });
}

let cacheRootPromise = null;

function getCacheRoot() {
  if (!cacheRootPromise) {
    cacheRootPromise = resolveEntry(cacheBaseUrl());
  }
  return cacheRootPromise;
}

export function tempFilePath(name) {
  assertTempName(name);
  return `${cacheBaseUrl()}${name}`;
}

export async function writeTempFile(name, bytes, mime = 'application/octet-stream') {
  assertTempName(name);
  const root = await getCacheRoot();
  const entry = await new Promise((resolve, reject) => {
    root.getFile(name, { create: true }, resolve, reject);
  });
  await new Promise((resolve, reject) => {
    entry.createWriter((writer) => {
      writer.onwriteend = () => resolve();
      writer.onerror = (error) => reject(error);
      writer.write(new Blob([bytes], { type: mime }));
    }, reject);
  });
  return tempFilePath(name);
}

export async function removeTempFile(name) {
  assertTempName(name);
  try {
    const root = await getCacheRoot();
    const entry = await new Promise((resolve, reject) => {
      root.getFile(name, { create: false }, resolve, reject);
    });
    await new Promise((resolve, reject) => entry.remove(resolve, reject));
  } catch (error) {
    if (error?.code === 1 || /not found/i.test(error?.message || '')) return;
    throw error;
  }
}
