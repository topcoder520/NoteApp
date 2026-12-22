import { describe, expect, it } from 'vitest';
import { getMIMEType } from '../../src/util/path.js';

describe('legacy MIME mapping', () => {
  it('maps image extensions independently and case-insensitively', () => {
    expect(getMIMEType('.png')).toBe('image/png');
    expect(getMIMEType('.JPG')).toBe('image/jpeg');
    expect(getMIMEType('.gif')).toBe('image/gif');
    expect(getMIMEType('.webp')).toBe('image/webp');
    expect(getMIMEType('.svg')).toBe('image/svg+xml');
  });

  it('maps document and archive extensions correctly', () => {
    expect(getMIMEType('.pdf')).toBe('application/pdf');
    expect(getMIMEType('.docx')).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    expect(getMIMEType('.epub')).toBe('application/epub+zip');
    expect(getMIMEType('.equb')).toBe('application/epub+zip');
    expect(getMIMEType('.unknown')).toBe('application/octet-stream');
  });
});
