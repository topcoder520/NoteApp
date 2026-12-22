// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { createDataLayer } from '../../src/core/data/createDataLayer.js';
import { runMigrations } from '../../src/core/db/migrations.js';
import { ErrorCodes } from '../../src/core/domain/errors.js';
import { createSqlJsTestDb } from '../helpers/sqlJsTestDb.js';
import { MemoryResourceStore } from '../helpers/memoryResourceStore.js';

async function setup() {
  const db = await createSqlJsTestDb();
  await runMigrations(db);
  const store = new MemoryResourceStore();
  return { db, store, ...createDataLayer(db, { resourceStore: store }) };
}

describe('resource service', () => {
  let ctx;

  beforeEach(async () => {
    ctx = await setup();
  });

  it('imports bytes, derives a safe path, and deduplicates by SHA-256', async () => {
    const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const first = await ctx.services.resources.importBytes(bytes, {
      kind: 'image',
      mime: 'image/png',
      originalName: '../../photo.PNG',
    });
    const second = await ctx.services.resources.importBytes(bytes, {
      kind: 'image',
      mime: 'image/png',
      originalName: 'renamed.png',
    });

    expect(second.id).toBe(first.id);
    expect(first.relPath).toMatch(/^images\/[0-9a-f]{64}\.png$/);
    expect(first.mime).toBe('image/png');
    expect(first.byteSize).toBe(bytes.byteLength);
    expect(ctx.store.files.size).toBe(1);
    expect(Array.from(ctx.store.files.values())[0]).toEqual(bytes);
    expect(first.createdAt).toBeGreaterThan(0);
  });

  it('imports blobs with MIME-derived defaults and reads the bytes back', async () => {
    const blob = new Blob(['hello resource'], { type: 'text/plain' });
    const resource = await ctx.services.resources.importBlob(blob, {
      kind: 'file',
      originalName: 'note.txt',
    });

    expect(resource.relPath).toMatch(/^files\/[0-9a-f]{64}\.txt$/);
    expect(resource.mime).toBe('text/plain');
    const readBack = await ctx.services.resources.readBytes(resource.id);
    expect(new TextDecoder().decode(readBack)).toBe('hello resource');
  });

  it('registers files already stored by the native legacy importer', async () => {
    const bytes = new TextEncoder().encode('directly imported legacy attachment');
    const digest = bytesToHex(sha256(bytes));
    const relPath = `files/${digest}.bin`;
    await ctx.store.put(relPath, bytes);

    const resource = await ctx.services.resources.registerPreparedFile({
      kind: 'file',
      relPath,
      originalName: 'legacy.bin',
      mime: 'application/octet-stream',
      byteSize: bytes.byteLength,
      sha256: digest,
    });

    expect(resource.relPath).toBe(relPath);
    expect(resource.sha256).toBe(digest);
    expect(resource.originalName).toBe('legacy.bin');
    expect(await ctx.services.resources.readBytes(resource.id)).toEqual(bytes);

    const again = await ctx.services.resources.registerPreparedFile({
      kind: 'file',
      relPath,
      originalName: 'legacy.bin',
      mime: 'application/octet-stream',
      byteSize: bytes.byteLength,
      sha256: digest,
    });
    expect(again.id).toBe(resource.id);
    expect(ctx.store.files.size).toBe(1);
  });

  it('rejects empty input and invalid kinds; missing resources have stable errors', async () => {
    await expect(
      ctx.services.resources.importBytes(new Uint8Array(), { kind: 'image' }),
    ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION_ERROR });
    await expect(
      ctx.services.resources.importBytes(new Uint8Array([1]), { kind: 'other' }),
    ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION_ERROR });
    await expect(ctx.services.resources.readBytes(98765)).rejects.toMatchObject({
      code: ErrorCodes.RESOURCE_NOT_FOUND,
    });
  });

  it('tracks note-resource references and updates them transactionally', async () => {
    const noteId = await ctx.services.notes.createNote({ title: 'note', content: 'body' });
    const image = await ctx.services.resources.importBytes(new Uint8Array([1, 2, 3]), {
      kind: 'image',
      mime: 'image/png',
      originalName: 'a.png',
    });
    const file = await ctx.services.resources.importBytes(new Uint8Array([4, 5]), {
      kind: 'file',
      originalName: 'b.txt',
    });

    await ctx.services.resources.replaceNoteResources(noteId, [image.id, file.id, image.id]);
    expect((await ctx.repositories.resources.listForNote(noteId)).map((item) => item.id)).toEqual([
      image.id,
      file.id,
    ]);
    expect(await ctx.repositories.resources.countReferences(image.id)).toBe(1);

    await ctx.services.resources.replaceNoteResources(noteId, [file.id]);
    expect((await ctx.repositories.resources.listForNote(noteId)).map((item) => item.id)).toEqual([
      file.id,
    ]);
    expect(await ctx.repositories.resources.countReferences(image.id)).toBe(0);
  });

  it('only garbage-collects unreferenced resources and removes their files', async () => {
    const noteId = await ctx.services.notes.createNote({ title: 'note', content: 'body' });
    const linked = await ctx.services.resources.importBytes(new Uint8Array([1, 2]), {
      kind: 'image',
      mime: 'image/png',
      originalName: 'linked.png',
    });
    const orphan = await ctx.services.resources.importBytes(new Uint8Array([3, 4]), {
      kind: 'file',
      originalName: 'orphan.txt',
    });
    await ctx.services.resources.replaceNoteResources(noteId, [linked.id]);

    const result = await ctx.services.resources.collectOrphanResources({
      before: Date.now() + 10_000,
    });
    expect(result.removed).toBe(1);
    expect(result.failed).toEqual([]);
    expect(await ctx.services.resources.getResource(linked.id)).not.toBeNull();
    expect(await ctx.services.resources.getResource(orphan.id)).toBeNull();
    expect(await ctx.store.exists(linked.relPath)).toBe(true);
    expect(ctx.store.files.has(orphan.relPath)).toBe(false);
  });

  it('removes storage files with no resource row while keeping tracked files', async () => {
    const tracked = await ctx.services.resources.importBytes(
      new Uint8Array([11, 12]),
      { kind: 'image', mime: 'image/png', originalName: 'tracked.png' },
    );
    await ctx.store.put('images/untracked.png', new Uint8Array([13, 14]));
    const result = await ctx.services.resources.collectUntrackedFiles();

    expect(result).toEqual({ removed: 1, failed: [] });
    expect(await ctx.store.exists(tracked.relPath)).toBe(true);
    expect(await ctx.store.exists('images/untracked.png')).toBe(false);
  });

  it('retries resources whose file removal failed on the next GC pass', async () => {
    const orphan = await ctx.services.resources.importBytes(
      new Uint8Array([21, 22]),
      { kind: 'file', originalName: 'retry.bin' },
    );
    const originalRemove = ctx.store.remove.bind(ctx.store);
    let failFirst = true;
    ctx.store.remove = async (relPath) => {
      if (failFirst) {
        failFirst = false;
        throw new Error('temporary failure');
      }
      return originalRemove(relPath);
    };

    const first = await ctx.services.resources.collectOrphanResources({
      before: Date.now() + 10_000,
    });
    expect(first.removed).toBe(0);
    expect(first.failed).toHaveLength(1);
    expect(await ctx.services.resources.getResource(orphan.id)).not.toBeNull();

    const second = await ctx.services.resources.collectOrphanResources({
      before: Date.now() + 10_000,
    });
    expect(second).toEqual({ removed: 1, failed: [] });
    expect(await ctx.services.resources.getResource(orphan.id)).toBeNull();
    expect(ctx.store.files.has(orphan.relPath)).toBe(false);
  });

  it('extracts resource references from saved HTML and ignores missing ids', async () => {
    const noteId = await ctx.services.notes.createNote({ title: 'note', content: 'body' });
    const image = await ctx.services.resources.importBytes(new Uint8Array([1, 2]), {
      kind: 'image',
      mime: 'image/png',
      originalName: 'a.png',
    });
    const file = await ctx.services.resources.importBytes(new Uint8Array([3, 4]), {
      kind: 'file',
      originalName: 'b.txt',
    });
    const html = `<p>x</p><img data-resource-id="${image.id}"><span class="note-attachment" data-resource-id="${file.id}">b.txt</span><img data-resource-id="99999">`;

    const ids = await ctx.services.resources.syncNoteReferencesFromHtml(noteId, html);
    expect(ids.sort((a, b) => a - b)).toEqual([image.id, file.id].sort((a, b) => a - b));
    expect(
      (await ctx.repositories.resources.listForNote(noteId))
        .map((item) => item.id)
        .sort((a, b) => a - b),
    ).toEqual([image.id, file.id].sort((a, b) => a - b));

    await ctx.services.resources.syncNoteReferencesFromHtml(
      noteId,
      `<img data-resource-id="${image.id}">`,
    );
    expect((await ctx.repositories.resources.listForNote(noteId)).map((item) => item.id)).toEqual([
      image.id,
    ]);
  });
});
