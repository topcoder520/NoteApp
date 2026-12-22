<template>
  <div v-if="mode === 'loading'" class="addnote-route-status">加载中…</div>
  <div v-else-if="mode === 'converting'" class="addnote-route-status">正在转换旧笔记…</div>
  <div v-else-if="mode === 'error'" class="addnote-route-status">
    <p>{{ errorMessage }}</p>
    <button type="button" @click="router.back()">返回</button>
  </div>
  <AddNoteEditorView v-else-if="mode === 'new'" />
</template>

<script setup>
import { onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getServices } from '@/app/context.js';
import AddNoteEditorView from './AddNoteEditorView.vue';

const route = useRoute();
const router = useRouter();
const mode = ref('loading');
const errorMessage = ref('');
let request = 0;

async function resolveMode() {
  const current = ++request;
  mode.value = 'loading';
  errorMessage.value = '';
  const id = Number(route.query.Id || 0);
  const cpId = Number(route.query.cpId || 0);
  const sourceId = id > 0 ? id : cpId;
  if (!sourceId) {
    mode.value = 'new';
    return;
  }
  try {
    let note = await getServices().notes.getNote(sourceId);
    if (current !== request) return;
    if (!note) throw new Error('笔记不存在或已删除');
    if (Number(note.contentVersion || 0) <= 0) {
      mode.value = 'converting';
      const { migrateLegacyNoteOnDemand } = await import('@/app/legacyContentMigration.js');
      const result = await migrateLegacyNoteOnDemand(sourceId);
      if (current !== request) return;
      if (result?.status === 'missing') throw new Error('笔记不存在或已删除');
      note = await getServices().notes.getNote(sourceId);
      if (current !== request) return;
      if (!note) throw new Error('笔记不存在或已删除');
      if (Number(note.contentVersion || 0) <= 0) {
        throw new Error('旧笔记转换未完成，请稍后重试');
      }
    }
    mode.value = 'new';
  } catch (error) {
    if (current !== request) return;
    errorMessage.value = error?.message || '笔记加载失败';
    mode.value = 'error';
  }
}

onMounted(resolveMode);
watch(() => [route.query.Id, route.query.cpId], resolveMode);
</script>

<style lang="less" scoped>
.addnote-route-status {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  background: var(--bg-page);
  color: var(--text-muted);
  font-size: 14px;

  p {
    margin: 0;
    color: var(--text-secondary);
  }

  button {
    min-width: 88px;
    height: 36px;
    border: 1px solid var(--border-input);
    border-radius: var(--radius-btn);
    background: var(--bg-card);
    color: var(--text-primary);
  }
}
</style>
