import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { mimeFromExtension, normalizeExtension } from '../mime.js';
import { DomainError, ErrorCodes } from '../domain/errors.js';
import { extractResourceIds } from '../content/resourceRefs.js';

const IMAGE_MIME_EXTENSIONS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/bmp': '.bmp',
  'image/svg+xml': '.svg',
};

function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  throw new DomainError(ErrorCodes.VALIDATION_ERROR, '无效的资源内容');
}

function isSafeStoredPath(relPath) {
  if (typeof relPath !== 'string' || !relPath) return false;
  if (relPath.startsWith('/') || relPath.includes('\\') || relPath.includes('\0')) return false;
  const parts = relPath.split('/');
  if (parts.length < 2) return false;
  if (parts[0] !== 'images' && parts[0] !== 'files') return false;
  return parts.every((part) => part && part !== '.' && part !== '..');
}

export class ResourceService {
  constructor({ resources, lock, storage }) {
    this.resources = resources;
    this.lock = lock;
    this.storage = storage;
  }

  _requireStorage() {
    if (!this.storage) {
      throw new DomainError(ErrorCodes.STORAGE_ERROR, '资源存储尚未初始化');
    }
  }

  async getResource(id) {
    return this.resources.getById(id);
  }

  async getResourcesForNote(noteId) {
    return this.resources.listForNote(noteId);
  }

  async importBytes(input, { kind = 'file', mime = '', originalName = '' } = {}) {
    this._requireStorage();
    if (kind !== 'image' && kind !== 'file') {
      throw new DomainError(ErrorCodes.VALIDATION_ERROR, '无效的资源类型');
    }
    const bytes = toBytes(input);
    if (bytes.byteLength === 0) {
      throw new DomainError(ErrorCodes.VALIDATION_ERROR, '不能导入空文件');
    }
    const sha = bytesToHex(sha256(bytes));
    const normalizedMime = String(mime || '').trim();

    return this.lock.run(async () => {
      const existing = await this.resources.getBySha256(sha);
      if (existing) return existing;

      const fallbackExtension =
        kind === 'image' ? IMAGE_MIME_EXTENSIONS[normalizedMime] || '.jpg' : '.bin';
      const extension = normalizeExtension(originalName, normalizedMime, fallbackExtension);
      const relPath = `${kind === 'image' ? 'images' : 'files'}/${sha}${extension}`;
      const effectiveMime = normalizedMime || mimeFromExtension(extension);
      const createdAt = Date.now();

      await this.storage.put(relPath, bytes);
      try {
        const id = await this.resources.insert({
          kind,
          relPath,
          originalName: String(originalName || ''),
          mime: effectiveMime,
          byteSize: bytes.byteLength,
          sha256: sha,
          createdAt,
        });
        return this.resources.getById(id);
      } catch (error) {
        try {
          await this.storage.remove(relPath);
        } catch {
          // The unused file can be cleaned by a later sweep.
        }
        const raced = await this.resources.getBySha256(sha);
        if (raced) return raced;
        throw error;
      }
    });
  }

  async importBlob(blob, metadata = {}) {
    const arrayBuffer = await blob.arrayBuffer();
    return this.importBytes(new Uint8Array(arrayBuffer), {
      mime: blob.type || metadata.mime || '',
      originalName: metadata.originalName ?? blob.name ?? '',
      kind: metadata.kind,
    });
  }

  async registerPreparedFile({
    kind,
    relPath,
    originalName = '',
    mime = '',
    byteSize = 0,
    sha256 = '',
  } = {}) {
    this._requireStorage();
    if (kind !== 'image' && kind !== 'file') {
      throw new DomainError(ErrorCodes.VALIDATION_ERROR, 'Invalid prepared resource kind');
    }
    const safeSha = String(sha256 || '').trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(safeSha)) {
      throw new DomainError(ErrorCodes.VALIDATION_ERROR, 'Invalid prepared resource hash');
    }
    const size = Number(byteSize);
    if (!Number.isFinite(size) || size <= 0) {
      throw new DomainError(ErrorCodes.VALIDATION_ERROR, 'Invalid prepared resource size');
    }
    const path = String(relPath || '');
    if (!isSafeStoredPath(path)) {
      throw new DomainError(ErrorCodes.VALIDATION_ERROR, 'Invalid prepared resource path');
    }
    const [folder, fileName] = path.split('/');
    if ((kind === 'image' ? 'images' : 'files') !== folder || !fileName.startsWith(safeSha)) {
      throw new DomainError(ErrorCodes.VALIDATION_ERROR, 'Prepared resource path does not match its hash');
    }

    return this.lock.run(async () => {
      const existing = await this.resources.getBySha256(safeSha);
      if (existing) {
        if (existing.relPath !== path) {
          try {
            await this.storage.remove(path);
          } catch {
            // Orphan cleanup can remove a duplicate file later.
          }
        }
        return existing;
      }

      try {
        const id = await this.resources.insert({
          kind,
          relPath: path,
          originalName: String(originalName || ''),
          mime: String(mime || ''),
          byteSize: size,
          sha256: safeSha,
          createdAt: Date.now(),
        });
        return this.resources.getById(id);
      } catch (error) {
        try {
          await this.storage.remove(path);
        } catch {
          // The unused file can be cleaned by a later sweep.
        }
        const raced = await this.resources.getBySha256(safeSha);
        if (raced) return raced;
        throw error;
      }
    });
  }

  async readBytes(resourceId) {
    this._requireStorage();
    const resource = await this.resources.getById(resourceId);
    if (!resource) {
      throw new DomainError(ErrorCodes.RESOURCE_NOT_FOUND, '资源不存在');
    }
    return this.storage.readBytes(resource.relPath);
  }

  async createObjectUrl(resourceId) {
    this._requireStorage();
    const resource = await this.resources.getById(resourceId);
    if (!resource) {
      throw new DomainError(ErrorCodes.RESOURCE_NOT_FOUND, '资源不存在');
    }
    return this.storage.createObjectUrl(resource.relPath, resource.mime);
  }

  async replaceNoteResources(noteId, resourceIds) {
    return this.lock.run(() => this.resources.replaceNoteReferences(noteId, resourceIds));
  }

  async syncNoteReferencesFromHtml(noteId, html) {
    const ids = extractResourceIds(html);
    return this.lock.run(async () => {
      const validIds = [];
      for (const id of ids) {
        const resource = await this.resources.getById(id);
        if (resource && resource.deletedAt === 0) validIds.push(id);
      }
      await this.resources.replaceNoteReferences(noteId, validIds);
      return validIds;
    });
  }

  async collectOrphanResources({ before = Date.now(), limit = 100 } = {}) {
    this._requireStorage();
    return this.lock.run(async () => {
      const orphans = await this.resources.listOrphans({ before, limit });
      let removed = 0;
      const failed = [];
      for (const resource of orphans) {
        try {
          await this.resources.markDeleted(resource.id, Date.now());
          await this.storage.remove(resource.relPath);
          await this.resources.hardDelete(resource.id);
          removed += 1;
        } catch (error) {
          failed.push({ id: resource.id, error: error?.message || String(error) });
        }
      }
      return { removed, failed };
    });
  }

  async collectUntrackedFiles({ limit = 200 } = {}) {
    this._requireStorage();
    if (typeof this.storage.listPaths !== 'function') {
      return { removed: 0, failed: [] };
    }
    const safeLimit = Math.max(1, Math.min(2000, Number(limit) || 200));
    return this.lock.run(async () => {
      const [storedPaths, trackedPaths] = await Promise.all([
        this.storage.listPaths(),
        this.resources.listAllRelPaths(),
      ]);
      const tracked = new Set(trackedPaths);
      const candidates = storedPaths
        .filter((path) => !tracked.has(path))
        .slice(0, safeLimit);
      let removed = 0;
      const failed = [];
      for (const path of candidates) {
        if (!isSafeStoredPath(path)) {
          failed.push({ path, error: '不安全的资源文件路径' });
          continue;
        }
        try {
          await this.storage.remove(path);
          removed += 1;
        } catch (error) {
          failed.push({ path, error: error?.message || String(error) });
        }
      }
      return { removed, failed };
    });
  }
}
