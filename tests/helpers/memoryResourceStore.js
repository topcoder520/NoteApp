export class MemoryResourceStore {
  constructor() {
    this.files = new Map();
  }

  async put(relPath, bytes) {
    this.files.set(relPath, new Uint8Array(bytes));
  }

  async readBytes(relPath) {
    const bytes = this.files.get(relPath);
    if (!bytes) throw new Error(`Resource not found: ${relPath}`);
    return new Uint8Array(bytes);
  }

  async getBlob(relPath, mime = '') {
    return new Blob([await this.readBytes(relPath)], { type: mime });
  }

  async createObjectUrl(relPath, mime = '') {
    if (typeof URL.createObjectURL !== 'function') {
      return `memory://${relPath}`;
    }
    return URL.createObjectURL(await this.getBlob(relPath, mime));
  }

  async remove(relPath) {
    this.files.delete(relPath);
  }

  async exists(relPath) {
    return this.files.has(relPath);
  }

  async listPaths() {
    return [...this.files.keys()];
  }
}
