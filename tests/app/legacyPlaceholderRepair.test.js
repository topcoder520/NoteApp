// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { repairLegacyPlaceholderContent } from '../../src/app/legacyPlaceholderRepair.js';

const codec = { normalizeHtml: (html) => html };

function parse(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content;
}

describe('legacy placeholder repair', () => {
  it('imports local image and attachment placeholders and leaves remote or resolved elements alone', async () => {
    const imports = [];
    const content = [
      '<p>text</p>',
      '<img alt="photo" data-source-url="file:///legacy/photo.jpg">',
      '<img data-source-url="https://example.com/remote.jpg">',
      '<span class="note-attachment" data-attachment-name="old.pdf" data-source-url="file:///legacy/old.pdf">old.pdf</span>',
      '<img data-resource-id="5" data-source-url="file:///legacy/already.png">',
    ].join('');

    const result = await repairLegacyPlaceholderContent(content, {
      codec,
      importLegacyResource: async (options) => {
        imports.push(options);
        return {
          id: options.kind === 'image' ? 11 : 12,
          mime: options.kind === 'image' ? 'image/jpeg' : 'application/pdf',
        };
      },
    });

    expect(result).toMatchObject({ changed: true, imported: 2, failed: 0 });
    expect(imports).toEqual([
      { uri: 'file:///legacy/photo.jpg', kind: 'image', name: 'photo.jpg', mime: '' },
      { uri: 'file:///legacy/old.pdf', kind: 'file', name: 'old.pdf', mime: '' },
    ]);

    const output = parse(result.html);
    const images = Array.from(output.querySelectorAll('img'));
    expect(images[0].getAttribute('data-resource-id')).toBe('11');
    expect(images[0].hasAttribute('data-source-url')).toBe(false);
    expect(images[1].getAttribute('data-source-url')).toBe('https://example.com/remote.jpg');
    expect(images[2].getAttribute('data-resource-id')).toBe('5');
    expect(images[2].getAttribute('data-source-url')).toBe('file:///legacy/already.png');
    const attachment = output.querySelector('.note-attachment');
    expect(attachment.getAttribute('data-resource-id')).toBe('12');
    expect(attachment.getAttribute('data-mime')).toBe('application/pdf');
    expect(attachment.hasAttribute('data-source-url')).toBe(false);
  });

  it('keeps a placeholder and counts it when direct import fails', async () => {
    const content = '<span class="note-attachment" data-attachment-name="missing.pdf" data-source-url="file:///legacy/missing.pdf">missing.pdf</span>';
    const result = await repairLegacyPlaceholderContent(content, {
      codec,
      importLegacyResource: async () => {
        throw new Error('File not found');
      },
    });

    expect(result).toMatchObject({ changed: false, imported: 0, failed: 1 });
    expect(result.html).toBe(content);
  });
});
