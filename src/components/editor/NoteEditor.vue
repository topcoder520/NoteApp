<template>
  <div class="note-editor">
    <div class="note-editor-scroll">
      <EditorContent :editor="editor" />
    </div>

    <div class="note-editor-toolbar" role="toolbar" aria-label="编辑工具栏">
      <button
        type="button"
        class="tb-btn"
        :disabled="!toolbar.canUndo"
        title="撤销"
        aria-label="撤销"
        @click="undo"
      >
        ↶
      </button>
      <button
        type="button"
        class="tb-btn"
        :disabled="!toolbar.canRedo"
        title="重做"
        aria-label="重做"
        @click="redo"
      >
        ↷
      </button>
      <button type="button" class="tb-btn tb-text" title="一级标题" aria-label="一级标题" :class="{ active: toolbar.heading === 1 }" @click="toggleHeading(1)">H1</button>
      <button type="button" class="tb-btn tb-text" title="二级标题" aria-label="二级标题" :class="{ active: toolbar.heading === 2 }" @click="toggleHeading(2)">H2</button>
      <button type="button" class="tb-btn tb-text" title="三级标题" aria-label="三级标题" :class="{ active: toolbar.heading === 3 }" @click="toggleHeading(3)">H3</button>
      <button type="button" class="tb-btn tb-text tb-bold" title="粗体" aria-label="粗体" :class="{ active: toolbar.bold }" @click="toggleBold">B</button>
      <button type="button" class="tb-btn tb-text tb-italic" title="斜体" aria-label="斜体" :class="{ active: toolbar.italic }" @click="toggleItalic">I</button>
      <button type="button" class="tb-btn tb-text tb-underline" title="下划线" aria-label="下划线" :class="{ active: toolbar.underline }" @click="toggleUnderline">U</button>
      <button type="button" class="tb-btn tb-text tb-strike" title="删除线" aria-label="删除线" :class="{ active: toolbar.strike }" @click="toggleStrike">S</button>
      <button type="button" class="tb-btn tb-text tb-color" title="文字颜色" aria-label="文字颜色" aria-haspopup="dialog" :class="{ active: toolbar.color }" @click="openColorPalette">A</button>
      <button type="button" class="tb-btn tb-text tb-highlight" title="背景高亮" aria-label="背景高亮" :class="{ active: toolbar.highlight }" @click="toggleHighlight">A</button>
      <button type="button" class="tb-btn" title="无序列表" aria-label="无序列表" :class="{ active: toolbar.bulletList }" @click="toggleBulletList">•</button>
      <button type="button" class="tb-btn tb-text" title="有序列表" aria-label="有序列表" :class="{ active: toolbar.orderedList }" @click="toggleOrderedList">1.</button>
      <button type="button" class="tb-btn tb-text" title="待办列表" aria-label="待办列表" :class="{ active: toolbar.taskList }" @click="toggleTaskList">☑</button>
      <button type="button" class="tb-btn" title="引用" aria-label="引用" :class="{ active: toolbar.blockquote }" @click="toggleBlockquote">“”</button>
      <button type="button" class="tb-btn tb-text" title="链接" aria-label="链接" :class="{ active: toolbar.link }" @click="openLinkPanel">链接</button>
      <button type="button" class="tb-btn" title="插入内容" aria-label="插入内容" @click="showInsertSheet = true">＋</button>
      <button type="button" class="tb-btn" title="更多操作" aria-label="更多操作" @click="showMoreSheet = true">⋯</button>
    </div>

    <VanPopup v-model:show="showLinkPanel" position="bottom" round teleport="body">
      <div class="link-panel">
        <div class="link-panel-title">{{ linkHadExisting ? '编辑链接' : '插入链接' }}</div>
        <input
          ref="linkInput"
          v-model="linkUrl"
          class="link-panel-input"
          type="url"
          inputmode="url"
          placeholder="https://example.com 或 appnote:Id=123"
          @keyup.enter="applyLink"
        />
        <p class="link-panel-hint">输入网址、mailto/tel 链接，或应用内引用 appnote:Id=笔记Id</p>
        <div class="link-panel-actions">
          <button type="button" class="link-panel-btn" @click="showLinkPanel = false">取消</button>
          <button type="button" class="link-panel-btn primary" @click="applyLink">确定</button>
        </div>
      </div>
    </VanPopup>

    <VanPopup v-model:show="showRemoteImagePanel" position="bottom" round teleport="body">
      <div class="link-panel">
        <div class="link-panel-title">插入网络图片</div>
        <input
          v-model="remoteImageUrl"
          class="link-panel-input"
          type="url"
          inputmode="url"
          placeholder="https://example.com/photo.jpg"
          @keyup.enter="insertRemoteImage"
        />
        <p class="link-panel-hint">图片会下载到本地资源后写入笔记；仅支持 HTTPS 图片地址。</p>
        <div class="link-panel-actions">
          <button type="button" class="link-panel-btn" @click="showRemoteImagePanel = false">取消</button>
          <button type="button" class="link-panel-btn primary" @click="insertRemoteImage">确定</button>
        </div>
      </div>
    </VanPopup>

    <VanPopup v-model:show="showColorPalette" position="bottom" round teleport="body">
      <div class="color-panel">
        <div class="link-panel-title">文字颜色</div>
        <div class="color-grid" role="group" aria-label="选择文字颜色">
          <button
            v-for="color in TEXT_COLORS"
            :key="color.name"
            type="button"
            class="color-option"
            :class="{ selected: toolbar.colorValue === color.value }"
            :aria-label="color.name"
            :aria-pressed="toolbar.colorValue === color.value"
            @click="applyTextColor(color.value)"
          >
            <span class="color-swatch" :style="{ color: color.value || 'var(--text-primary)' }">A</span>
            <span class="color-name">{{ color.name }}</span>
          </button>
        </div>
        <p class="color-panel-hint">选中文字后选择颜色；“默认”会清除文字颜色。</p>
      </div>
    </VanPopup>

    <VanPopup
      v-model:show="showNotePicker"
      position="bottom"
      round
      teleport="body"
      :style="{ height: '62vh' }"
      @opened="loadNotePicker"
      @closed="clearNoteSearchTimer"
    >
      <div class="note-picker">
        <div class="link-panel-title">选择要引用的笔记</div>
        <input
          v-model="notePickerKeyword"
          class="link-panel-input note-picker-search"
          type="search"
          placeholder="搜索标题或正文"
          @input="scheduleNoteSearch"
        />
        <div class="note-picker-list">
          <div v-if="notePickerLoading" class="note-picker-empty">正在搜索…</div>
          <template v-else-if="notePickerItems.length">
            <button
              v-for="note in notePickerItems"
              :key="note.id"
              type="button"
              class="note-picker-item"
              @click="insertNoteReference(note)"
            >
              <span class="note-picker-title">{{ note.title || '未命名笔记' }}</span>
              <span class="note-picker-meta">{{ note.categoryPath }} · {{ note.createTime }}</span>
            </button>
          </template>
          <div v-else class="note-picker-empty">没有找到笔记</div>
        </div>
      </div>
    </VanPopup>

    <VanActionSheet
      v-model:show="showInsertSheet"
      :actions="insertActions"
      cancel-text="取消"
      close-on-click-action
      teleport="body"
      @select="onInsertSelect"
    />

    <VanActionSheet
      v-model:show="showMoreSheet"
      :actions="moreActions"
      cancel-text="取消"
      close-on-click-action
      teleport="body"
      @select="onMoreSelect"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, reactive, ref } from 'vue';
import { EditorContent, useEditor } from '@tiptap/vue-3';
import {
  ActionSheet as VanActionSheet,
  Popup as VanPopup,
  showLoadingToast,
} from 'vant';
import { createContentExtensions } from '@/core/content/extensions/index.js';
import { ResourceImageWithView } from '@/core/content/extensions/resourceImageWithView.js';
import { sanitizeContentHtml } from '@/core/content/sanitize.js';
import { formatDateTime } from '@/core/date.js';
import { getAppContext } from '@/app/context.js';
import { Toast } from '@/util/toast';
import { handleEditorPaste } from './pasteMedia.js';

const TEXT_COLORS = [
  { name: '默认', value: '' },
  { name: '暖棕', value: '#c4927a' },
  { name: '红色', value: '#c0392b' },
  { name: '橙色', value: '#d9742b' },
  { name: '琥珀', value: '#b7860b' },
  { name: '绿色', value: '#3e7d4e' },
  { name: '青色', value: '#2a7f86' },
  { name: '蓝色', value: '#3a66a8' },
  { name: '紫色', value: '#7d4e9e' },
  { name: '棕色', value: '#7a5a3a' },
  { name: '灰色', value: '#777777' },
  { name: '黑色', value: '#222222' },
];
const HIGHLIGHT_COLOR = '#8B9E8B';
const LINK_PATTERN = /^(?:https?:\/\/[^\s]+|mailto:[^\s]+|tel:[+0-9][0-9\s-]*|appnote:Id=\d+)$/i;

const props = defineProps({
  initialContent: { type: String, default: '' },
  autofocus: { type: Boolean, default: false },
  placeholder: { type: String, default: '记录此刻的想法…' },
});

const emit = defineEmits(['change', 'blur', 'ready']);

const toolbar = reactive({
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  heading: 0,
  bulletList: false,
  orderedList: false,
  taskList: false,
  blockquote: false,
  link: false,
  color: false,
  colorValue: '',
  highlight: false,
  inTable: false,
  canUndo: false,
  canRedo: false,
});

const showMoreSheet = ref(false);
const showInsertSheet = ref(false);
const showRemoteImagePanel = ref(false);
const remoteImageUrl = ref('');
const showColorPalette = ref(false);
const showNotePicker = ref(false);
const notePickerKeyword = ref('');
const notePickerItems = ref([]);
const notePickerLoading = ref(false);
let noteSearchTimer = null;
let noteSearchRequest = 0;
const showLinkPanel = ref(false);
const linkUrl = ref('');
const linkInput = ref(null);
const linkHadExisting = ref(false);
const linkSelectionEmpty = ref(true);

function syncToolbar(editor) {
  if (!editor) return;
  toolbar.bold = editor.isActive('bold');
  toolbar.italic = editor.isActive('italic');
  toolbar.underline = editor.isActive('underline');
  toolbar.strike = editor.isActive('strike');
  toolbar.heading = editor.isActive('heading') ? Number(editor.getAttributes('heading').level || 0) : 0;
  toolbar.bulletList = editor.isActive('bulletList');
  toolbar.orderedList = editor.isActive('orderedList');
  toolbar.taskList = editor.isActive('taskList');
  toolbar.blockquote = editor.isActive('blockquote');
  toolbar.link = editor.isActive('link');
  toolbar.colorValue = normalizeColor(editor.getAttributes('textStyle').color);
  toolbar.color = Boolean(toolbar.colorValue);
  toolbar.highlight = editor.isActive('highlight', { color: HIGHLIGHT_COLOR });
  toolbar.inTable = editor.isActive('table');
  toolbar.canUndo = editor.can().chain().undo().run();
  toolbar.canRedo = editor.can().chain().redo().run();
}

const editor = useEditor({
  content: sanitizeContentHtml(props.initialContent),
  extensions: createContentExtensions({
    resourceImage: ResourceImageWithView,
    placeholder: props.placeholder,
  }),
  editorProps: {
    attributes: {
      class: 'note-editor-content',
      'aria-label': '笔记内容',
      spellcheck: 'false',
    },
    handlePaste: (_view, event) => handleEditorPaste(event, editor.value),
  },
  onCreate: ({ editor: currentEditor }) => {
    syncToolbar(currentEditor);
    emit('ready');
    if (props.autofocus) currentEditor.commands.focus();
  },
  onUpdate: ({ editor: currentEditor }) => {
    syncToolbar(currentEditor);
    // Deliberately do not serialize HTML on every transaction.
    emit('change');
  },
  onSelectionUpdate: ({ editor: currentEditor }) => syncToolbar(currentEditor),
  onTransaction: ({ editor: currentEditor }) => syncToolbar(currentEditor),
  onBlur: ({ editor: currentEditor }) => emit('blur', currentEditor.getHTML()),
});

const moreActions = computed(() => {
  const actions = [
    { name: '插入 3×3 表格', action: 'insertTable' },
    { name: '在下方插入行', action: 'addRowAfter', disabled: !toolbar.inTable },
    { name: '在右侧插入列', action: 'addColumnAfter', disabled: !toolbar.inTable },
    { name: '删除表格', action: 'deleteTable', disabled: !toolbar.inTable },
    { name: '插入时间', action: 'insertTime' },
    { name: '左对齐', action: 'alignLeft' },
    { name: '居中', action: 'alignCenter' },
    { name: '右对齐', action: 'alignRight' },
    { name: '清除格式', action: 'clearFormatting' },
  ];
  return actions;
});

const insertActions = [
  { name: '插入图片', action: 'pickImage' },
  { name: '拍照', action: 'camera' },
  { name: '插入网络图片', action: 'remoteImage' },
  { name: '插入文件附件', action: 'pickFile' },
  { name: '插入笔记引用', action: 'noteLink' },
];

function run(command) {
  const current = editor.value;
  if (!current) return;
  command(current.chain().focus()).run();
}

function undo() {
  run((chain) => chain.undo());
}

function redo() {
  run((chain) => chain.redo());
}

function toggleBold() {
  run((chain) => chain.toggleBold());
}

function toggleItalic() {
  run((chain) => chain.toggleItalic());
}

function toggleUnderline() {
  run((chain) => chain.toggleUnderline());
}

function toggleStrike() {
  run((chain) => chain.toggleStrike());
}

function toggleHeading(level) {
  run((chain) => chain.toggleHeading({ level }));
}

function toggleBulletList() {
  run((chain) => chain.toggleBulletList());
}

function toggleOrderedList() {
  run((chain) => chain.toggleOrderedList());
}

function toggleTaskList() {
  run((chain) => chain.toggleTaskList());
}

function toggleBlockquote() {
  run((chain) => chain.toggleBlockquote());
}

function normalizeColor(value) {
  const color = String(value || '').trim().toLowerCase();
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(color);
  if (!rgb) return color;
  return `#${rgb.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`;
}

function openColorPalette() {
  if (!editor.value) return;
  showColorPalette.value = true;
}

function applyTextColor(color) {
  run((chain) => (color ? chain.setColor(color) : chain.unsetColor()));
  showColorPalette.value = false;
}

function toggleHighlight() {
  run((chain) =>
    toolbar.highlight
      ? chain.unsetHighlight()
      : chain.setHighlight({ color: HIGHLIGHT_COLOR }),
  );
}

function openLinkPanel() {
  const current = editor.value;
  if (!current) return;
  linkHadExisting.value = current.isActive('link');
  linkSelectionEmpty.value = current.state.selection.empty;
  linkUrl.value = current.getAttributes('link').href || '';
  showLinkPanel.value = true;
  nextTick(() => linkInput.value?.focus());
}

function applyLink() {
  const current = editor.value;
  if (!current) return;
  const url = linkUrl.value.trim();
  if (!url) {
    if (current.isActive('link')) {
      current.chain().focus().extendMarkRange('link').unsetLink().run();
    }
    showLinkPanel.value = false;
    return;
  }
  if (!LINK_PATTERN.test(url)) {
    Toast.fail('链接格式不支持，请输入 http/https、mailto、tel 或 appnote:Id=笔记Id');
    return;
  }
  if (linkHadExisting.value || !linkSelectionEmpty.value) {
    current.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  } else {
    current
      .chain()
      .focus()
      .insertContent({
        type: 'text',
        text: url,
        marks: [{ type: 'link', attrs: { href: url } }],
      })
      .run();
  }
  showLinkPanel.value = false;
}

function insertTime() {
  run((chain) => chain.insertContent(`[${formatDateTime()}]`));
}

function onMoreSelect(action) {
  if (action?.disabled) return;
  switch (action?.action) {
    case 'insertTable':
      run((chain) => chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }));
      break;
    case 'addRowAfter':
      run((chain) => chain.addRowAfter());
      break;
    case 'addColumnAfter':
      run((chain) => chain.addColumnAfter());
      break;
    case 'deleteTable':
      run((chain) => chain.deleteTable());
      break;
    case 'insertTime':
      insertTime();
      break;
    case 'alignLeft':
      run((chain) => chain.setTextAlign('left'));
      break;
    case 'alignCenter':
      run((chain) => chain.setTextAlign('center'));
      break;
    case 'alignRight':
      run((chain) => chain.setTextAlign('right'));
      break;
    case 'clearFormatting':
      run((chain) => chain.unsetAllMarks().clearNodes());
      break;
    default:
      break;
  }
}

async function importAndInsert(media, kind) {
  const current = editor.value;
  if (!current || !media?.blob) return;
  const toast = showLoadingToast({
    message: kind === 'image' ? '正在导入图片…' : '正在导入附件…',
    forbidClick: true,
    duration: 0,
  });
  try {
    const resource = await getAppContext().services.resources.importBlob(media.blob, {
      kind,
      originalName: media.name,
      mime: media.mime,
    });
    if (kind === 'image') {
      current
        .chain()
        .focus()
        .insertContent({
          type: 'resourceImage',
          attrs: {
            resourceId: String(resource.id),
            sourceUrl: null,
            alt: media.name || '图片',
          },
        })
        .run();
    } else {
      current
        .chain()
        .focus()
        .insertContent({
          type: 'attachment',
          attrs: {
            resourceId: String(resource.id),
            fileName: media.name || '附件',
            mime: resource.mime || media.mime || '',
            sourceUrl: null,
          },
        })
        .run();
    }
    toast.close();
  } catch (error) {
    toast.close();
    Toast.fail(`导入失败：${error?.message || error}`);
  }
}

async function pickAndInsert(kind, source) {
  let media;
  try {
    const platform = getAppContext().platform;
    media = kind === 'image' ? await platform.pickImage({ source }) : await platform.pickFile();
  } catch (error) {
    Toast.fail(error?.message || '选择文件失败');
    return;
  }
  if (!media) return;
  await importAndInsert(media, kind);
}

function onInsertSelect(action) {
  switch (action?.action) {
    case 'pickImage':
      pickAndInsert('image', 'gallery');
      break;
    case 'camera':
      pickAndInsert('image', 'camera');
      break;
    case 'remoteImage':
      remoteImageUrl.value = '';
      showRemoteImagePanel.value = true;
      break;
    case 'pickFile':
      pickAndInsert('file');
      break;
    case 'noteLink':
      notePickerKeyword.value = '';
      showNotePicker.value = true;
      break;
    default:
      break;
  }
}

function clearNoteSearchTimer() {
  if (noteSearchTimer) {
    window.clearTimeout(noteSearchTimer);
    noteSearchTimer = null;
  }
}

function scheduleNoteSearch() {
  clearNoteSearchTimer();
  noteSearchTimer = window.setTimeout(() => {
    noteSearchTimer = null;
    loadNotePicker();
  }, 200);
}

async function loadNotePicker() {
  const request = ++noteSearchRequest;
  notePickerLoading.value = true;
  try {
    const items = await getAppContext().services.notes.listNotes({
      status: 'all',
      keyword: notePickerKeyword.value.trim(),
      sort: 'recent',
      page: 1,
      pageSize: 50,
    });
    if (request === noteSearchRequest) notePickerItems.value = items;
  } catch (error) {
    if (request !== noteSearchRequest) return;
    notePickerItems.value = [];
    Toast.fail(`加载笔记失败：${error?.message || error}`);
  } finally {
    if (request === noteSearchRequest) notePickerLoading.value = false;
  }
}

function insertNoteReference(note) {
  const current = editor.value;
  if (!current) return;
  const label = String(note.title || '未命名笔记');
  current
    .chain()
    .focus()
    .insertContent({
      type: 'text',
      text: label,
      marks: [{ type: 'link', attrs: { href: `appnote:Id=${note.id}` } }],
    })
    .run();
  showNotePicker.value = false;
}

async function insertRemoteImage() {
  const url = remoteImageUrl.value.trim();
  if (!/^https:\/\/\S+$/i.test(url)) {
    Toast.fail('请输入有效的 HTTPS 图片地址');
    return;
  }
  const toast = showLoadingToast({
    message: '正在下载图片…',
    forbidClick: true,
    duration: 0,
  });
  try {
    const media = await getAppContext().platform.downloadImage(url);
    toast.close();
    showRemoteImagePanel.value = false;
    await importAndInsert(media, 'image');
  } catch (error) {
    toast.close();
    Toast.fail(`图片下载失败：${error?.message || error}`);
  }
}

function getHTML() {
  return editor.value?.getHTML() ?? '';
}

function getText() {
  return editor.value?.getText() ?? '';
}

function getEditor() {
  return editor.value;
}

function setContent(content) {
  editor.value?.commands.setContent(sanitizeContentHtml(content), { emitUpdate: false });
}

function clearContent() {
  editor.value?.commands.clearContent(true);
}

function focus() {
  editor.value?.commands.focus();
}

defineExpose({
  getHTML,
  getText,
  getEditor,
  setContent,
  clearContent,
  focus,
});
</script>

<style lang="less" scoped>
.note-editor {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  background: var(--bg-card);
}

.note-editor-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 2px;
  -webkit-overflow-scrolling: touch;
}

.note-editor-toolbar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 2px;
  padding: 6px 8px;
  overflow-x: auto;
  background: var(--bg-card);
  border-top: 1px solid var(--border);
  box-shadow: 0 -2px 12px rgba(var(--shadow-color-base), 0.04);
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

.tb-btn {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 32px;
  height: 32px;
  padding: 0 5px;
  border: 1px solid transparent;
  border-radius: var(--radius-btn);
  background: transparent;
  color: var(--text-secondary);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  &:active {
    background: var(--accent-light);
  }

  &.active {
    background: var(--accent-light);
    border-color: var(--border);
    color: var(--accent-dark);
  }

  &:disabled {
    opacity: 0.32;
  }
}

.tb-text {
  font-size: 13px;
  font-weight: 600;
}

.tb-bold {
  font-weight: 800;
}

.tb-italic {
  font-style: italic;
}

.tb-underline {
  text-decoration: underline;
}

.tb-strike {
  text-decoration: line-through;
}

.tb-color {
  color: var(--danger);
}

.tb-highlight {
  background: var(--accent-light);
}

.color-panel {
  padding: 18px 18px 22px;
  background: var(--bg-card);
}

.color-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.color-option {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 8px 2px;
  border: 1px solid var(--border);
  border-radius: var(--radius-input);
  background: var(--bg-input);
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.2;

  &.selected {
    border-color: var(--accent);
    background: var(--accent-light);
    color: var(--accent-dark);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
}

.color-swatch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--border-input);
  border-radius: 50%;
  background: var(--bg-card);
  font-size: 18px;
  font-weight: 600;
  line-height: 1;
}

.color-panel-hint {
  margin: 12px 0 0;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.5;
}

.link-panel {
  padding: 18px 18px 22px;
  background: var(--bg-card);
}

.link-panel-title {
  margin-bottom: 12px;
  color: var(--text-primary);
  font-size: 16px;
  font-weight: 600;
}

.link-panel-input {
  box-sizing: border-box;
  width: 100%;
  height: 42px;
  padding: 0 12px;
  border: 1px solid var(--border-input);
  border-radius: var(--radius-input);
  outline: none;
  background: var(--bg-input);
  color: var(--text-primary);
  font-size: 14px;

  &:focus {
    border-color: var(--accent);
  }
}

.link-panel-hint {
  margin: 8px 0 16px;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.5;
}

.link-panel-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.note-picker {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  height: 100%;
  padding: 18px 18px 16px;
  background: var(--bg-card);
}

.note-picker-search {
  flex: 0 0 auto;
}

.note-picker-list {
  flex: 1 1 auto;
  min-height: 0;
  margin-top: 12px;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.note-picker-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  padding: 11px 2px;
  border: none;
  border-bottom: 1px solid var(--border-light);
  background: transparent;
  text-align: left;
}

.note-picker-title {
  overflow: hidden;
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.note-picker-meta {
  color: var(--text-muted);
  font-size: 11px;
}

.note-picker-empty {
  padding: 28px 0;
  color: var(--text-muted);
  font-size: 13px;
  text-align: center;
}

.link-panel-btn {
  min-width: 72px;
  height: 36px;
  border: 1px solid var(--border-input);
  border-radius: var(--radius-btn);
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: 14px;

  &.primary {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
  }
}
</style>
