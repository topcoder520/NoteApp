import {
  deleteBackupBytes,
  listBackupKeys,
  loadBackupBytes,
  saveBackupBytes,
} from './indexedDb.js';

const BACKUP_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,180}\.zip$/i;

function assertBackupName(name) {
  if (!BACKUP_NAME_PATTERN.test(String(name || ''))) {
    throw new Error('无效的备份文件名');
  }
  return name;
}

export class WebBackupFiles {
  async listInternalBackups() {
    const keys = await listBackupKeys();
    return keys.filter((name) => BACKUP_NAME_PATTERN.test(name));
  }

  async listInternalBackupInfo() {
    const names = await this.listInternalBackups();
    const result = [];
    for (const name of names) {
      try {
        const bytes = await loadBackupBytes(name);
        result.push({ name, size: bytes?.byteLength || 0 });
      } catch {
        result.push({ name, size: 0 });
      }
    }
    return result;
  }

  async readInternalBackup(name) {
    assertBackupName(name);
    const bytes = await loadBackupBytes(name);
    if (!bytes) throw new Error('备份文件不存在');
    return bytes;
  }

  async writeInternalBackup(name, bytes) {
    assertBackupName(name);
    await saveBackupBytes(name, bytes);
  }

  async removeInternalBackup(name) {
    assertBackupName(name);
    await deleteBackupBytes(name);
  }

  async pickArchive() {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.zip,application/zip';
      input.style.display = 'none';
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        input.remove();
        resolve(value);
      };
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) {
          finish(null);
          return;
        }
        try {
          const buffer = await file.arrayBuffer();
          finish({ name: file.name, bytes: new Uint8Array(buffer) });
        } catch {
          finish(null);
        }
      });
      input.addEventListener('cancel', () => finish(null));
      document.body.appendChild(input);
      input.click();
    });
  }

  async saveArchive(bytes, name) {
    assertBackupName(name);
    const blob = new Blob([bytes], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { saved: true, name };
  }
}
