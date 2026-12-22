function toError(error) {
  if (error instanceof Error) return error;
  const message = error?.message || error?.code || String(error);
  return new Error(message);
}

function splitPath(relPath) {
  const parts = String(relPath || '').replaceAll('\\', '/').split('/').filter(Boolean);
  if (
    parts.length === 0 ||
    parts.length > 8 ||
    parts.some((part) => part === '.' || part === '..' || part.length > 120)
  ) {
    throw new Error('Invalid resource path');
  }
  return parts;
}

function resolveUrl(url) {
  return new Promise((resolve, reject) => {
    window.resolveLocalFileSystemURL(url, resolve, (error) => reject(toError(error)));
  });
}

function getDirectory(parent, name, create) {
  return new Promise((resolve, reject) => {
    parent.getDirectory(name, { create }, resolve, (error) => reject(toError(error)));
  });
}

function getFile(parent, name, create) {
  return new Promise((resolve, reject) => {
    parent.getFile(name, { create }, resolve, (error) => reject(toError(error)));
  });
}

function writeBlob(fileEntry, bytes) {
  return new Promise((resolve, reject) => {
    fileEntry.createWriter(
      (writer) => {
        writer.onwriteend = () => resolve();
        writer.onerror = (error) => reject(toError(error));
        writer.write(new Blob([bytes]));
      },
      (error) => reject(toError(error)),
    );
  });
}

function readFileEntry(fileEntry) {
  return new Promise((resolve, reject) => {
    fileEntry.file(resolve, (error) => reject(toError(error)));
  });
}

function fileToBytes(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.onerror = () => reject(toError(reader.error));
    reader.readAsArrayBuffer(file);
  });
}

function readAllDirectoryEntries(directory) {
  return new Promise((resolve, reject) => {
    const reader = directory.createReader();
    const entries = [];
    const readNext = () => {
      reader.readEntries(
        (batch) => {
          if (batch.length === 0) {
            resolve(entries);
            return;
          }
          entries.push(...batch);
          readNext();
        },
        (error) => reject(toError(error)),
      );
    };
    readNext();
  });
}

async function collectResourcePaths(directory, prefix, paths) {
  const entries = await readAllDirectoryEntries(directory);
  for (const entry of entries) {
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isFile) {
      paths.push(relPath);
    } else if (entry.isDirectory) {
      await collectResourcePaths(entry, relPath, paths);
    }
  }
}

export class CordovaResourceStore {
  constructor(rootDirectory) {
    this.root = rootDirectory;
  }

  static async open() {
    const baseUrl = window.cordova?.file?.dataDirectory;
    if (!baseUrl) {
      throw new Error('cordova-plugin-file 的 dataDirectory 不可用');
    }
    const dataRoot = await resolveUrl(baseUrl);
    const resourcesRoot = await getDirectory(dataRoot, 'resources', true);
    return new CordovaResourceStore(resourcesRoot);
  }

  async _entry(relPath, create = false) {
    const parts = splitPath(relPath);
    let directory = this.root;
    for (const part of parts.slice(0, -1)) {
      directory = await getDirectory(directory, part, create);
    }
    return getFile(directory, parts[parts.length - 1], create);
  }

  async put(relPath, bytes) {
    try {
      await this._entry(relPath, false);
      return;
    } catch {
      // Content-addressed resources are immutable; a missing entry is created.
    }
    const entry = await this._entry(relPath, true);
    await writeBlob(entry, bytes);
  }

  async readBytes(relPath) {
    const entry = await this._entry(relPath, false);
    return fileToBytes(await readFileEntry(entry));
  }

  async getBlob(relPath, mime = '') {
    const entry = await this._entry(relPath, false);
    const file = await readFileEntry(entry);
    // Cordova's File object is not always accepted by URL.createObjectURL in
    // Android WebView. Rebuild a real Blob from the bytes so object URLs work.
    const bytes = await fileToBytes(file);
    return new Blob([bytes], { type: mime || file.type || '' });
  }

  async createObjectUrl(relPath, mime = '') {
    return URL.createObjectURL(await this.getBlob(relPath, mime));
  }

  async remove(relPath) {
    try {
      const entry = await this._entry(relPath, false);
      await new Promise((resolve, reject) => {
        entry.remove(resolve, (error) => reject(toError(error)));
      });
    } catch (error) {
      if (error?.code === 1 || /not found/i.test(error?.message || '')) return;
      throw error;
    }
  }

  async exists(relPath) {
    try {
      await this._entry(relPath, false);
      return true;
    } catch {
      return false;
    }
  }

  async listPaths() {
    const paths = [];
    await collectResourcePaths(this.root, '', paths);
    return paths;
  }
}
