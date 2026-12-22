// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SetSecureDisplay } from '../../src/plugin/secureDisplay.js';

describe('SetSecureDisplay', () => {
  afterEach(() => {
    delete window.NoteNative;
  });

  it('passes the requested state to the native secure display bridge', async () => {
    const setSecureDisplay = vi.fn((options, success) => success());
    window.NoteNative = { setSecureDisplay };

    await expect(SetSecureDisplay(true)).resolves.toBe(true);
    await expect(SetSecureDisplay(false)).resolves.toBe(true);

    expect(setSecureDisplay).toHaveBeenNthCalledWith(
      1,
      { enabled: true },
      expect.any(Function),
      expect.any(Function),
    );
    expect(setSecureDisplay).toHaveBeenNthCalledWith(
      2,
      { enabled: false },
      expect.any(Function),
      expect.any(Function),
    );
  });

  it('rejects when the native bridge fails', async () => {
    window.NoteNative = {
      setSecureDisplay(_options, _success, error) {
        error('setSecureDisplay failed');
      },
    };

    await expect(SetSecureDisplay(true)).rejects.toBe('setSecureDisplay failed');
  });

  it('is a no-op without the native bridge', async () => {
    await expect(SetSecureDisplay(true)).resolves.toBe(false);
  });
});
