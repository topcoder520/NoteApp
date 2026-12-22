// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/platform/cordova/cordovaTempFiles.js', () => ({
  writeTempFile: vi.fn(async (name) => `/cache/${name}`),
  removeTempFile: vi.fn(async () => {}),
}));
vi.mock('@/plugin/file.js', () => ({
  saveFileToDownloads: vi.fn(async (name) => ({ name, via: 'mediaStore' })),
}));

import { removeTempFile, writeTempFile } from '@/platform/cordova/cordovaTempFiles.js';
import { saveFileToDownloads } from '@/plugin/file.js';
import {
  exportNoteText,
  htmlToExportText,
  safeExportBaseName,
} from '../../src/app/noteTextExport.js';

describe('note text export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps block breaks, task checkboxes, images and table cells in plain text', () => {
    const text = htmlToExportText(`
      <h2>标题</h2>
      <p>第一行<br>第二行</p>
      <ul data-type="taskList">
        <li data-type="taskItem" data-checked="true">
          <label><input type="checkbox" checked="checked"><span></span></label>
          <div><p>任务</p></div>
        </li>
        <li><p>普通项</p></li>
      </ul>
      <p><img data-resource-id="1" alt="图"></p>
      <table><tbody><tr><td>A</td><td>B</td></tr></tbody></table>
      <script>window.x = 1</script>
    `);

    expect(text).toContain('标题\n第一行\n第二行');
    expect(text).toContain('- [x]');
    expect(text).toContain('任务');
    expect(text).toContain('- 普通项');
    expect(text).toContain('[图片: 图]');
    expect(text).toContain('A\tB');
    expect(text).not.toContain('<');
    expect(text).not.toContain('window.x');
    expect(safeExportBaseName('  a/b:c  ')).toBe('a_b_c');
  });

  it('writes a UTF-8 text file, saves it to Downloads and cleans the temp file', async () => {
    const now = new Date(2026, 11, 22, 22, 0, 0, 123).getTime();
    await exportNoteText({
      html: '<p>一</p><p>二</p>',
      title: '测试/标题',
      now,
    });

    const [name, bytes, mime] = writeTempFile.mock.calls[0];
    expect(name).toBe('测试_标题-20261222-220000123.txt');
    expect(mime).toBe('text/plain');
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toBe('一\n二');
    expect(saveFileToDownloads).toHaveBeenCalledWith(
      `/cache/${name}`,
      name,
      'text/plain',
    );
    expect(removeTempFile).toHaveBeenCalledWith(name);
  });
});
