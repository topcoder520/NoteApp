// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { createDataLayer } from '../../src/core/data/createDataLayer.js';
import { runMigrations } from '../../src/core/db/migrations.js';
import { ErrorCodes } from '../../src/core/domain/errors.js';
import { createSqlJsTestDb } from '../helpers/sqlJsTestDb.js';
import { MemoryResourceStore } from '../helpers/memoryResourceStore.js';

const BASE = new Date(2025, 0, 2, 3, 4, 0, 0).getTime();

async function setup() {
  const db = await createSqlJsTestDb();
  await runMigrations(db);
  return { db, ...createDataLayer(db, { resourceStore: new MemoryResourceStore() }) };
}

describe('core data layer', () => {
  let ctx;

  beforeEach(async () => {
    ctx = await setup();
  });

  it('creates a top-level note, derives a title, and keeps plain text for search', async () => {
    const id = await ctx.services.notes.createNote({
      content: '<p>Hello <b>world</b></p>',
      timestamp: BASE,
    });

    const note = await ctx.services.notes.getNote(id);
    expect(note).toMatchObject({
      id,
      title: 'Hello world',
      categoryPath: '未分类',
      state: 1,
      plainText: 'Hello world',
    });
    expect(note.content).toBe('<p>Hello <b>world</b></p>');

    const items = await ctx.services.notes.listNotes({ status: 'active' });
    expect(items).toHaveLength(1);
    expect(items[0]).not.toHaveProperty('content');
    expect(items[0].id).toBe(id);
  });

  it('rejects an empty note and never creates a completed note implicitly', async () => {
    await expect(
      ctx.services.notes.createNote({ title: '  ', content: '<p> </p>', timestamp: BASE }),
    ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION_ERROR });

    const id = await ctx.services.notes.createNote({
      title: 'active',
      content: 'text',
      state: 0,
      timestamp: BASE,
    });
    const note = await ctx.services.notes.getNote(id);
    expect(note.state).toBe(1);
  });

  it('allows a note whose body contains only a resource image', async () => {
    const id = await ctx.services.notes.createNote({
      title: '',
      content: '<p></p><img data-resource-id="1" alt="photo">',
      timestamp: BASE,
    });
    const note = await ctx.services.notes.getNote(id);
    expect(note).toMatchObject({ title: '', plainText: '', state: 1 });
  });

  it('supports active/completed/all filters, pinning, pagination and literal LIKE search', async () => {
    const ids = [];
    for (let index = 0; index < 3; index += 1) {
      ids.push(
        await ctx.services.notes.createNote({
          title: `note ${index + 1}`,
          content: index === 1 ? '<p>100% done</p>' : `<p>body ${index + 1}</p>`,
          timestamp: BASE + index * 1000,
        }),
      );
    }

    let items = await ctx.services.notes.listNotes({ status: 'active', page: 1, pageSize: 2 });
    expect(items.map((item) => item.id)).toEqual([ids[2], ids[1]]);
    items = await ctx.services.notes.listNotes({ status: 'active', page: 2, pageSize: 2 });
    expect(items.map((item) => item.id)).toEqual([ids[0]]);

    await ctx.services.notes.setCompleted(ids[1], true);
    items = await ctx.services.notes.listNotes({ status: 'active' });
    expect(items.map((item) => item.id)).toEqual([ids[2], ids[0]]);
    items = await ctx.services.notes.listNotes({ status: 'completed' });
    expect(items.map((item) => item.id)).toEqual([ids[1]]);
    items = await ctx.services.notes.listNotes({ status: 'all' });
    expect(items.map((item) => item.id)).toEqual([ids[2], ids[1], ids[0]]);

    await ctx.services.notes.setPinned(ids[0], true, BASE + 9000);
    items = await ctx.services.notes.listNotes({ status: 'active' });
    expect(items.map((item) => item.id)).toEqual([ids[0], ids[2]]);

    items = await ctx.services.notes.listNotes({ status: 'all', keyword: '%' });
    expect(items.map((item) => item.id)).toEqual([ids[1]]);
    items = await ctx.services.notes.listNotes({ status: 'all', keyword: '_' });
    expect(items).toEqual([]);

    // Content remains searchable when an old row has no PlainText yet.
    await ctx.db.execute('UPDATE "note" SET "PlainText" = NULL WHERE "Id" = ?', [ids[0]]);
    items = await ctx.services.notes.listNotes({ status: 'all', keyword: 'body 1' });
    expect(items.map((item) => item.id)).toEqual([ids[0]]);
  });

  it('moves a note between knowledge-base/category locations and derives category paths', async () => {
    const kb = await ctx.services.knowledgeBases.createKnowledgeBase({
      title: 'KB One',
      content: 'description',
      categories: [{ name: 'Cat A' }, { name: 'Cat B' }],
      timestamp: BASE,
    });
    const [catA, catB] = kb.categoryIds;

    const noteId = await ctx.services.notes.createNote({
      title: 'filed note',
      content: '<p>body</p>',
      categoryId: catA,
      timestamp: BASE + 1000,
    });
    let note = await ctx.services.notes.getNote(noteId);
    expect(note).toMatchObject({ parentId: kb.id, categoryId: catA, categoryPath: 'KB One/Cat A' });

    await ctx.services.notes.moveNote(noteId, { parentId: kb.id, categoryId: catB });
    note = await ctx.services.notes.getNote(noteId);
    expect(note.categoryPath).toBe('KB One/Cat B');

    let categories = await ctx.services.categories.listByKnowledgeBase(kb.id);
    expect(categories.map((item) => [item.name, item.totalNotes])).toEqual([
      ['Cat A', 0],
      ['Cat B', 1],
    ]);
    expect((await ctx.services.knowledgeBases.getKnowledgeBase(kb.id)).totalNotes).toBe(1);

    await ctx.services.categories.updateCategory(catB, { name: 'Renamed B' });
    note = await ctx.services.notes.getNote(noteId);
    expect(note.categoryPath).toBe('KB One/Renamed B');

    const kb2 = await ctx.services.knowledgeBases.createKnowledgeBase({
      title: 'KB Two',
      categories: [{ name: 'Cat C' }],
      timestamp: BASE + 2000,
    });
    await expect(
      ctx.services.notes.createNote({
        title: 'wrong category',
        categoryId: catA,
        parentId: kb2.id,
        timestamp: BASE + 3000,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CATEGORY_NOT_IN_KNOWLEDGE_BASE });
    await expect(
      ctx.services.notes.createNote({
        title: 'missing category',
        categoryId: 9999,
        timestamp: BASE + 3000,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CATEGORY_NOT_FOUND });
  });

  it('creates a knowledge base and categories atomically and supports an uncategorized KB note', async () => {
    const kb = await ctx.services.knowledgeBases.createKnowledgeBase({
      title: 'Atomic KB',
      content: 'desc',
      categories: [{ name: 'One' }, { name: 'Two' }],
      timestamp: BASE,
    });

    expect(kb.id).toBeGreaterThan(0);
    expect(kb.categoryIds).toHaveLength(2);
    const list = await ctx.services.knowledgeBases.listKnowledgeBases();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ title: 'Atomic KB', totalNotes: 0 });
    expect(await ctx.services.categories.listByKnowledgeBase(kb.id)).toHaveLength(2);

    const noteId = await ctx.services.notes.createNote({
      title: 'uncategorized in KB',
      content: 'body',
      parentId: kb.id,
      timestamp: BASE + 1000,
    });
    const note = await ctx.services.notes.getNote(noteId);
    expect(note).toMatchObject({
      parentId: kb.id,
      categoryId: 0,
      categoryPath: 'Atomic KB/未分类',
    });

    await expect(
      ctx.services.knowledgeBases.createKnowledgeBase({
        title: 'bad',
        categories: [{ name: ' ' }],
        timestamp: BASE,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION_ERROR });
  });

  it('enforces category/KB delete rules and hides soft-deleted items', async () => {
    const kb = await ctx.services.knowledgeBases.createKnowledgeBase({
      title: 'KB',
      categories: [{ name: 'Cat' }],
      timestamp: BASE,
    });
    const [catId] = kb.categoryIds;
    const noteId = await ctx.services.notes.createNote({
      title: 'note',
      content: 'body',
      categoryId: catId,
      timestamp: BASE + 1000,
    });

    await expect(ctx.services.knowledgeBases.deleteKnowledgeBase(kb.id)).rejects.toMatchObject({
      code: ErrorCodes.KNOWLEDGE_BASE_NOT_EMPTY,
    });
    await expect(ctx.services.categories.deleteCategory(catId)).rejects.toMatchObject({
      code: ErrorCodes.CATEGORY_NOT_EMPTY,
    });

    await ctx.services.notes.deleteNote(noteId);
    await expect(ctx.services.notes.getNote(noteId)).resolves.toBeNull();

    await ctx.services.categories.deleteCategory(catId);
    await expect(ctx.services.categories.deleteCategory(catId)).rejects.toMatchObject({
      code: ErrorCodes.CATEGORY_NOT_FOUND,
    });
    await expect(ctx.services.categories.listByKnowledgeBase(kb.id)).resolves.toEqual([]);

    await ctx.services.knowledgeBases.deleteKnowledgeBase(kb.id);
    await expect(ctx.services.knowledgeBases.listKnowledgeBases()).resolves.toEqual([]);
    await expect(ctx.services.knowledgeBases.deleteKnowledgeBase(kb.id)).rejects.toMatchObject({
      code: ErrorCodes.KNOWLEDGE_BASE_NOT_FOUND,
    });
  });

  it('separates note completion from soft deletion', async () => {
    const noteId = await ctx.services.notes.createNote({
      title: 'completed then deleted',
      content: 'body',
      timestamp: BASE,
    });
    await ctx.services.notes.setCompleted(noteId, true);
    const deletedAt = BASE + 5000;
    await ctx.services.notes.deleteNote(noteId, deletedAt);

    await expect(ctx.services.notes.getNote(noteId)).resolves.toBeNull();
    const raw = await ctx.repositories.notes.getRaw(noteId);
    expect(raw).toMatchObject({
      Id: noteId,
      State: 0,
      DeletedAt: deletedAt,
    });
    await expect(ctx.services.notes.deleteNote(noteId)).rejects.toMatchObject({
      code: ErrorCodes.NOT_FOUND,
    });
  });

  it('lists and restores trashed notes, falling back when the location is gone', async () => {
    const kb = await ctx.services.knowledgeBases.createKnowledgeBase({
      title: '回收站知识库',
      categories: [{ name: '原分类' }],
      timestamp: BASE,
    });
    const categoryId = kb.categoryIds[0];
    const noteId = await ctx.services.notes.createNote({
      title: '回收站笔记',
      content: 'body',
      categoryId,
      timestamp: BASE + 1,
    });
    await ctx.services.notes.deleteNote(noteId, BASE + 2);

    expect(await ctx.services.notes.listDeletedNotes()).toEqual([
      {
        id: noteId,
        title: '回收站笔记',
        createTime: expect.any(String),
        deletedAt: BASE + 2,
        state: 1,
      },
    ]);

    await ctx.services.categories.deleteCategory(categoryId);
    await ctx.services.knowledgeBases.deleteKnowledgeBase(kb.id);
    await expect(ctx.services.notes.restoreNote(noteId)).resolves.toMatchObject({
      parentId: 0,
      categoryId: 0,
    });
    await expect(ctx.services.notes.getNote(noteId)).resolves.toMatchObject({
      title: '回收站笔记',
      parentId: 0,
      categoryId: 0,
      categoryPath: '未分类',
    });
    expect(await ctx.services.notes.listDeletedNotes()).toEqual([]);
  });

  it('permanently deletes only trashed notes and clears their resource references', async () => {
    const noteId = await ctx.services.notes.createNote({
      title: '待永久删除',
      content: 'body',
      timestamp: BASE,
    });
    const resource = await ctx.services.resources.importBytes(
      new Uint8Array([5, 6, 7]),
      { kind: 'file', originalName: 'permanent.bin' },
    );
    await ctx.services.resources.replaceNoteResources(noteId, [resource.id]);
    await expect(ctx.services.notes.permanentlyDeleteNote(noteId)).rejects.toMatchObject({
      code: ErrorCodes.NOT_FOUND,
    });

    await ctx.services.notes.deleteNote(noteId, BASE + 3);
    await expect(ctx.services.notes.permanentlyDeleteNote(noteId)).resolves.toMatchObject({
      rowsAffected: 1,
    });
    expect(await ctx.repositories.resources.countReferences(resource.id)).toBe(0);
    await expect(ctx.services.notes.permanentlyDeleteNote(noteId)).rejects.toMatchObject({
      code: ErrorCodes.NOT_FOUND,
    });
  });

  it('updates content and location without changing completion state or creation date', async () => {
    const id = await ctx.services.notes.createNote({
      title: 'original',
      content: 'first',
      timestamp: BASE,
    });
    await ctx.services.notes.setCompleted(id, true);
    const original = await ctx.services.notes.getNote(id);

    await ctx.services.notes.updateNote(id, {
      title: '',
      content: '<p>replacement</p>',
      timestamp: BASE + 86_400_000,
    });
    const updated = await ctx.services.notes.getNote(id);
    expect(updated.title).toBe('replacement');
    expect(updated.state).toBe(0);
    expect(updated.year).toBe(original.year);
    expect(updated.month).toBe(original.month);
    expect(updated.day).toBe(original.day);
  });

  it('updates reader content without changing title, state, or creation date', async () => {
    const id = await ctx.services.notes.createNote({
      title: 'keep title',
      content: 'body',
      timestamp: BASE,
    });
    await ctx.services.notes.setCompleted(id, true);
    const before = await ctx.services.notes.getNote(id);

    await ctx.services.notes.updateContent(id, {
      content: '<p>task checked</p>',
      contentVersion: 1,
      timestamp: BASE + 5000,
    });
    const after = await ctx.services.notes.getNote(id);
    expect(after.title).toBe('keep title');
    expect(after.state).toBe(0);
    expect(after.contentVersion).toBe(1);
    expect(after.plainText).toBe('task checked');
    expect(after.timestamp).toBe(BASE + 5000);
    expect(after.year).toBe(before.year);
    expect(after.month).toBe(before.month);
    expect(after.day).toBe(before.day);
  });

  it('finds converted notes that still contain local legacy source placeholders', async () => {
    const localFile = await ctx.services.notes.createNote({
      title: 'local file placeholder',
      content: '<p>note</p><img data-source-url="file:///legacy/a.jpg">',
      contentVersion: 1,
      timestamp: BASE,
    });
    const localContent = await ctx.services.notes.createNote({
      title: 'content placeholder',
      content: '<img data-source-url="content://legacy/b.png">',
      contentVersion: 1,
      timestamp: BASE + 1,
    });
    const localPath = await ctx.services.notes.createNote({
      title: 'absolute path placeholder',
      content: '<img data-source-url="/legacy/c.png">',
      contentVersion: 1,
      timestamp: BASE + 2,
    });
    const remote = await ctx.services.notes.createNote({
      title: 'remote placeholder',
      content: '<img data-source-url="https://example.com/c.png">',
      contentVersion: 1,
      timestamp: BASE + 3,
    });
    await ctx.services.notes.createNote({
      title: 'unconverted legacy note',
      content: '<img data-source-url="file:///legacy/d.jpg">',
      contentVersion: 0,
      timestamp: BASE + 4,
    });

    const notes = await ctx.repositories.notes.listNotesWithLocalLegacySourceUrls({
      limit: 20,
    });
    expect(notes.map((note) => note.id)).toEqual([localFile, localContent, localPath]);
    expect(await ctx.repositories.notes.countNotesWithLocalLegacySourceUrls()).toBe(3);
    const remoteNotes = await ctx.repositories.notes.listNotesWithRemoteLegacySourceUrls({
      limit: 20,
    });
    expect(remoteNotes.map((note) => note.id)).toEqual([remote]);
  });

  it('persists boolean settings', async () => {
    expect(await ctx.services.settings.getBoolean('openFingerprint')).toBe(false);
    await ctx.services.settings.setBoolean('openFingerprint', true);
    expect(await ctx.services.settings.getBoolean('openFingerprint')).toBe(true);
    await ctx.services.settings.remove('openFingerprint');
    expect(await ctx.services.settings.getBoolean('openFingerprint', true)).toBe(true);
  });
});
