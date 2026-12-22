import {
  deleteResourceBytes,
  listResourceKeys,
  loadResourceBytes,
  saveResourceBytes,
} from './indexedDb.js';

function assertPath(relPath) {
  const normalized = String(relPath || '');
  if (!normalized || normalized.startsWith('/') || normalized.includes('..')) {
    throw new Error('Invalid resource path');
  }
  return normalized;
}

export class WebResourceStore {
  async put(relPath, bytes) {
    await saveResourceBytes(assertPath(relPath), bytes);
  }

  async readBytes(relPath) {
    const bytes = await loadResourceBytes(assertPath(relPath));
    if (!bytes) throw new Error(`Resource not found: ${relPath}`);
    return bytes;
  }

  async getBlob(relPath, mime = '') {
    return new Blob([await this.readBytes(relPath)], { type: mime });
  }

  async createObjectUrl(relPath, mime = '') {
    return URL.createObjectURL(await this.getBlob(relPath, mime));
  }

  async remove(relPath) {
    await deleteResourceBytes(assertPath(relPath));
  }

  async exists(relPath) {
    return Boolean(await loadResourceBytes(assertPath(relPath)));
  }

  async listPaths() {
    return listResourceKeys();
  }
}
