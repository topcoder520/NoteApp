function splitSafePath(relPath) {
  const value = String(relPath || '');
  if (!value || value.startsWith('/') || value.includes('\\') || value.includes('\0')) {
    throw new Error('旧版备份包含不安全的文件路径');
  }
  const parts = value.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) {
    throw new Error('旧版备份包含不安全的文件路径');
  }
  return parts;
}

function resolveEntry(url) {
  return new Promise((resolve, reject) => {
    window.resolveLocalFileSystemURL(url, resolve, reject);
  });
}

function getDirectory(entry, name, create) {
  return new Promise((resolve, reject) => {
    entry.getDirectory(name, { create }, resolve, reject);
  });
}

function getFile(entry, name, create) {
  return new Promise((resolve, reject) => {
    entry.getFile(name, { create }, resolve, reject);
  });
}

function removeIfExists(directory, name) {
  return new Promise((resolve) => {
    directory.getFile(name, { create: false }, (entry) => {
      entry.remove(() => resolve(true), () => resolve(false));
    }, () => resolve(false));
  });
}

function writeBlob(entry, blob) {
  return new Promise((resolve, reject) => {
    entry.createWriter((writer) => {
      writer.onwriteend = () => resolve();
      writer.onerror = (error) => reject(error);
      writer.write(blob);
    }, reject);
  });
}

let externalRootPromise = null;

function getExternalRoot() {
  if (!externalRootPromise) {
    const base = window.cordova?.file?.externalDataDirectory;
    if (!base) return Promise.reject(new Error('旧版外部数据目录不可用'));
    externalRootPromise = resolveEntry(base);
  }
  return externalRootPromise;
}

/**
 * Writes one file from a legacy backup into the app's old external-files
 * folder. The content migration pipeline then resolves old file paths through
 * the existing externalDataDirectory fallback.
 */
export async function writeLegacyExternalFile(relPath, bytes) {
  const parts = splitSafePath(relPath);
  let directory = await getExternalRoot();
  for (const part of parts.slice(0, -1)) {
    directory = await getDirectory(directory, part, true);
  }
  const name = parts[parts.length - 1];
  await removeIfExists(directory, name);
  const fileEntry = await getFile(directory, name, true);
  await writeBlob(fileEntry, new Blob([bytes]));
}
