import { createApp, h, onMounted, ref } from 'vue';
import 'vant/lib/index.css';
import '../../src/styles/note-content.less';
import NoteEditor from '../../src/components/editor/NoteEditor.vue';
import { bootstrapApp } from '../../src/app/bootstrap.js';
import { getAppContext } from '../../src/app/context.js';

const params = new URLSearchParams(window.location.search);

async function start() {
  await bootstrapApp();
  window.__noteEditorServices = getAppContext().services;
  const app = createApp({
    setup() {
      const editorRef = ref(null);
      onMounted(() => {
        window.__noteEditor = editorRef.value;
      });
      return () =>
        h('div', { class: 'editor-harness-shell' }, [
          h(NoteEditor, {
            ref: editorRef,
            initialContent:
              params.get('html') || '<p>hello from the editor harness</p>',
          }),
        ]);
    },
  });

  app.mount('#app');
}

start().catch((error) => {
  console.error(error);
  const container = document.getElementById('app');
  if (container) container.textContent = `Harness bootstrap failed: ${error.message}`;
});
