<template>
  <NodeViewWrapper as="div" class="note-image-node" :class="{ selected }" contenteditable="false">
    <img
      v-if="displaySrc"
      :src="displaySrc"
      :alt="node.attrs.alt || '图片'"
      :title="node.attrs.title || undefined"
      draggable="true"
    />
    <div v-else class="note-image-placeholder">
      <span class="note-image-placeholder-mark">▧</span>
      <span>{{ status === 'missing' ? '图片未导入或已丢失' : '正在加载图片…' }}</span>
      <span v-if="node.attrs.sourceUrl" class="note-image-source">
        {{ truncate(node.attrs.sourceUrl) }}
      </span>
    </div>
  </NodeViewWrapper>
</template>

<script setup>
import { onBeforeUnmount, ref, watch } from 'vue';
import { NodeViewWrapper } from '@tiptap/vue-3';
import { getServices } from '@/app/context.js';

const props = defineProps({
  node: { type: Object, required: true },
  selected: { type: Boolean, default: false },
});

const displaySrc = ref('');
const status = ref('loading');
let requestId = 0;
let currentObjectUrl = null;

function releaseObjectUrl() {
  if (currentObjectUrl && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(currentObjectUrl);
  }
  currentObjectUrl = null;
}

function truncate(value, length = 60) {
  const text = String(value || '');
  return text.length > length ? `${text.slice(0, length)}…` : text;
}

async function resolveImage() {
  const resourceId = props.node.attrs.resourceId;
  const request = ++requestId;
  releaseObjectUrl();
  displaySrc.value = '';
  if (!resourceId) {
    status.value = 'missing';
    return;
  }
  status.value = 'loading';
  try {
    const url = await getServices().resources.createObjectUrl(resourceId);
    if (request !== requestId) {
      if (url && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
      return;
    }
    currentObjectUrl = url;
    displaySrc.value = url;
    status.value = 'ready';
  } catch (error) {
    console.warn('Resource image failed to load', resourceId, error);
    if (request === requestId) status.value = 'missing';
  }
}

watch(() => props.node.attrs.resourceId, resolveImage, { immediate: true });
onBeforeUnmount(() => {
  requestId += 1;
  releaseObjectUrl();
});
</script>

<style lang="less" scoped>
.note-image-node {
  display: block;
  margin: 10px 0;
  outline: none;

  &.selected {
    box-shadow: 0 0 0 2px var(--accent);
    border-radius: var(--radius-input);
  }

  img {
    display: block;
    max-width: 100%;
    height: auto;
    border-radius: var(--radius-input);
  }
}

.note-image-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 88px;
  padding: 12px;
  border: 1px dashed var(--border-input);
  border-radius: var(--radius-input);
  background: var(--bg-page);
  color: var(--text-muted);
  font-size: 13px;
  text-align: center;
}

.note-image-placeholder-mark {
  font-size: 22px;
  opacity: 0.65;
}

.note-image-source {
  max-width: 100%;
  overflow-wrap: anywhere;
  font-size: 11px;
}
</style>
