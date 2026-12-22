import { describe, expect, it } from 'vitest';
import {
  readerAttachmentActions,
  resolveAttachmentName,
  safeAttachmentName,
} from '../../src/app/readerAttachmentActions.js';

describe('reader attachment actions', () => {
  it('resolves a display/download name from resource metadata', () => {
    expect(resolveAttachmentName({
      originalName: 'report.pdf',
      fileName: 'fallback.pdf',
      relPath: 'files/hash.bin',
    })).toBe('report.pdf');
    expect(resolveAttachmentName({
      fileName: 'from-content.txt',
      relPath: 'files/hash.bin',
    })).toBe('from-content.txt');
    expect(resolveAttachmentName({ relPath: 'files/hash.bin' })).toBe('hash.bin');
    expect(resolveAttachmentName({})).toBe('附件');
  });

  it('sanitizes attachment names for document destinations', () => {
    expect(safeAttachmentName('../../secret/file.pdf')).toBe('._._secret_file.pdf');
    expect(safeAttachmentName('  report.pdf  ')).toBe('report.pdf');
    expect(safeAttachmentName('')).toBe('附件');
  });

  it('offers open/share/save actions only on Cordova', () => {
    expect(readerAttachmentActions(true).map((action) => action.name))
      .toEqual(['打开', '分享', '保存到下载']);
    expect(readerAttachmentActions(false)).toEqual([]);
  });
});
