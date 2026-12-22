import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cancelNativeOperation,
  getNativeOperationProgress,
} from '../../src/app/operationProgress.js';

afterEach(() => {
  delete window.NoteNative;
});

describe('native operation progress bridge', () => {
  it('reads snapshots and sends cancellation through the native bridge', async () => {
    window.NoteNative = {
      getOperationProgress: vi.fn((success) => success({
        active: true,
        label: '正在生成备份',
        completed: 3,
        total: 10,
        cancelable: true,
      })),
      cancelOperation: vi.fn((success) => success({ cancelled: true })),
    };

    await expect(getNativeOperationProgress()).resolves.toMatchObject({
      active: true,
      completed: 3,
      total: 10,
      cancelable: true,
    });
    await expect(cancelNativeOperation()).resolves.toEqual({ cancelled: true });
    expect(window.NoteNative.cancelOperation).toHaveBeenCalledTimes(1);
  });

  it('reports no active operation when the bridge is unavailable or fails', async () => {
    await expect(getNativeOperationProgress()).resolves.toEqual({ active: false });
    await expect(cancelNativeOperation()).resolves.toEqual({ cancelled: false });

    window.NoteNative = {
      getOperationProgress: vi.fn((_success, error) => error(new Error('unavailable'))),
      cancelOperation: vi.fn((_success, error) => error(new Error('unavailable'))),
    };
    await expect(getNativeOperationProgress()).resolves.toEqual({ active: false });
    await expect(cancelNativeOperation()).resolves.toEqual({ cancelled: false });
  });
});
