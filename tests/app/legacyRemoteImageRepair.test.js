// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { repairLegacyRemoteImagesInContent } from '../../src/app/legacyRemoteImageRepair.js';

const codec = { normalizeHtml: (html) => html };

function parse(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content;
}

describe('legacy remote image retry', () => {
  it('imports unresolved HTTP(S) images while preserving their source URLs', async () => {
    const imports = [];
    const content = [
      '<p>text</p>',
      '<img alt="legacy" data-source-url="http://example.com/a.png">',
      '<img data-source-url="https://cdn.example.com/path/b.jpg?x=1">',
      '<img data-resource-id="5" data-source-url="https://cdn.example.com/c.jpg">',
      '<img data-source-url="file:///legacy/local.jpg">',
      '<span class="note-attachment" data-attachment-name="remote.pdf" data-source-url="https://example.com/remote.pdf">remote.pdf</span>',
    ].join('');

    const result = await repairLegacyRemoteImagesInContent(content, {
      codec,
      importRemoteImage: async (options) => {
        imports.push(options);
        return { id: options.name === 'legacy' ? 11 : 12 };
      },
    });

    expect(result).toMatchObject({ changed: true, imported: 2, failed: 0 });
    expect(imports).toEqual([
      { sourceUrl: 'http://example.com/a.png', name: 'legacy' },
      { sourceUrl: 'https://cdn.example.com/path/b.jpg?x=1', name: 'b.jpg' },
    ]);

    const output = parse(result.html);
    const images = Array.from(output.querySelectorAll('img'));
    expect(images[0].getAttribute('data-resource-id')).toBe('11');
    expect(images[0].getAttribute('data-source-url')).toBe('http://example.com/a.png');
    expect(images[1].getAttribute('data-resource-id')).toBe('12');
    expect(images[2].getAttribute('data-resource-id')).toBe('5');
    expect(images[3].hasAttribute('data-resource-id')).toBe(false);
    expect(output.querySelector('.note-attachment').hasAttribute('data-resource-id')).toBe(false);
  });

  it('leaves a remote image unresolved and counts failures', async () => {
    const content = '<img data-source-url="https://example.com/missing.jpg">';
    const result = await repairLegacyRemoteImagesInContent(content, {
      codec,
      importRemoteImage: async () => {
        throw new Error('not an image');
      },
    });

    expect(result).toMatchObject({ changed: false, imported: 0, failed: 1 });
    expect(result.html).toBe(content);
  });
});
