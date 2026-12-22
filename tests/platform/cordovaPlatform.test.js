// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CordovaPlatform } from '../../src/platform/cordova/cordovaPlatform.js';

describe('CordovaPlatform legacy file reads', () => {
  afterEach(() => {
    delete window.NoteNative;
    delete window.resolveLocalFileSystemURL;
    delete window.__NOTEAPP_DEVICE_READY__;
  });

  it('does not fall back to the Cordova File API for oversized legacy files', async () => {
    window.__NOTEAPP_DEVICE_READY__ = true;
    window.resolveLocalFileSystemURL = vi.fn();
    window.NoteNative = {
      readFileBase64(_uri, _success, error) {
        error('readFileBase64 failed: File is too large to migrate');
      },
    };

    await expect(
      new CordovaPlatform().readFileUri('file:///legacy/huge.pdf', {}),
    ).rejects.toThrow(/too large/i);
    expect(window.resolveLocalFileSystemURL).not.toHaveBeenCalled();
  });
});
