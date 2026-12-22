import { Node, mergeAttributes } from '@tiptap/core';

function imageSource(element) {
  return element.getAttribute('data-source-url') || element.getAttribute('src') || null;
}

/**
 * Image node backed by a resource row. The stored HTML deliberately contains
 * no runtime URL; views resolve data-resource-id to a temporary blob URL.
 */
export const ResourceImageNode = Node.create({
  name: 'resourceImage',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      resourceId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-resource-id') || null,
        renderHTML: (attributes) =>
          attributes.resourceId ? { 'data-resource-id': String(attributes.resourceId) } : {},
      },
      sourceUrl: {
        default: null,
        parseHTML: imageSource,
        renderHTML: (attributes) =>
          attributes.sourceUrl ? { 'data-source-url': attributes.sourceUrl } : {},
      },
      alt: {
        default: '',
        parseHTML: (element) => element.getAttribute('alt') || '',
        renderHTML: (attributes) => (attributes.alt ? { alt: attributes.alt } : {}),
      },
      title: {
        default: null,
        parseHTML: (element) => element.getAttribute('title') || null,
        renderHTML: (attributes) => (attributes.title ? { title: attributes.title } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'img' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'img',
      mergeAttributes({ class: 'note-resource-image' }, HTMLAttributes),
    ];
  },

  renderText() {
    return '[图片]';
  },
});
