// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { WebResourceStore } from '../../src/platform/web/webResourceStore.js';

describe('WebResourceStore', () => {
  let store;

  beforeEach(() => {
    store = new WebResourceStore();
  });

  it('round-trips bytes and metadata through IndexedDB', async () => {
    const relPath = `images/${Date.now()}-${Math.random()}.png`;
    const bytes = new Uint8Array([9, 8, 7, 6]);
    await store.put(relPath, bytes);
    expect(await store.exists(relPath)).toBe(true);
    expect(Array.from(await store.readBytes(relPath))).toEqual([9, 8, 7, 6]);
    const blob = await store.getBlob(relPath, 'image/png');
    expect(blob.type).toBe('image/png');
    expect(blob.size).toBe(4);
    await store.remove(relPath);
    expect(await store.exists(relPath)).toBe(false);
  });

  it('rejects paths that could escape the resource root', async () => {
    await expect(store.put('../escape.bin', new Uint8Array([1]))).rejects.toThrow();
    await expect(store.put('/absolute.bin', new Uint8Array([1]))).rejects.toThrow();
  });
});
