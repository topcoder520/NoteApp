<template>
  <div ref="root" class="note-reader" @click="onClick"></div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { getServices } from '@/app/context.js';
import { sanitizeContentFragment } from '@/core/content/sanitize.js';

const props = defineProps({
  content: { type: String, default: '' },
});

const emit = defineEmits(['change', 'open-note', 'open-external', 'open-attachment', 'open-image']);

const root = ref(null);
const objectUrls = new Map();
let renderToken = 0;

function releaseObjectUrls() {
  for (const url of objectUrls.values()) {
    if (url && url.startsWith('blob:') && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  }
  objectUrls.clear();
}

async function resourceUrl(resourceId) {
  if (objectUrls.has(resourceId)) return objectUrls.get(resourceId);
  const url = await getServices().resources.createObjectUrl(resourceId);
  objectUrls.set(resourceId, url);
  return url;
}

function normalizeTaskItems(container) {
  for (const input of container.querySelectorAll('li[data-type="taskItem"] input[type="checkbox"]')) {
    const item = input.closest('li[data-type="taskItem"]');
    const checked = item?.getAttribute('data-checked') === 'true';
    input.checked = checked;
    if (checked) input.setAttribute('checked', 'checked');
    else input.removeAttribute('checked');
  }
}

async function resolveImages(container, token) {
  const images = Array.from(container.querySelectorAll('img'));
  await Promise.all(
    images.map(async (image) => {
      const resourceId = image.getAttribute('data-resource-id');
      if (!resourceId) {
        image.removeAttribute('src');
        image.setAttribute('data-resource-missing', 'true');
        image.setAttribute('alt', image.getAttribute('alt') || '图片未导入或已丢失');
        return;
      }
      try {
        const url = await resourceUrl(resourceId);
        if (token !== renderToken || !image.parentNode) return;
        image.setAttribute('src', url);
        image.setAttribute('loading', 'lazy');
        image.removeAttribute('data-resource-missing');
      } catch (error) {
        console.warn('Note resource image failed to load', resourceId, error);
        if (token !== renderToken) return;
        image.removeAttribute('src');
        image.setAttribute('data-resource-missing', 'true');
        image.setAttribute('alt', image.getAttribute('alt') || '图片未导入或已丢失');
      }
    }),
  );
}

async function renderContent(html) {
  const container = root.value;
  if (!container) return;
  const token = ++renderToken;
  releaseObjectUrls();
  container.replaceChildren(sanitizeContentFragment(html));
  normalizeTaskItems(container);
  await resolveImages(container, token);
}

function serializeForStorage() {
  const container = root.value;
  if (!container) return '';
  const clone = container.cloneNode(true);
  for (const image of clone.querySelectorAll('img')) {
    if (image.hasAttribute('data-resource-id')) image.removeAttribute('src');
    image.removeAttribute('data-resource-missing');
    image.removeAttribute('loading');
  }
  return clone.innerHTML;
}

function onTaskCheckboxClick(input) {
  const item = input.closest('li[data-type="taskItem"]');
  if (!item) return;
  const nextChecked = item.getAttribute('data-checked') !== 'true';
  item.setAttribute('data-checked', nextChecked ? 'true' : 'false');
  input.checked = nextChecked;
  if (nextChecked) input.setAttribute('checked', 'checked');
  else input.removeAttribute('checked');
  emit('change', serializeForStorage());
}

function onClick(event) {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;

  if (target.matches('input[type="checkbox"]')) {
    const item = target.closest('li[data-type="taskItem"]');
    if (item) {
      event.preventDefault();
      onTaskCheckboxClick(target);
      return;
    }
  }

  const attachment = target.closest('.note-attachment');
  if (attachment) {
    const resourceId = attachment.getAttribute('data-resource-id');
    if (resourceId) {
      event.preventDefault();
      emit('open-attachment', {
        resourceId,
        fileName: attachment.getAttribute('data-attachment-name') || attachment.textContent,
        mime: attachment.getAttribute('data-mime') || '',
      });
    }
    return;
  }

  const link = target.closest('a');
  if (link) {
    const href = link.getAttribute('href') || '';
    if (/^appnote:Id=(\d+)/i.test(href)) {
      event.preventDefault();
      emit('open-note', href.replace(/^appnote:Id=/i, ''));
      return;
    }
    if (/^(?:https?:|mailto:|tel:)/i.test(href)) {
      event.preventDefault();
      emit('open-external', href);
    }
    return;
  }

  const image = target.closest('img[data-resource-id]');
  if (image) {
    event.preventDefault();
    emit('open-image', {
      resourceId: image.getAttribute('data-resource-id'),
      alt: image.getAttribute('alt') || '',
    });
  }
}

onMounted(() => {
  renderContent(props.content);
});

watch(
  () => props.content,
  (content) => {
    if (root.value) renderContent(content);
  },
  { flush: 'post' },
);

onBeforeUnmount(() => {
  renderToken += 1;
  releaseObjectUrls();
});

defineExpose({ serializeForStorage });
</script>
