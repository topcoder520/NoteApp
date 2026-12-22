import { VueNodeViewRenderer } from '@tiptap/vue-3';
import ResourceImageView from '@/components/editor/ResourceImageView.vue';
import { ResourceImageNode } from './resourceImage.js';

export const ResourceImageWithView = ResourceImageNode.extend({
  addNodeView() {
    return VueNodeViewRenderer(ResourceImageView);
  },
});
