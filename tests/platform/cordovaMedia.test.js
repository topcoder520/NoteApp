// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  downloadCordovaImage,
  pickCordovaFile,
  pickCordovaImage,
} from '../../src/platform/cordova/cordovaMedia.js';

async function blobText(blob) {
  return new TextDecoder().decode(await blob.arrayBuffer());
}

describe('Cordova native media adapters', () => {
  afterEach(() => {
    delete window.NoteNative;
  });

  it('picks gallery images through SAF and reads the selected content', async () => {
    const calls = [];
    window.NoteNative = {
      pickFiles(options, success) {
        calls.push(options);
        success({
          files: [{ uri: 'content://provider/photo', name: 'photo.png', mime: 'image/png' }],
        });
      },
      readFileBase64(uri, success) {
        calls.push(uri);
        success({ base64: btoa('image-bytes'), name: 'photo.png', mime: 'image/png' });
      },
    };

    const media = await pickCordovaImage({ source: 'gallery' });

    expect(media.name).toBe('photo.png');
    expect(media.mime).toBe('image/png');
    expect(await blobText(media.blob)).toBe('image-bytes');
    expect(calls[0]).toMatchObject({ mimeTypes: ['image/*'], allowMultiple: false });
  });

  it('returns null when the SAF picker is cancelled', async () => {
    window.NoteNative = {
      pickFiles(_options, success) {
        success({ files: [] });
      },
    };
    await expect(pickCordovaFile()).resolves.toBeNull();
  });

  it('downloads images through the native HTTPS bridge and rejects cleartext urls', async () => {
    window.NoteNative = {
      downloadFile(url, success) {
        expect(url).toBe('https://example.com/photo.jpg');
        success({ base64: btoa('downloaded'), name: 'photo.jpg', mime: 'image/jpeg' });
      },
    };

    const media = await downloadCordovaImage('https://example.com/photo.jpg');
    expect(media.name).toBe('photo.jpg');
    expect(media.mime).toBe('image/jpeg');
    expect(await blobText(media.blob)).toBe('downloaded');
    await expect(downloadCordovaImage('http://example.com/photo.jpg')).rejects.toThrow(
      '仅支持 HTTPS',
    );
  });
});
