// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import NoteEditor from '../../src/components/editor/NoteEditor.vue';

async function mountEditor(content = '<p>hello</p>') {
  const wrapper = mount(NoteEditor, {
    props: { initialContent: content },
    attachTo: document.body,
  });
  await flushPromises();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await flushPromises();
  return wrapper;
}

describe('NoteEditor', () => {
  it('mounts Tiptap, shows initial content, and exposes HTML', async () => {
    const wrapper = await mountEditor();
    expect(wrapper.find('.note-editor-content').exists()).toBe(true);
    expect(wrapper.text()).toContain('hello');
    expect(wrapper.vm.getHTML()).toContain('<p>hello</p>');
    expect(wrapper.emitted('ready')).toBeTruthy();
    wrapper.unmount();
  });

  it('strips unsupported initial markup and shows a task list checkbox', async () => {
    const wrapper = await mountEditor(`
      <p onclick="alert(1)">safe</p>
      <ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>done</p></div></li></ul>
      <script>alert(2)</script>
    `);
    expect(wrapper.find('script').exists()).toBe(false);
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(true);
    expect(wrapper.find('li[data-checked]').attributes('data-checked')).toBe('true');
    expect(wrapper.vm.getHTML()).not.toContain('onclick');
    expect(wrapper.vm.getHTML()).toContain('data-type="taskList"');
    expect(wrapper.vm.getHTML()).toContain('data-type="taskItem"');
    wrapper.unmount();
  });

  it('creates bullet and ordered list markup from the toolbar', async () => {
    const wrapper = await mountEditor('<p>first</p>');
    const editor = wrapper.vm.getEditor();

    editor.chain().focus().toggleBulletList().run();
    expect(wrapper.vm.getHTML()).toMatch(/<ul[^>]*>[\s\S]*<li><p>first<\/p><\/li>/);

    editor.chain().focus().toggleBulletList().toggleOrderedList().run();
    expect(wrapper.vm.getHTML()).toMatch(/<ol[^>]*>[\s\S]*<li><p>first<\/p><\/li>/);
    wrapper.unmount();
  });

  it('opens a multi-color palette and applies the chosen text color', async () => {
    const wrapper = await mountEditor('<p>hello</p>');
    wrapper.vm.getEditor().chain().focus().selectAll().run();

    await wrapper.find('button.tb-color').trigger('click');
    await flushPromises();

    const options = document.querySelectorAll('.color-option');
    expect(options.length).toBeGreaterThan(3);
    const blue = document.querySelector('.color-option[aria-label="蓝色"]');
    expect(blue).toBeTruthy();
    blue.click();
    await flushPromises();

    expect(wrapper.vm.getHTML()).toMatch(/color:\s*(?:#3a66a8|rgb\(58,\s*102,\s*168\))/i);
    await wrapper.find('button.tb-color').trigger('click');
    await flushPromises();
    expect(
      document.querySelector('.color-option[aria-label="蓝色"]').classList.contains('selected'),
    ).toBe(true);
    wrapper.unmount();
    document.querySelectorAll('.van-popup').forEach((popup) => popup.remove());
  });
});
