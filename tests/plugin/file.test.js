// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fileOpener, fileSharer, saveFileToDownloads } from '../../src/plugin/file.js';

describe('reader attachment native actions', () => {
  afterEach(() => {
    delete window.NoteNative;
  });

  it('opens and shares files with the native chooser', async () => {
    const openFile = vi.fn((_options, success) => success());
    const shareFile = vi.fn((_options, success) => success());
    window.NoteNative = { openFile, shareFile };

    await fileOpener('file:///data/resources/files/a.pdf', 'application/pdf');
    await fileSharer('file:///data/resources/files/a.pdf', 'application/pdf');

    expect(openFile).toHaveBeenCalledWith(
      { uri: 'file:///data/resources/files/a.pdf', mime: 'application/pdf', title: '选择应用打开' },
      expect.any(Function),
      expect.any(Function),
    );
    expect(shareFile).toHaveBeenCalledWith(
      { uri: 'file:///data/resources/files/a.pdf', mime: 'application/pdf', title: '分享附件' },
      expect.any(Function),
      expect.any(Function),
    );

    openFile.mockClear();
    shareFile.mockClear();
    await fileOpener('file:///data/resources/files/a.pdf', 'application/pdf', 'report.pdf');
    await fileSharer('file:///data/resources/files/a.pdf', 'application/pdf', 'report.pdf');

    expect(openFile).toHaveBeenCalledWith(
      {
        uri: 'file:///data/resources/files/a.pdf',
        mime: 'application/pdf',
        title: '选择应用打开',
        displayName: 'report.pdf',
      },
      expect.any(Function),
      expect.any(Function),
    );
    expect(shareFile).toHaveBeenCalledWith(
      {
        uri: 'file:///data/resources/files/a.pdf',
        mime: 'application/pdf',
        title: '分享附件',
        displayName: 'report.pdf',
      },
      expect.any(Function),
      expect.any(Function),
    );
  });

  it('saves attachments to Downloads through MediaStore on Android 10+', async () => {
    const saveFileToMediaStore = vi.fn((options, success) => success({
      uri: 'content://media/1',
      name: options.name,
      relativePath: 'Download/NoteApp',
    }));
    window.NoteNative = { saveFileToMediaStore };

    const result = await saveFileToDownloads(
      'file:///data/resources/files/a.pdf',
      'report.pdf',
      'application/pdf',
    );

    expect(saveFileToMediaStore).toHaveBeenCalledWith(
      {
        sourcePath: 'file:///data/resources/files/a.pdf',
        name: 'report.pdf',
        mime: 'application/pdf',
        kind: 'download',
      },
      expect.any(Function),
      expect.any(Function),
    );
    expect(result).toMatchObject({ via: 'mediaStore', relativePath: 'Download/NoteApp' });
  });

  it('falls back to the document picker on older Android versions', async () => {
    const saveFileToMediaStore = vi.fn((_options, _success, error) => {
      error('MEDIASTORE_UNSUPPORTED: Android 10+ required');
    });
    const exportFile = vi.fn((_options, success) => success({
      name: 'report.pdf',
      size: 123,
    }));
    window.NoteNative = { saveFileToMediaStore, exportFile };

    const result = await saveFileToDownloads(
      'file:///data/resources/files/a.pdf',
      'report.pdf',
      'application/pdf',
    );

    expect(exportFile).toHaveBeenCalledWith(
      {
        sourcePath: 'file:///data/resources/files/a.pdf',
        name: 'report.pdf',
        mime: 'application/pdf',
      },
      expect.any(Function),
      expect.any(Function),
    );
    expect(result).toMatchObject({ via: 'documentPicker', name: 'report.pdf' });
  });
});
