// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { dataUrlToBlob } from '../../../src/core/content/dataUrl.js';

describe('pasted media helpers', () => {
  it('decodes base64 and percent-encoded data urls', async () => {
    const base64Blob = dataUrlToBlob('data:image/png;base64,AAEC');
    expect(base64Blob.type).toBe('image/png');
    expect(Array.from(new Uint8Array(await base64Blob.arrayBuffer()))).toEqual([0, 1, 2]);

    const textBlob = dataUrlToBlob('data:text/plain;charset=utf-8,hi%20there');
    expect(textBlob.type).toBe('text/plain');
    expect(await textBlob.text()).toBe('hi there');
  });

  it('rejects malformed data urls', () => {
    expect(() => dataUrlToBlob('not-a-data-url')).toThrow();
  });
});
