// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  sanitizeContentFragment,
  sanitizeContentHtml,
} from '../../../src/core/content/sanitize.js';

describe('content sanitizer', () => {
  it('removes scripts and event handlers while preserving safe rich content', () => {
    const html = sanitizeContentHtml(`
      <p onclick="alert(1)"><strong>safe</strong><script>alert(2)</script></p>
      <img data-resource-id="12" alt="图片">
      <a href="https://example.com/a" target="_blank">link</a>
      <a href="appnote:Id=42">内部引用</a>
      <a href="javascript:alert(1)">bad</a>
      <span style="color: #C4927A">color</span>
      <mark data-color="#8B9E8B" style="background-color: #8B9E8B">mark</mark>
    `);

    expect(html).toContain('<strong>safe</strong>');
    expect(html).toContain('data-resource-id="12"');
    expect(html).toContain('https://example.com/a');
    expect(html).toContain('appnote:Id=42');
    expect(html).toContain('color: #C4927A');
    expect(html).toContain('data-color="#8B9E8B"');
    expect(html).not.toContain('script');
    expect(html).not.toContain('onclick');
    expect(html).not.toContain('javascript:');
  });

  it('preserves Tiptap task-list markup, including checkbox state', () => {
    const html = sanitizeContentHtml(`
      <ul data-type="taskList">
        <li data-type="taskItem" data-checked="true">
          <label><input type="checkbox" checked="checked"><span></span></label>
          <div><p>done</p></div>
        </li>
      </ul>
    `);
    expect(html).toContain('data-type="taskList"');
    expect(html).toContain('data-type="taskItem"');
    expect(html).toContain('data-checked="true"');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('checked');
    expect(html).toContain('done');
  });

  it('sanitizes directly into a DOM fragment for reader rendering', () => {
    const fragment = sanitizeContentFragment(`
      <p><strong>safe</strong><script>alert(1)</script></p>
      <img data-resource-id="12" alt="pic" onerror="alert(2)">
      <a href="javascript:alert(1)">bad</a>
    `);

    expect(fragment).toBeInstanceOf(DocumentFragment);
    const container = document.createElement('div');
    container.appendChild(fragment);
    expect(container.querySelector('strong').textContent).toBe('safe');
    expect(container.querySelector('img').getAttribute('data-resource-id')).toBe('12');
    expect(container.querySelector('img').getAttribute('onerror')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('a').getAttribute('href')).toBeNull();
  });
});
