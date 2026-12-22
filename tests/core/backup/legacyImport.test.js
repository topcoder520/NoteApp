// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { strToU8 } from 'fflate';
import { findLegacyBackup } from '../../../src/core/backup/legacyImport.js';

function entries(overrides = {}) {
  return {
    'files/NoteDatabase.db': new Uint8Array([1, 2, 3]),
    'files/local/legacy.png': new Uint8Array([4, 5]),
    'files/document.pdf/upload_file_legacy.pdf': strToU8('%PDF'),
    'files/NoteDatabase.db-wal': new Uint8Array([6]),
    'files/NoteDatabase.db-shm': new Uint8Array([7]),
    'files/__MACOSX/._legacy.png': new Uint8Array([8]),
    'files/.DS_Store': new Uint8Array([9]),
    'other/ignored.png': new Uint8Array([10]),
    ...overrides,
  };
}

describe('legacy backup discovery', () => {
  it('finds the old database and files below its directory', () => {
    const result = findLegacyBackup(entries());
    expect(result.databaseName).toBe('files/NoteDatabase.db');
    expect(result.rootPrefix).toBe('files/');
    expect(result.databaseBytes).toEqual(new Uint8Array([1, 2, 3]));
    expect(result.files.map((file) => file.relPath)).toEqual([
      'local/legacy.png',
      'document.pdf/upload_file_legacy.pdf',
    ]);
  });

  it('supports archives whose database is directly at the root', () => {
    const result = findLegacyBackup({
      'NoteDatabase.db': new Uint8Array([1]),
      'local/a.png': new Uint8Array([2]),
    });
    expect(result.rootPrefix).toBe('');
    expect(result.files).toEqual([{ relPath: 'local/a.png', bytes: new Uint8Array([2]) }]);
  });

  it('rejects missing, ambiguous, and path-traversal archives', () => {
    expect(() => findLegacyBackup({ 'local/a.png': new Uint8Array([1]) }))
      .toThrow('未在 ZIP 中找到旧版 NoteDatabase.db');
    expect(() => findLegacyBackup({
      'a/NoteDatabase.db': new Uint8Array([1]),
      'b/NoteDatabase.db': new Uint8Array([2]),
    })).toThrow('多个旧版数据库文件');
    expect(() => findLegacyBackup({
      'NoteDatabase.db': new Uint8Array([1]),
      'local/../escape.png': new Uint8Array([2]),
    })).toThrow('不安全的文件路径');
  });
});
