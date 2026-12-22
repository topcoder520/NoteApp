// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import NoteReader from '../../src/components/NoteReader.vue';
import { createDataLayer } from '../../src/core/data/createDataLayer.js';
import { runMigrations } from '../../src/core/db/migrations.js';
import { getServices, setAppContext } from '../../src/app/context.js';
import { createSqlJsTestDb } from '../helpers/sqlJsTestDb.js';
import { MemoryResourceStore } from '../helpers/memoryResourceStore.js';

async function setupContext() {
  const db = await createSqlJsTestDb();
  await runMigrations(db);
  const store = new MemoryResourceStore();
  const dataLayer = createDataLayer(db, { resourceStore: store });
  setAppContext({ platform: { kind: 'test' }, ...dataLayer });
  return { db, store, dataLayer };
}

function htmlFor(role = '') {
  return `<p>hello</p>
  <ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>task${role}</p></div></li></ul>
  <p><a href="appnote:Id=42">ref</a></p>
  <p><span class="note-attachment" data-resource-id="1" data-attachment-name="a.pdf">a.pdf</span></p>
  <img data-resource-id="1" alt="pic">`;
}

describe('NoteReader', () => {
  beforeEach(async () => {
    await setupContext();
    URL.createObjectURL = vi.fn(() => 'blob:test');
    URL.revokeObjectURL = vi.fn();
  });

  it('sanitizes content, resolves resources, and emits interactions', async () => {
    const wrapper = mount(NoteReader, {
      props: { content: `${htmlFor()}<script>window.__xss = true</script>` },
    });
    await flushPromises();
    expect(wrapper.find('script').exists()).toBe(false);
    expect(wrapper.find('input[type="checkbox"]').element.checked).toBe(true);

    await wrapper.find('a').trigger('click');
    expect(wrapper.emitted('open-note')?.[0]).toEqual(['42']);

    await wrapper.find('.note-attachment').trigger('click');
    expect(wrapper.emitted('open-attachment')?.[0][0]).toMatchObject({
      resourceId: '1',
      fileName: 'a.pdf',
    });

    const checkbox = wrapper.find('input[type="checkbox"]');
    await checkbox.trigger('click');
    const changedHtml = wrapper.emitted('change')?.[0][0];
    expect(changedHtml).toContain('data-checked="false"');
    expect(changedHtml).not.toContain('checked="checked"');
  });

  it('re-renders when content changes and strips runtime src on serialization', async () => {
    const wrapper = mount(NoteReader, { props: { content: htmlFor('one') } });
    await flushPromises();
    await wrapper.setProps({ content: htmlFor('two') });
    await flushPromises();
    expect(wrapper.text()).toContain('tasktwo');
    expect(wrapper.vm.serializeForStorage()).toContain('data-resource-id="1"');
    expect(wrapper.vm.serializeForStorage()).not.toMatch(/<img[^>]+src=/);
  });

  it('resolves a real resource image to a runtime url and removes it on save', async () => {
    const resource = await getServices().resources.importBytes(new Uint8Array([1, 2, 3]), {
      kind: 'image',
      mime: 'image/png',
      originalName: 'pixel.png',
    });
    const wrapper = mount(NoteReader, {
      props: { content: `<p>x</p><img data-resource-id="${resource.id}" alt="pixel">` },
    });
    await flushPromises();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const image = wrapper.find('img');
    expect(image.attributes('src')).toMatch(/^blob:/);
    expect(wrapper.vm.serializeForStorage()).toContain(`data-resource-id="${resource.id}"`);
    expect(wrapper.vm.serializeForStorage()).not.toMatch(/<img[^>]+src=/);
  });
});
