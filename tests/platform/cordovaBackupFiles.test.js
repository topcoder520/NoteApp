// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CordovaBackupFiles } from '../../src/platform/cordova/cordovaBackupFiles.js';

describe('CordovaBackupFiles automatic backup copy', () => {
  afterEach(() => {
    delete window.NoteNative;
    delete window.resolveLocalFileSystemURL;
  });

  it('uses the native progress bridge for automatic backup copies', async () => {
    window.resolveLocalFileSystemURL = vi.fn();
    window.NoteNative = {
      copyInternalBackupToCache(options, success) {
        success({
          name: options.cacheName,
          path: `file:///cache/${options.cacheName}`,
        });
      },
    };

    const files = new CordovaBackupFiles({}, {}, 'file:///cache/');
    const result = await files.copyInternalBackupToCache('auto-20261222-101525298.zip');

    expect(result.cacheName).toMatch(/^restore-auto-.*\.zip$/);
    expect(result.path).toBe(`file:///cache/${result.cacheName}`);
    expect(window.resolveLocalFileSystemURL).not.toHaveBeenCalled();
  });

  it('does not fall back to Cordova File copy after native cancellation', async () => {
    window.resolveLocalFileSystemURL = vi.fn();
    window.NoteNative = {
      copyInternalBackupToCache(_options, _success, error) {
        error('copyInternalBackupToCache failed: 操作已取消');
      },
    };

    const files = new CordovaBackupFiles({}, {}, 'file:///cache/');

    await expect(
      files.copyInternalBackupToCache('auto-20261222-101525298.zip'),
    ).rejects.toThrow(/取消/);
    expect(window.resolveLocalFileSystemURL).not.toHaveBeenCalled();
  });
});
