import createDOMPurify from 'dompurify';

const purifier =
  typeof createDOMPurify.sanitize === 'function'
    ? createDOMPurify
    : createDOMPurify(window);

const ALLOWED_TAGS = [
  'p',
  'br',
  'div',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'sub',
  'sup',
  'mark',
  'a',
  'img',
  'ul',
  'ol',
  'li',
  'label',
  'input',
  'blockquote',
  'pre',
  'code',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'colgroup',
  'col',
];

const ALLOWED_ATTR = [
  'href',
  'target',
  'rel',
  'src',
  'alt',
  'title',
  'style',
  'class',
  'type',
  'checked',
  'start',
  'colspan',
  'rowspan',
  'width',
  'height',
  'data-resource-id',
  'data-source-url',
  'data-attachment-name',
  'data-mime',
  'data-type',
  'data-checked',
  'data-color',
  'data-colwidth',
];

const ALLOWED_URI_REGEXP =
  /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|appnote):|[^a-z]|[a-z+.-]+(?:[^a-z+.:-]|$))/i;

const CONFIG = {
  ALLOWED_TAGS,
  ALLOWED_ATTR,
  ALLOWED_URI_REGEXP,
  FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'meta', 'link', 'base', 'svg', 'math'],
  KEEP_CONTENT: true,
};

/**
 * Sanitizes user-authored/imported HTML before it is rendered or persisted.
 * Tiptap's own schema is still the final authority for editor content.
 */
export function sanitizeContentHtml(html) {
  if (!html) return '';
  return purifier.sanitize(String(html), CONFIG);
}

/**
 * Sanitizes HTML directly into an inert DOM fragment. The reader can append
 * this fragment without serializing to a string and parsing it a second time,
 * which matters for very long notes.
 */
export function sanitizeContentFragment(html) {
  if (!html) return document.createDocumentFragment();
  return purifier.sanitize(String(html), {
    ...CONFIG,
    RETURN_DOM_FRAGMENT: true,
  });
}
