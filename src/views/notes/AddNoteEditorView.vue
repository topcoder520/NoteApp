<template>
  <div class="addnote-editor-page">
    <VanNavBar
      class="addnote-editor-nav"
      :title="editing ? '编辑笔记' : '添加笔记'"
      left-text="返回"
      left-arrow
      :right-text="saving ? '保存中' : '保存'"
      @click-left="onClickLeft"
      @click-right="onClickRight"
    />
    <div class="addnote-editor-body">
      <div class="title-box">
        <input
          ref="titleRef"
          v-model="title"
          type="text"
          class="title addnote-editor-title"
          placeholder="标题"
          autocomplete="off"
        />
        <VanIcon
          v-show="title.length > 0"
          name="cross"
          size="14"
          class="addnote-editor-title-clear"
          @click="clearTitle"
        />
      </div>
      <div class="addnote-editor-meta">
        <button type="button" class="addnote-editor-category" :disabled="saving"
          aria-label="选择笔记分类" @click="openCategoryPicker">
          <span>{{ categoryName }}</span>
          <VanIcon name="arrow-down" size="11" />
        </button>
      </div>
      <div class="addnote-editor-area">
        <div v-if="!ready" class="addnote-editor-loading">加载中…</div>
        <NoteEditor
          v-else
          ref="editorRef"
          :initial-content="initialContent"
          placeholder="记录此刻的想法…"
        />
      </div>
    </div>
  </div>
  <van-action-sheet v-model:show="showCategorySheet" :actions="categoryActions"
    :title="categorySheetTitle" cancel-text="取消" close-on-click-action
    @select="onSelectCategory" />
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { Icon as VanIcon, NavBar as VanNavBar } from 'vant';
import NoteEditor from '@/components/editor/NoteEditor.vue';
import { getServices } from '@/app/context.js';
import { Toast } from '@/util/toast';
import { buildNoteLocationOptions } from '@/app/noteLocationOptions.js';

const route = useRoute();
const router = useRouter();
const store = useStore();

const Id = ref(Number(route.query.Id || 0));
const cpId = ref(Number(route.query.cpId || 0));
const aId = ref(Number(route.query.aId || 0));
const CyId = ref(Number(route.query.CyId || 0));
const NCId = ref(Number(route.query.NCId || 0));

const title = ref('');
const titleRef = ref(null);
const initialContent = ref('');
const categoryName = ref('未分类');
const parentId = ref(0);
const categoryId = ref(0);
const editorRef = ref(null);
const ready = ref(false);
const saving = ref(false);
const showCategorySheet = ref(false);
const categoryActions = ref([]);
const categoryPickerLoading = ref(false);

const editing = computed(() => Id.value > 0 && cpId.value === 0);
const categorySheetTitle = computed(() => (
  categoryPickerLoading.value ? '加载分类…' : '选择分类'
));

function clearTitle() {
  title.value = '';
  titleRef.value?.focus();
}

function onClickLeft() {
  if (saving.value) return;
  router.back();
}

function applyLocation(nextParentId, nextCategoryId, path) {
  parentId.value = Number(nextParentId || 0);
  categoryId.value = Number(nextCategoryId || 0);
  categoryName.value = path || '未分类';
}

async function openCategoryPicker() {
  if (saving.value) return;
  categoryActions.value = [];
  categoryPickerLoading.value = true;
  showCategorySheet.value = true;
  try {
    const services = getServices();
    const knowledgeBases = await services.knowledgeBases.listAllKnowledgeBases();
    const categoriesByKnowledgeBase = new Map();
    for (const knowledgeBase of knowledgeBases) {
      categoriesByKnowledgeBase.set(
        Number(knowledgeBase.id),
        await services.categories.listByKnowledgeBase(knowledgeBase.id),
      );
    }
    categoryActions.value = buildNoteLocationOptions({
      knowledgeBases,
      categoriesByKnowledgeBase,
      currentParentId: parentId.value,
      currentCategoryId: categoryId.value,
    });
  } catch (error) {
    showCategorySheet.value = false;
    Toast.fail(`加载分类失败：${error?.message || error}`);
  } finally {
    categoryPickerLoading.value = false;
  }
}

function onSelectCategory(action) {
  applyLocation(action.parentId, action.categoryId, action.path || action.name);
}

async function loadContextLocation(services) {
  if (aId.value > 0) {
    const note = await services.notes.getNote(aId.value);
    if (note) applyLocation(note.parentId, note.categoryId, note.categoryPath);
  }
  if (CyId.value > 0) {
    const knowledgeBase = await services.knowledgeBases.getKnowledgeBase(CyId.value);
    if (knowledgeBase) {
      applyLocation(knowledgeBase.id, 0, `${knowledgeBase.title}/未分类`);
    }
  }
  if (NCId.value > 0) {
    const category = await services.categories.getCategory(NCId.value);
    if (category) {
      const knowledgeBase = await services.knowledgeBases.getKnowledgeBase(
        category.knowledgeBaseId,
      );
      applyLocation(
        category.knowledgeBaseId,
        category.id,
        knowledgeBase ? `${knowledgeBase.title}/${category.name}` : category.name,
      );
    }
  }
}

async function initialize() {
  const services = getServices();
  const sourceId = Id.value > 0 ? Id.value : cpId.value;
  if (sourceId > 0) {
    const note = await services.notes.getNote(sourceId);
    if (!note) throw new Error('笔记不存在或已删除');
    if (cpId.value > 0) title.value = `[复制] ${note.title}`;
    else title.value = note.title;
    initialContent.value = note.content ?? '';
    applyLocation(note.parentId, note.categoryId, note.categoryPath);
  }
  await loadContextLocation(services);
}

async function onClickRight() {
  if (saving.value || !ready.value) return;
  const editor = editorRef.value;
  if (!editor) {
    Toast.fail('编辑器尚未准备好');
    return;
  }
  const html = editor.getHTML();
  const plainText = editor.getText();
  saving.value = true;
  try {
    const services = getServices();
    const payload = {
      title: title.value,
      content: html,
      plainText,
      contentVersion: 1,
      parentId: parentId.value,
      categoryId: categoryId.value,
    };
    let noteId;
    if (editing.value) {
      await services.notes.updateNote(Id.value, payload);
      noteId = Id.value;
    } else {
      noteId = await services.notes.createNote(payload);
      Id.value = noteId;
    }

    let syncWarning = '';
    try {
      await services.resources.syncNoteReferencesFromHtml(noteId, html);
    } catch (error) {
      syncWarning = '资源引用同步失败';
      console.warn('Note resource references were not synchronized', error);
    }
    store.commit('setRefreshListState', true);
    if (syncWarning) Toast.fail(`笔记已保存，但${syncWarning}`);
    else Toast('保存成功');

    if (aId.value > 0 || cpId.value > 0) {
      router.replace({ path: '/ViewNote', query: { Id: noteId } });
    } else {
      router.back();
    }
  } catch (error) {
    Toast.fail(`保存失败：${error?.message || error}`);
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  try {
    await initialize();
    ready.value = true;
  } catch (error) {
    Toast.fail(error?.message || '笔记加载失败');
    router.back();
  }
});
</script>

<style lang="less" scoped>
.addnote-editor-page {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  background: var(--bg-card);
}

.addnote-editor-body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  padding: 10px 16px 0;
}

.title-box {
  position: relative;
  flex: 0 0 auto;
}

.addnote-editor-title {
  box-sizing: border-box;
  width: 100%;
  padding: 8px 28px 8px 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text-primary);
  font-size: 21px;
  font-weight: 600;
  line-height: 1.4;

  &::placeholder {
    color: var(--text-muted);
    font-size: 21px;
    font-weight: 600;
  }
}

.addnote-editor-title-clear {
  position: absolute;
  top: 50%;
  right: 2px;
  transform: translateY(-50%);
  color: var(--text-muted);
  cursor: pointer;
}

.addnote-editor-meta {
  flex: 0 0 auto;
  margin: 2px 0 8px;
  color: var(--accent);
  font-size: 12px;
  text-align: left;
}

.addnote-editor-category {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.addnote-editor-category:disabled {
  cursor: default;
  opacity: 0.6;
}

.addnote-editor-area {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  margin-top: 4px;
  border-top: 1px solid var(--border);
  overflow: hidden;

  > * {
    flex: 1 1 auto;
    min-height: 0;
  }
}

.addnote-editor-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  font-size: 13px;
}
</style>
