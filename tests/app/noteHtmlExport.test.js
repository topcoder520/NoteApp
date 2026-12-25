// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/platform/cordova/cordovaTempFiles.js', () => ({
  writeTempFile: vi.fn(async (name) => `/cache/${name}`),
  removeTempFile: vi.fn(async () => {}),
}));
vi.mock('@/plugin/file.js', () => ({
  saveFileToDownloads: vi.fn(async (_path, name) => ({ name, via: 'mediaStore' })),
}));

import { removeTempFile, writeTempFile } from '@/platform/cordova/cordovaTempFiles.js';
import { saveFileToDownloads } from '@/plugin/file.js';
import { buildNoteHtml, exportNoteHtml } from '../../src/app/noteHtmlExport.js';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

function imageResources() {
  return {
    getResource: vi.fn(async (id) => (String(id) === '1' ? { mime: 'image/png' } : null)),
    readBytes: vi.fn(async (id) => {
      if (String(id) === '1') return PNG_BYTES;
      throw new Error('missing');
    }),
  };
}

describe('note HTML export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('builds a sanitized standalone document with embedded images and static task state', async () => {
    const html = await buildNoteHtml({
      html: `
        <h2>小节</h2>
        <p>正文 &amp; <a href="https://example.com">外部链接</a></p>
        <ul data-type="taskList">
          <li data-type="taskItem" data-checked="true">
            <label><input type="checkbox"><span></span></label>
            <div><p>已完成任务</p></div>
          </li>
        </ul>
        <p><img data-resource-id="1" alt="图片" loading="lazy"></p>
        <p><img data-resource-id="2" alt="丢失图片"></p>
        <script>window.bad = true</script>
        <a href="appnote:Id=9">内部笔记</a>
      `,
      title: '测试 & 标题',
      createTime: '2026年12月25日 17:00',
      now: new Date(2026, 11, 25, 17, 39, 0, 0).getTime(),
      resources: imageResources(),
    });
    const document = new DOMParser().parseFromString(html, 'text/html');

    expect(html).toContain('<!doctype html>');
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<title>测试 &amp; 标题</title>');
    expect(html).toContain('<h1>测试 &amp; 标题</h1>');
    expect(html).toContain('2026年12月25日 17:00');
    expect(html).toContain('导出于 2026-12-25 17:39');
    expect(html).toContain('<style>');
    expect(document.querySelector('script')).toBeNull();
    expect(document.querySelector('img[data-resource-id="1"]').getAttribute('src'))
      .toBe('data:image/png;base64,iVBORw==');
    expect(document.querySelector('img[data-resource-id="2"]').hasAttribute('src')).toBe(false);
    expect(document.querySelector('img[data-resource-id="2"]').getAttribute('data-resource-missing'))
      .toBe('true');
    const checkbox = document.querySelector('input[type="checkbox"]');
    expect(checkbox.hasAttribute('checked')).toBe(true);
    expect(checkbox.hasAttribute('disabled')).toBe(true);
    const external = document.querySelector('a[href="https://example.com"]');
    expect(external.getAttribute('target')).toBe('_blank');
    expect(external.getAttribute('rel')).toBe('noopener noreferrer');
    expect(document.querySelector('a[href="appnote:Id=9"]')).not.toBeNull();
  });

  it('writes a UTF-8 HTML file to Downloads and removes the temporary file', async () => {
    await exportNoteHtml({
      html: '<p>内容</p>',
      title: '导出/标题',
      now: new Date(2026, 11, 22, 22, 0, 0, 123).getTime(),
      resources: imageResources(),
    });

    const [name, bytes, mime] = writeTempFile.mock.calls[0];
    expect(name).toBe('导出_标题-20261222-220000123.html');
    expect(mime).toBe('text/html');
    const decoded = new TextDecoder().decode(bytes);
    expect(decoded).toContain('<!doctype html>');
    expect(decoded).toContain('<p>内容</p>');
    expect(saveFileToDownloads).toHaveBeenCalledWith(`/cache/${name}`, name, 'text/html');
    expect(removeTempFile).toHaveBeenCalledWith(name);
  });

  it('rejects content with nothing to export', async () => {
    await expect(buildNoteHtml({ html: '<p></p>' })).rejects.toThrow('没有可导出的内容');
  });
});
