import { generateHTML, generateJSON, generateText } from '@tiptap/core';
import { createContentExtensions } from './extensions/index.js';

/**
 * Runs HTML through the same ProseMirror schema used by the editor. This is
 * the canonical normalizer for imported/migrated content; it intentionally
 * does not need an editor view.
 */
export function createContentCodec(options = {}) {
  const extensions = createContentExtensions(options);

  return {
    parseHtml(html) {
      return generateJSON(String(html ?? ''), extensions);
    },
    normalizeHtml(html) {
      if (!html) return '';
      return generateHTML(generateJSON(String(html), extensions), extensions);
    },
    htmlToText(html) {
      if (!html) return '';
      return generateText(generateJSON(String(html), extensions), extensions).trim();
    },
  };
}
