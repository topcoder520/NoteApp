<template>
  <div class="note-archive-page">
    <VanNavBar title="笔记管理" left-text="返回" left-arrow @click-left="goBack" />
    <VanTabs v-model:active="activeTab" class="note-archive-tabs">
      <VanTab title="已完成">
        <div class="note-archive-panel">
          <div v-if="loading" class="note-archive-state">加载中…</div>
          <div v-else-if="completedNotes.length === 0" class="note-archive-state">暂无已完成笔记</div>
          <div v-else class="note-archive-list">
            <div v-for="note in completedNotes" :key="note.id" class="note-archive-row">
              <button type="button" class="note-archive-main" @click="openNote(note.id)">
                <span class="note-archive-title">{{ note.title || '未命名笔记' }}</span>
                <span class="note-archive-meta">
                  {{ note.categoryPath || '未分类' }} · {{ note.createTime }}
                </span>
              </button>
              <VanButton size="mini" type="success" plain
                @click="restoreCompleted(note.id)">恢复待完成</VanButton>
            </div>
          </div>
        </div>
      </VanTab>
      <VanTab title="回收站">
        <div class="note-archive-panel">
          <div v-if="loading" class="note-archive-state">加载中…</div>
          <div v-else-if="deletedNotes.length === 0" class="note-archive-state">回收站为空</div>
          <div v-else class="note-archive-list">
            <div v-for="note in deletedNotes" :key="note.id" class="note-archive-row">
              <div class="note-archive-main">
                <span class="note-archive-title">{{ note.title || '未命名笔记' }}</span>
                <span class="note-archive-meta">删除于 {{ formatTime(note.deletedAt) }}</span>
              </div>
              <div class="note-archive-actions">
                <VanButton size="mini" type="primary" plain
                  @click="restoreDeleted(note.id)">恢复</VanButton>
                <VanButton size="mini" type="danger" plain
                  @click="deleteForever(note)">永久删除</VanButton>
              </div>
            </div>
          </div>
        </div>
      </VanTab>
    </VanTabs>
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Button as VanButton,
  NavBar as VanNavBar,
  Tab as VanTab,
  Tabs as VanTabs,
  showConfirmDialog,
} from 'vant';
import { getServices } from '@/app/context.js';
import { Toast } from '@/util/toast';

const route = useRoute();
const router = useRouter();
const services = getServices();
const activeTab = ref(route.query.tab === 'trash' ? 1 : 0);
const loading = ref(true);
const completedNotes = ref([]);
const deletedNotes = ref([]);

function formatTime(timestamp) {
  const date = new Date(Number(timestamp));
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function loadData() {
  loading.value = true;
  try {
    const [completed, deleted] = await Promise.all([
      services.notes.listNotes({ status: 'completed', all: true, sort: 'recent' }),
      services.notes.listDeletedNotes(),
    ]);
    completedNotes.value = completed;
    deletedNotes.value = deleted;
  } catch (error) {
    Toast.fail(`加载笔记失败：${error?.message || error}`);
  } finally {
    loading.value = false;
  }
}

async function restoreCompleted(id) {
  try {
    await services.notes.setCompleted(id, false);
    await loadData();
    Toast.success('已恢复为待完成');
  } catch (error) {
    Toast.fail(`恢复失败：${error?.message || error}`);
  }
}

async function restoreDeleted(id) {
  try {
    await services.notes.restoreNote(id);
    await loadData();
    Toast.success('笔记已恢复');
  } catch (error) {
    Toast.fail(`恢复失败：${error?.message || error}`);
  }
}

async function deleteForever(note) {
  try {
    await showConfirmDialog({
      title: '永久删除笔记？',
      message: `“${note.title || '未命名笔记'}”删除后无法恢复。`,
      confirmButtonText: '永久删除',
    });
  } catch {
    return;
  }
  try {
    await services.notes.permanentlyDeleteNote(note.id);
    await loadData();
    Toast.success('已永久删除');
  } catch (error) {
    Toast.fail(`永久删除失败：${error?.message || error}`);
  }
}

function goBack() {
  router.back();
}

function openNote(id) {
  router.push({ path: '/ViewNote', query: { Id: id } });
}

watch(activeTab, (index) => {
  const tab = index === 1 ? 'trash' : 'completed';
  if (route.query.tab !== tab) {
    router.replace({ path: '/Archive', query: { ...route.query, tab } });
  }
});

onMounted(loadData);
</script>

<style lang="less" scoped>
.note-archive-page {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  background: var(--bg-page);
}

.note-archive-panel {
  padding: 14px 16px 28px;
}

.note-archive-state {
  padding: 64px 16px;
  color: var(--text-muted);
  font-size: 13px;
  text-align: center;
}

.note-archive-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.note-archive-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--bg-card);
  box-shadow: 0 1px 7px rgba(var(--shadow-color-base), 0.04);
}

.note-archive-main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.note-archive-title {
  overflow: hidden;
  max-width: 100%;
  color: var(--text-primary);
  font-size: 15px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.note-archive-meta {
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.4;
}

.note-archive-actions {
  display: flex;
  flex: 0 0 auto;
  gap: 6px;
}
</style>
