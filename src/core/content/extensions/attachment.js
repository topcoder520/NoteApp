import { Node, mergeAttributes } from '@tiptap/core';

/**
 * Inline file attachment. Display text is stored in HTML so the note remains
 * readable without loading the file; the actual bytes live in the resource table.
 */
export const AttachmentNode = Node.create({
  name: 'attachment',
  inline: true,
  group: 'inline',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      resourceId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-resource-id') || null,
        renderHTML: (attributes) =>
          attributes.resourceId ? { 'data-resource-id': String(attributes.resourceId) } : {},
      },
      fileName: {
        default: '',
        parseHTML: (element) =>
          element.getAttribute('data-attachment-name') || element.textContent || '',
        renderHTML: (attributes) => ({
          'data-attachment-name': attributes.fileName || '',
        }),
      },
      mime: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-mime') || null,
        renderHTML: (attributes) =>
          attributes.mime ? { 'data-mime': attributes.mime } : {},
      },
      sourceUrl: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-source-url') || null,
        renderHTML: (attributes) =>
          attributes.sourceUrl ? { 'data-source-url': attributes.sourceUrl } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-attachment-name]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes({ class: 'note-attachment' }, HTMLAttributes),
      node.attrs.fileName || '附件',
    ];
  },

  renderText({ node }) {
    return node.attrs.fileName || '附件';
  },
});
