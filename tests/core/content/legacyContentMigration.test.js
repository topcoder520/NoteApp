// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createContentCodec } from '../../../src/core/content/codec.js';
import { migratePendingLegacyNotes } from '../../../src/core/content/legacyContentMigration.js';
import { createDataLayer } from '../../../src/core/data/createDataLayer.js';
import { runMigrations } from '../../../src/core/db/migrations.js';
import { createSqlJsTestDb } from '../../helpers/sqlJsTestDb.js';
import { MemoryResourceStore } from '../../helpers/memoryResourceStore.js';

const BASE = new Date(2025, 0, 2, 3, 4, 0, 0).getTime();

async function setup() {
  const db = await createSqlJsTestDb();
  await runMigrations(db);
  const store = new MemoryResourceStore();
  return { db, store, ...createDataLayer(db, { resourceStore: store }) };
}

function legacyHtml(path = '/legacy') {
  return `<p>迁移正文 <font color="#C4927A">颜色</font></p>
    <div class="checkdiv checkdivChecked">
      <input type="checkbox" class="checkbox" checked>
      <span>旧版待办</span>
    </div>
    <div class="appUrl" data-Id="42">旧版引用</div>
    <div class="uploadfile" data-path="${path}/old.pdf">old.pdf</div>
    <div class="photobox"><img src="${path}/photo.jpg" alt="旧图"></div>
    <img src="${path}/missing.png" alt="missing">`;
}

function resolvers(ctx) {
  return {
    resolveImage: async (src) => {
      if (src.endsWith('missing.png')) return null;
      const resource = await ctx.services.resources.importBytes(
        new TextEncoder().encode(`image:${src}`),
        {
          kind: 'image',
          mime: 'image/png',
          originalName: 'photo.png',
        },
      );
      return { resourceId: resource.id };
    },
    resolveFile: async (path) => {
      const resource = await ctx.services.resources.importBytes(
        new TextEncoder().encode(`file:${path}`),
        {
          kind: 'file',
          mime: 'application/pdf',
          originalName: 'old.pdf',
        },
      );
      return { resourceId: resource.id, mime: 'application/pdf' };
    },
  };
}

describe('legacy content migration', () => {
  let ctx;

  beforeEach(async () => {
    ctx = await setup();
  });

  it('converts legacy HTML and imports resource references atomically', async () => {
    const noteId = await ctx.services.notes.createNote({
      title: '旧格式',
      content: legacyHtml(),
      contentVersion: 0,
      timestamp: BASE,
    });
    const before = await ctx.services.notes.getNote(noteId);

    const result = await migratePendingLegacyNotes({
      repositories: ctx.repositories,
      lock: ctx.lock,
      codec: createContentCodec(),
      ...resolvers(ctx),
      limit: 10,
    });

    expect(result.results).toEqual([
      expect.objectContaining({ id: noteId, status: 'migrated' }),
    ]);
    const after = await ctx.services.notes.getNote(noteId);
    expect(after.contentVersion).toBe(1);
    expect(after.timestamp).toBe(before.timestamp);
    expect(after.title).toBe('旧格式');
    expect(after.content).toContain('data-type="taskList"');
    expect(after.content).toContain('data-checked="true"');
    expect(after.content).toContain('data-resource-id="');
    expect(after.content).toContain('data-attachment-name="old.pdf"');
    expect(after.content).toContain('href="appnote:Id=42"');
    expect(after.content).toContain('data-source-url="/legacy/missing.png"');
    expect(after.content).not.toContain('class="checkdiv');
    expect(after.content).not.toMatch(/<img[^>]+src=/);
    expect(after.plainText).toContain('迁移正文');
    expect(after.plainText).toContain('旧版待办');
    expect(after.plainText).toContain('old.pdf');

    const resources = await ctx.repositories.resources.listForNote(noteId);
    expect(resources).toHaveLength(2);
    expect(resources.map((item) => item.kind).sort()).toEqual(['file', 'image']);
  });

  it('does not report already-new notes or knowledge-base rows as pending', async () => {
    const legacyId = await ctx.services.notes.createNote({
      title: '待迁移',
      content: '<p>legacy</p>',
      contentVersion: 0,
    });
    await ctx.services.notes.createNote({
      title: '新格式',
      content: '<p>new</p>',
      contentVersion: 1,
    });
    const kb = await ctx.services.knowledgeBases.createKnowledgeBase({
      title: '旧知识库',
      categories: [],
    });

    const pending = await ctx.repositories.notes.listPendingContentMigration({ limit: 20 });
    expect(pending.map((item) => item.id)).toEqual([legacyId]);
    expect(await ctx.repositories.notes.countPendingContentMigration()).toBe(1);
    expect(kb.id).toBeGreaterThan(0);
  });

  it('skips a note edited by the legacy editor while conversion is running', async () => {
    const noteId = await ctx.services.notes.createNote({
      title: '并发编辑',
      content: '<p>before</p><img src="/legacy/photo.jpg">',
      contentVersion: 0,
    });
    let changed = false;
    const resolveImage = async (src) => {
      if (!changed) {
        changed = true;
        await ctx.services.notes.updateNote(noteId, {
          content: '<p>edited during migration</p>',
        });
      }
      const resource = await ctx.services.resources.importBytes(
        new TextEncoder().encode(`image:${src}`),
        { kind: 'image', mime: 'image/png', originalName: 'photo.png' },
      );
      return { resourceId: resource.id };
    };

    const result = await migratePendingLegacyNotes({
      repositories: ctx.repositories,
      lock: ctx.lock,
      codec: createContentCodec(),
      resolveImage,
      limit: 10,
    });

    expect(result.results[0].status).toBe('skipped');
    const note = await ctx.services.notes.getNote(noteId);
    expect(note.contentVersion).toBe(0);
    expect(note.content).toBe('<p>edited during migration</p>');
    expect(await ctx.repositories.resources.listForNote(noteId)).toEqual([]);
  });
});
