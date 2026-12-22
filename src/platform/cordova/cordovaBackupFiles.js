const BACKUP_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,180}\.zip$/i;
const CACHE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/;

function assertBackupName(name) {
  if (!BACKUP_NAME_PATTERN.test(String(name || ''))) {
    throw new Error('无效的备份文件名');
  }
  return name;
}

function assertCacheName(name) {
  if (!CACHE_NAME_PATTERN.test(String(name || ''))) {
    throw new Error('无效的备份临时文件名');
  }
  return name;
}

function randomToken() {
  return `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
}

function encodeJson(value) {
  return new TextEncoder().encode(JSON.stringify(value));
}

function decodeJson(bytes) {
  return JSON.parse(new TextDecoder().decode(bytes));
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

function getFileEntry(entry, name, create) {
  return new Promise((resolve, reject) => {
    entry.getFile(name, { create }, resolve, reject);
  });
}

function readFileBytes(entry) {
  return new Promise((resolve, reject) => {
    entry.file((file) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        try {
          resolve(new Uint8Array(reader.result));
        } catch (error) {
          reject(error);
        }
      };
      reader.onerror = () => reject(reader.error || new Error('读取备份失败'));
      reader.readAsArrayBuffer(file);
    }, reject);
  });
}

function writeBytes(entry, bytes) {
  return new Promise((resolve, reject) => {
    entry.createWriter((writer) => {
      writer.onwriteend = () => resolve();
      writer.onerror = (error) => reject(error);
      writer.write(new Blob([bytes], { type: 'application/zip' }));
    }, reject);
  });
}

function removeIfExists(directory, name) {
  return new Promise((resolve) => {
    directory.getFile(name, { create: false }, (entry) => {
      entry.remove(() => resolve(true), () => resolve(false));
    }, () => resolve(false));
  });
}

function callNative(method, options) {
  return new Promise((resolve, reject) => {
    const native = window.NoteNative;
    if (!native?.[method]) {
      reject(new Error('原生备份功能不可用'));
      return;
    }
    native[method](
      options,
      resolve,
      (error) => reject(new Error(error?.message || error || '备份文件操作失败')),
    );
  });
}

export class CordovaBackupFiles {
  constructor(backupsRoot, cacheRoot, cacheBase) {
    this.backupsRoot = backupsRoot;
    this.cacheRoot = cacheRoot;
    this.cacheBase = cacheBase.endsWith('/') ? cacheBase : `${cacheBase}/`;
  }

  static async open() {
    const dataUrl = window.cordova?.file?.dataDirectory;
    const cacheUrl = window.cordova?.file?.cacheDirectory;
    if (!dataUrl || !cacheUrl) throw new Error('备份目录不可用');
    const dataRoot = await resolveEntry(dataUrl);
    const cacheRoot = await resolveEntry(cacheUrl);
    const backupsRoot = await getDirectory(dataRoot, 'backups', true);
    return new CordovaBackupFiles(backupsRoot, cacheRoot, cacheUrl);
  }

  async listInternalBackups() {
    return new Promise((resolve, reject) => {
      this.backupsRoot.createReader().readEntries(
        (entries) => resolve(
          entries
            .filter((entry) => entry.isFile && BACKUP_NAME_PATTERN.test(entry.name))
            .map((entry) => entry.name),
        ),
        reject,
      );
    });
  }

  async listInternalBackupInfo() {
    const names = await this.listInternalBackups();
    const result = [];
    for (const name of names) {
      try {
        const entry = await getFileEntry(this.backupsRoot, name, false);
        const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
        result.push({ name, size: Number(file?.size) || 0 });
      } catch {
        result.push({ name, size: 0 });
      }
    }
    return result;
  }

  async readInternalBackup(name) {
    assertBackupName(name);
    const entry = await getFileEntry(this.backupsRoot, name, false);
    return readFileBytes(entry);
  }

  async writeInternalBackup(name, bytes) {
    assertBackupName(name);
    await removeIfExists(this.backupsRoot, name);
    const entry = await getFileEntry(this.backupsRoot, name, true);
    await writeBytes(entry, bytes);
  }

  async removeInternalBackup(name) {
    assertBackupName(name);
    try {
      const entry = await getFileEntry(this.backupsRoot, name, false);
      await new Promise((resolve, reject) => entry.remove(resolve, reject));
    } catch (error) {
      if (error?.code === 1 || /not found/i.test(error?.message || '')) return;
      throw error;
    }
  }

  async writeCacheFile(name, bytes) {
    assertCacheName(name);
    await removeIfExists(this.cacheRoot, name);
    const entry = await getFileEntry(this.cacheRoot, name, true);
    await writeBytes(entry, bytes);
  }

  async readCacheFile(name) {
    assertCacheName(name);
    const entry = await getFileEntry(this.cacheRoot, name, false);
    return readFileBytes(entry);
  }

  async removeCacheFile(name) {
    assertCacheName(name);
    try {
      const entry = await getFileEntry(this.cacheRoot, name, false);
      await new Promise((resolve, reject) => entry.remove(resolve, reject));
    } catch (error) {
      if (error?.code === 1 || /not found/i.test(error?.message || '')) return;
      throw error;
    }
  }

  async pickArchive() {
    const picked = await callNative('pickFiles', {
      mimeTypes: ['application/zip', 'application/octet-stream'],
      allowMultiple: false,
    });
    const file = picked?.files?.[0];
    if (!file) return null;
    const tempName = `import-${Date.now()}.zip`;
    await callNative('copyContentUriToCache', { uri: file.uri, name: tempName });
    try {
      const bytes = await this.readCacheFile(tempName);
      return { name: file.name || tempName, bytes };
    } finally {
      await this.removeCacheFile(tempName).catch(() => {});
    }
  }

  async pickArchiveFile() {
    const picked = await callNative('pickFiles', {
      mimeTypes: ['application/zip', 'application/octet-stream'],
      allowMultiple: false,
    });
    const file = picked?.files?.[0];
    if (!file) return null;
    const cacheName = `import-${randomToken()}.zip`;
    await callNative('copyContentUriToCache', { uri: file.uri, name: cacheName });
    return {
      name: file.name || cacheName,
      cacheName,
      path: `${this.cacheBase}${cacheName}`,
    };
  }

  async getInternalBackupFile(name) {
    assertBackupName(name);
    const entry = await getFileEntry(this.backupsRoot, name, false);
    return { name, path: entry.toURL() };
  }

  async copyInternalBackupToCache(name) {
    assertBackupName(name);
    const cacheName = `restore-auto-${randomToken()}.zip`;
    if (window.NoteNative?.copyInternalBackupToCache) {
      try {
        const result = await callNative('copyInternalBackupToCache', { name, cacheName });
        return {
          cacheName: result?.name || cacheName,
          path: result?.path || `${this.cacheBase}${cacheName}`,
        };
      } catch (error) {
        await this.removeCacheFile(cacheName).catch(() => {});
        throw error;
      }
    }
    const entry = await getFileEntry(this.backupsRoot, name, false);
    try {
      await new Promise((resolve, reject) => entry.copyTo(this.cacheRoot, cacheName, resolve, reject));
    } catch (error) {
      await this.removeCacheFile(cacheName).catch(() => {});
      throw error;
    }
    return { cacheName, path: `${this.cacheBase}${cacheName}` };
  }

  async buildArchiveFromPlan({ manifest, database, resources, targetKind, targetName }) {
    const token = randomToken();
    const manifestName = `backup-meta-${token}-manifest.json`;
    const databaseName = `backup-meta-${token}-database.json`;
    await this.writeCacheFile(manifestName, encodeJson(manifest));
    await this.writeCacheFile(databaseName, encodeJson(database));
    try {
      return await callNative('buildBackupArchive', {
        manifestName,
        databaseName,
        resources,
        targetKind,
        targetName,
      });
    } finally {
      await this.removeCacheFile(manifestName).catch(() => {});
      await this.removeCacheFile(databaseName).catch(() => {});
    }
  }

  async exportCachedArchive(cacheName, name) {
    assertCacheName(cacheName);
    assertBackupName(name);
    return callNative('exportFile', {
      sourcePath: `${this.cacheBase}${cacheName}`,
      name,
      mime: 'application/zip',
    });
  }

  async readBackupDocuments(sourcePath) {
    const token = randomToken();
    const manifestName = `backup-read-${token}-manifest.json`;
    const databaseName = `backup-read-${token}-database.json`;
    try {
      await callNative('extractBackupMetadata', {
        sourcePath,
        manifestName,
        databaseName,
      });
      const manifest = decodeJson(await this.readCacheFile(manifestName));
      const database = decodeJson(await this.readCacheFile(databaseName));
      return { manifest, database };
    } finally {
      await this.removeCacheFile(manifestName).catch(() => {});
      await this.removeCacheFile(databaseName).catch(() => {});
    }
  }

  async extractBackupResources(sourcePath, resources) {
    return callNative('extractBackupResources', { sourcePath, resources });
  }

  async saveArchive(bytes, name) {
    const tempName = `export-${Date.now()}.zip`;
    await this.writeCacheFile(tempName, bytes);
    try {
      return await callNative('exportFile', {
        sourcePath: `${this.cacheBase}${tempName}`,
        name,
        mime: 'application/zip',
      });
    } finally {
      await this.removeCacheFile(tempName).catch(() => {});
    }
  }
}
