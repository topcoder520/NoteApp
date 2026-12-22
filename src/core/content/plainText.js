const BLOCK_TAGS =
  /<\/?(?:p|div|br|li|ul|ol|h[1-6]|blockquote|tr|td|th|table|section|article|pre)[^>]*>/gi;

const NAMED_ENTITIES = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

/**
 * Lightweight fallback used until the editor/content codec supplies a
 * canonical plain-text representation. It is deliberately dependency-free so
 * it can run in the data layer and in Node tests.
 */
export function htmlToPlainText(html) {
  if (!html) return '';
  let text = String(html)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(?:script|style)[^>]*>[\s\S]*?<\/(?:script|style)>/gi, ' ')
    .replace(BLOCK_TAGS, ' ')
    .replace(/<[^>]+>/g, ' ');
  for (const [entity, character] of Object.entries(NAMED_ENTITIES)) {
    text = text.replaceAll(entity, character);
  }
  text = text.replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)));
  text = text.replace(/&#x([0-9a-f]+);/gi, (_match, code) =>
    String.fromCodePoint(parseInt(code, 16)),
  );
  return text.replace(/\s+/g, ' ').trim();
}

export function deriveTitle(plainText, maxLength = 50) {
  const normalized = String(plainText ?? '').replace(/\s+/g, ' ').trim();
  return normalized.length > maxLength ? normalized.slice(0, maxLength) : normalized;
}

/**
 * Some valid notes contain no text at all (for example an image-only note or
 * an empty checklist). Treat known embedded-content nodes as meaningful while
 * still rejecting an empty paragraph such as "<p></p>".
 */
export function hasMeaningfulContent(html) {
  if (htmlToPlainText(html)) return true;
  return /<(?:img|hr|input|video|audio|table)\b|data-resource-id\s*=/i.test(String(html ?? ''));
}
