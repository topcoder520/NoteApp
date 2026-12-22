// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createLegacyContentResolvers } from '../../src/app/legacyContentResolvers.js';

describe('legacy content resolvers', () => {
  it('falls back to direct native import when a local legacy file cannot be read through the bridge', async () => {
    const imports = [];
    const platform = {
      async readFileUri() {
        throw new Error('readFileBase64 failed: File is too large to migrate');
      },
      async importLegacyFile(uri, options) {
        imports.push({ uri, options });
        return {
          sha256: 'a'.repeat(64),
          byteSize: 128,
          relPath: `${options.kind === 'image' ? 'images' : 'files'}/${'a'.repeat(64)}${options.extension}`,
          name: options.name,
          mime: options.mime,
        };
      },
    };
    const resources = {
      async importBlob() {
        throw new Error('Blob import should not be used for this path');
      },
      async registerPreparedFile(options) {
        return { id: 7, ...options };
      },
    };
    const { resolveImage, resolveFile } = createLegacyContentResolvers({
      platform,
      services: { resources },
    });

    await expect(
      resolveImage('file:///legacy/photo.jpg', { alt: 'old' }),
    ).resolves.toEqual({ resourceId: 7 });
    await expect(
      resolveFile('file:///legacy/document.pdf', { name: 'document.pdf' }),
    ).resolves.toEqual({ resourceId: 7, mime: 'application/pdf' });
    expect(imports).toEqual([
      {
        uri: 'file:///legacy/photo.jpg',
        options: { kind: 'image', name: 'photo.jpg', mime: 'image/jpeg', extension: '.jpg' },
      },
      {
        uri: 'file:///legacy/document.pdf',
        options: { kind: 'file', name: 'document.pdf', mime: 'application/pdf', extension: '.pdf' },
      },
    ]);
  });

  it('upgrades legacy HTTP images to HTTPS before downloading', async () => {
    const downloads = [];
    const platform = {
      async downloadImage(url) {
        downloads.push(url);
        return {
          blob: new Blob(['image'], { type: 'image/png' }),
          name: 'legacy.png',
          mime: 'image/png',
        };
      },
    };
    const resources = {
      async importBlob(_blob, metadata) {
        expect(metadata).toMatchObject({
          kind: 'image',
          originalName: 'legacy.png',
          mime: 'image/png',
        });
        return { id: 9 };
      },
    };
    const { resolveImage } = createLegacyContentResolvers({
      platform,
      services: { resources },
    });

    await expect(
      resolveImage('http://example.com/legacy.png', {}),
    ).resolves.toEqual({ resourceId: 9, sourceUrl: 'http://example.com/legacy.png' });
    expect(downloads).toEqual(['https://example.com/legacy.png']);
  });
});
