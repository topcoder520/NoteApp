// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { convertLegacyHtml } from '../../../src/core/content/legacyHtml.js';
import { createContentCodec } from '../../../src/core/content/codec.js';

describe('legacy rich-text conversion', () => {
  it('converts old checklist, note link, attachment, image, and style markup', async () => {
    const html = `
      <p>Hello <font color="#C4927A">colored</font></p>
      <div class="checkdiv checkdivChecked">
        <input type="checkbox" class="checkbox" checked>
        <span>finished task</span>
      </div>
      <div class="appUrl" data-Id="42">note reference</div>
      <div class="uploadfile" data-path="/tmp/report.pdf">report.pdf</div>
      <div class="photobox"><img src="/tmp/photo.jpg" alt="photo"></div>
      <span style="background-color: #8B9E8B; color: #C4927A;">highlighted</span>
      <script>alert(1)</script>
    `;

    const result = await convertLegacyHtml(html, {
      resolveImage: async (src) =>
        src.includes('photo') ? { resourceId: '7' } : null,
      resolveFile: async (path) => ({
        resourceId: path.endsWith('.pdf') ? '8' : null,
        mime: 'application/pdf',
      }),
    });

    expect(result.resourceIds.sort()).toEqual(['7', '8']);
    expect(result.html).toContain('data-type="taskList"');
    expect(result.html).toContain('data-checked="true"');
    expect(result.html).toContain('finished task');
    expect(result.html).toContain('href="appnote:Id=42"');
    expect(result.html).toContain('data-attachment-name="report.pdf"');
    expect(result.html).toContain('data-resource-id="8"');
    expect(result.html).toContain('data-resource-id="7"');
    expect(result.html).toContain('alt="photo"');
    expect(result.html).not.toContain('src="/tmp/photo.jpg"');
    expect(result.html).not.toContain('<script');
    expect(result.html).not.toContain('onclick');
    expect(result.html).toMatch(/<span style="color:\s*rgb|#C4927A/i);
    expect(result.html).toMatch(/data-color="(?:#8B9E8B|rgb\(139, 158, 139\))"/);

    // The converted markup must survive the same editor schema the app uses.
    const normalized = createContentCodec().normalizeHtml(result.html);
    expect(normalized).toContain('data-type="taskList"');
    expect(normalized).toContain('data-checked="true"');
    expect(normalized).toContain('data-resource-id="7"');
    expect(normalized).toContain('data-resource-id="8"');
    expect(normalized).toContain('href="appnote:Id=42"');
  });

  it('keeps unresolved local/remote images as metadata instead of active src urls', async () => {
    const result = await convertLegacyHtml(
      '<img src="/missing.png"><img src="https://example.com/a.png">',
      { resolveImage: async () => null },
    );
    expect(result.html).not.toMatch(/<img[^>]+src=/);
    expect(result.html).toContain('data-source-url="/missing.png"');
    expect(result.html).toContain('data-source-url="https://example.com/a.png"');
    expect(result.resourceIds).toEqual([]);
  });
});
