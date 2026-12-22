// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CordovaResourceStore } from '../../src/platform/cordova/cordovaResourceStore.js';

function createFileEntry(file) {
  return {
    file(success) {
      success(file);
    },
  };
}

function createDirectory(children) {
  return {
    getDirectory(name, _options, success, error) {
      const child = children[name];
      if (child) success(child);
      else error?.({ code: 1, message: 'Not found' });
    },
    getFile(name, _options, success, error) {
      const child = children[name];
      if (child) success(child);
      else error?.({ code: 1, message: 'Not found' });
    },
  };
}

function createListingDirectory(name, children) {
  let delivered = false;
  return {
    name,
    isFile: false,
    isDirectory: true,
    createReader() {
      return {
        readEntries(success) {
          if (delivered) {
            success([]);
            return;
          }
          delivered = true;
          success(children);
        },
      };
    },
  };
}

function listingFile(name) {
  return { name, isFile: true, isDirectory: false };
}

describe('CordovaResourceStore', () => {
  beforeEach(() => {
    window.cordova = {
      file: {
        dataDirectory: 'file:///data/user/0/test/files/',
      },
    };
  });

  afterEach(() => {
    delete window.cordova;
    delete window.resolveLocalFileSystemURL;
    delete URL.createObjectURL;
  });

  it('rebuilds a real blob with the resource mime for object urls', async () => {
    const originalFile = new File([new Uint8Array([1, 2, 3])], 'pixel.png', {
      type: 'image/jpeg',
    });
    const fileEntry = createFileEntry(originalFile);
    const resourcesRoot = createDirectory({
      images: createDirectory({ 'pixel.png': fileEntry }),
    });
    const dataRoot = createDirectory({ resources: resourcesRoot });
    window.resolveLocalFileSystemURL = vi.fn((_url, success) => success(dataRoot));
    const createObjectURL = vi.fn(() => 'blob:test');
    URL.createObjectURL = createObjectURL;

    const store = await CordovaResourceStore.open();
    const url = await store.createObjectUrl('images/pixel.png', 'image/png');

    expect(url).toBe('blob:test');
    const blob = createObjectURL.mock.calls[0][0];
    expect(blob).toBeInstanceOf(Blob);
    expect(blob).not.toBe(originalFile);
    expect(blob.type).toBe('image/png');
    expect(Array.from(new Uint8Array(await blob.arrayBuffer()))).toEqual([1, 2, 3]);
  });

  it('lists nested files relative to the resource root', async () => {
    const root = createListingDirectory('resources', [
      createListingDirectory('images', [listingFile('pixel.png')]),
      createListingDirectory('files', [listingFile('doc.pdf')]),
    ]);
    const store = new CordovaResourceStore(root);

    expect((await store.listPaths()).sort()).toEqual(['files/doc.pdf', 'images/pixel.png']);
  });
});
