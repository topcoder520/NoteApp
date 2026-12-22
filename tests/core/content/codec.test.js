// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createContentCodec } from '../../../src/core/content/codec.js';

describe('Tiptap content codec', () => {
  const codec = createContentCodec();

  it('round-trips custom resource nodes and legacy-safe markup', () => {
    const html = `
      <p>Hello <span style="color: #C4927A">color</span></p>
      <img data-resource-id="7" alt="photo">
      <p><span class="note-attachment" data-resource-id="8" data-attachment-name="report.pdf" data-mime="application/pdf">report.pdf</span></p>
      <ul data-type="taskList">
        <li data-type="taskItem" data-checked="true">
          <label><input type="checkbox" checked="checked"><span></span></label>
          <div><p>done</p></div>
        </li>
      </ul>
      <p><a href="appnote:Id=42">note reference</a></p>
    `;
    const normalized = codec.normalizeHtml(html);

    expect(normalized).toContain('data-resource-id="7"');
    expect(normalized).not.toMatch(/<img[^>]+src=/);
    expect(normalized).toContain('data-attachment-name="report.pdf"');
    expect(normalized).toContain('data-resource-id="8"');
    expect(normalized).toContain('data-type="taskList"');
    expect(normalized).toContain('data-checked="true"');
    expect(normalized).toContain('appnote:Id=42');
    expect(normalized).toContain('color');
    expect(codec.htmlToText(html)).toContain('Hello');
    expect(codec.htmlToText(html)).toContain('report.pdf');
  });

  it('drops unsupported script/event content', () => {
    const normalized = codec.normalizeHtml(
      '<p>ok</p><script>alert(1)</script><img data-resource-id="1" onerror="alert(2)">',
    );
    expect(normalized).toContain('ok');
    expect(normalized).not.toContain('script');
    expect(normalized).not.toContain('onerror');
  });
});
