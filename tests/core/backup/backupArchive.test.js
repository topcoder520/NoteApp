// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { createSqlJsTestDb } from '../../helpers/sqlJsTestDb.js';
import { runMigrations } from '../../../src/core/db/migrations.js';
import { createDataLayer } from '../../../src/core/data/createDataLayer.js';
import {
  BACKUP_FORMAT,
  parseBackupArchive,
  createBackupArchive,
  createBackupPlan,
  parseBackupDocuments,
  buildBackupResourceExpectations,
  restoreBackupArchive,
  restoreExtractedBackup,
} from '../../../src/core/backup/backupArchive.js';
import {
  AUTO_BACKUP_MAX_BYTES,
  autoBackupIsDue,
  autoBackupNamesToPrune,
  autoBackupStoragePlan,
  buildAutoBackupName,
  normalizeAutoBackupMaxBytes,
  normalizeAutoBackupRetention,
  parseAutoBackupTime,
  sortAutoBackupNames,
} from '../../../src/core/backup/backupNaming.js';

const BASE = new Date(2025, 0, 2, 3, 4, 0, 0).getTime();

class MemoryResourceStore {
  constructor() {
    this.files = new Map();
  }

  async put(relPath, bytes) {
    this.files.set(relPath, new Uint8Array(bytes));
  }

  async readBytes(relPath) {
    const bytes = this.files.get(relPath);
    if (!bytes) throw new Error(`Resource not found: ${relPath}`);
    return bytes;
  }

  async remove(relPath) {
    this.files.delete(relPath);
  }

  async listPaths() {
    return [...this.files.keys()];
  }
}

async function setup() {
  const db = await createSqlJsTestDb();
  await runMigrations(db);
  const resourceStore = new MemoryResourceStore();
  const context = createDataLayer(db, { resourceStore });
  return { db, resourceStore, ...context };
}

function minimalArchive(manifestOverrides = {}) {
  return zipSync({
    'manifest.json': strToU8(JSON.stringify({
      format: BACKUP_FORMAT,
      formatVersion: 1,
      schemaVersion: 999,
      ...manifestOverrides,
    })),
    'database.json': strToU8(JSON.stringify({
      schemaVersion: 999,
      tables: {},
    })),
  });
}

function legacyV1Archive() {
  return zipSync({
    'manifest.json': strToU8(JSON.stringify({
      format: BACKUP_FORMAT,
      formatVersion: 1,
      schemaVersion: 1,
      appVersion: '1.9.0',
      kind: 'manual',
      createdAt: BASE,
      counts: { note: 2, note_category: 2 },
      missingResources: [],
    })),
    'database.json': strToU8(JSON.stringify({
      schemaVersion: 1,
      tables: {
        note: [
          {
            Id: 1,
            ParentId: 0,
            SType: 0,
            Title: '旧版已完成笔记',
            Category: '',
            note_category_Id: 0,
            Content: '<p>old completed</p>',
            CreateTime: '2024年1月1日 00:00',
            State: 0,
            Year: 2024,
            Month: 1,
            Day: 1,
            Sort: 1,
            Timestamp: BASE,
          },
          {
            Id: 2,
            ParentId: 0,
            SType: 1,
            Title: '旧版已删除知识库',
            Category: '',
            note_category_Id: 0,
            Content: 'old deleted knowledge base',
            CreateTime: '2024年1月1日 00:00',
            State: 0,
            Year: 2024,
            Month: 1,
            Day: 1,
            Sort: 1,
            Timestamp: BASE + 20,
          },
        ],
        note_category: [
          {
            Id: 10,
            CName: '旧版分类',
            Timestamp: BASE + 10,
            note_Id: 2,
            Des: '',
            CreateTime: '2024年1月1日 00:00',
            State: 1,
          },
          {
            Id: 11,
            CName: '旧版已删除分类',
            Timestamp: BASE + 30,
            note_Id: 2,
            Des: '',
            CreateTime: '2024年1月1日 00:00',
            State: 0,
          },
        ],
        note_version: [],
      },
    })),
  });
}

describe('zip backup archive', () => {
  let ctx;

  beforeEach(async () => {
    ctx = await setup();
  });

  it('round-trips notes, knowledge bases, resources, references and settings', async () => {
    const noteId = await ctx.services.notes.createNote({
      title: '备份笔记',
      content: '<p>hello backup</p>',
      timestamp: BASE,
    });
    const resource = await ctx.services.resources.importBytes(
      new Uint8Array([1, 2, 3, 4]),
      { kind: 'image', mime: 'image/png', originalName: 'pic.png' },
    );
    await ctx.services.resources.replaceNoteResources(noteId, [resource.id]);
    await ctx.services.settings.setBoolean('openFingerprint', true);
    const kb = await ctx.services.knowledgeBases.createKnowledgeBase({
      title: '备份知识库',
      content: 'description',
      categories: [{ name: '分类甲' }],
      timestamp: BASE + 10,
    });

    const archive = await createBackupArchive({
      db: ctx.db,
      lock: ctx.lock,
      storage: ctx.resourceStore,
      kind: 'auto',
      now: BASE + 20,
    });
    expect(archive.manifest).toMatchObject({
      format: BACKUP_FORMAT,
      kind: 'auto',
      counts: { note: 2, note_category: 1, resource: 1, note_resource: 1 },
    });

    const temporaryId = await ctx.services.notes.createNote({
      title: '备份后新增',
      content: '<p>temporary</p>',
      timestamp: BASE + 30,
    });
    await ctx.services.settings.setBoolean('openFingerprint', false);
    ctx.resourceStore.files.clear();

    const result = await restoreBackupArchive({
      input: archive.bytes,
      db: ctx.db,
      lock: ctx.lock,
      storage: ctx.resourceStore,
    });

    expect(result.restoredResources).toBe(1);
    expect((await ctx.services.notes.getNote(noteId))?.title).toBe('备份笔记');
    expect((await ctx.services.notes.getNote(noteId))?.content).toContain('hello backup');
    expect(await ctx.services.settings.getBoolean('openFingerprint')).toBe(true);
    expect((await ctx.services.knowledgeBases.getKnowledgeBase(kb.id))?.title).toBe('备份知识库');
    expect(await ctx.repositories.categories.listByKnowledgeBase(kb.id)).toHaveLength(1);
    expect(await ctx.resourceStore.readBytes(resource.relPath)).toEqual(
      new Uint8Array([1, 2, 3, 4]),
    );
    expect(await ctx.services.notes.getNote(temporaryId)).toBeNull();
    expect(await ctx.repositories.notes.list({ status: 'all' })).toHaveLength(1);
  });

  it('removes old resource files that are no longer referenced after restore', async () => {
    const noteId = await ctx.services.notes.createNote({
      title: '保留的资源',
      content: '<p>keep</p>',
      timestamp: BASE,
    });
    const kept = await ctx.services.resources.importBytes(
      new Uint8Array([1, 2, 3]),
      { kind: 'image', mime: 'image/png', originalName: 'keep.png' },
    );
    await ctx.services.resources.replaceNoteResources(noteId, [kept.id]);
    const archive = await createBackupArchive({
      db: ctx.db,
      lock: ctx.lock,
      storage: ctx.resourceStore,
      now: BASE,
    });

    const laterNote = await ctx.services.notes.createNote({
      title: '恢复后应消失',
      content: '<p>temporary</p>',
      timestamp: BASE + 1000,
    });
    const stale = await ctx.services.resources.importBytes(
      new Uint8Array([9, 8, 7, 6]),
      { kind: 'file', originalName: 'stale.txt' },
    );
    await ctx.services.resources.replaceNoteResources(laterNote, [stale.id]);
    expect(ctx.resourceStore.files.has(stale.relPath)).toBe(true);

    const result = await restoreBackupArchive({
      input: archive.bytes,
      db: ctx.db,
      lock: ctx.lock,
      storage: ctx.resourceStore,
    });

    expect(result.removedResourceFiles).toBe(1);
    expect(result.cleanupFailures).toEqual([]);
    expect(ctx.resourceStore.files.has(stale.relPath)).toBe(false);
    expect(ctx.resourceStore.files.has(kept.relPath)).toBe(true);
  });

  it('stores already-compressed resources without deflate and compresses text resources', async () => {
    const noteId = await ctx.services.notes.createNote({
      title: '压缩策略',
      content: '<p>compression</p>',
      timestamp: BASE,
    });
    const image = await ctx.services.resources.importBytes(
      new Uint8Array([1, 2, 3, 4, 5]),
      { kind: 'image', mime: 'image/png', originalName: 'photo.png' },
    );
    const text = await ctx.services.resources.importBytes(
      strToU8('compressible text '.repeat(100)),
      { kind: 'file', mime: 'text/plain', originalName: 'notes.txt' },
    );
    await ctx.services.resources.replaceNoteResources(noteId, [image.id, text.id]);

    const archive = await createBackupArchive({
      db: ctx.db,
      lock: ctx.lock,
      storage: ctx.resourceStore,
      now: BASE,
    });
    const methods = {};
    unzipSync(archive.bytes, {
      filter: (file) => {
        methods[file.name] = file.compression;
        return true;
      },
    });

    expect(methods[`resources/${image.relPath}`]).toBe(0);
    expect(methods[`resources/${text.relPath}`]).toBe(8);
  });

  it('rejects a backup with an incompatible database version', () => {
    expect(() => parseBackupArchive(minimalArchive())).toThrow('备份数据库版本不兼容');
  });

  it('restores a schema v1 archive and migrates its legacy state semantics', async () => {
    await ctx.services.notes.createNote({
      title: '当前数据应被替换',
      content: '<p>temporary</p>',
      timestamp: BASE,
    });

    const result = await restoreBackupArchive({
      input: legacyV1Archive(),
      db: ctx.db,
      lock: ctx.lock,
      storage: ctx.resourceStore,
    });

    expect(result.manifest.schemaVersion).toBe(1);
    expect(await ctx.repositories.notes.getRaw(1)).toMatchObject({
      Id: 1,
      SType: 0,
      State: 0,
      DeletedAt: 0,
      PlainText: 'old completed',
      ContentVersion: 0,
    });
    expect(await ctx.db.get('SELECT "State", "DeletedAt" FROM "note" WHERE "Id" = ?', [2]))
      .toEqual({ State: 1, DeletedAt: BASE + 20 });
    expect(await ctx.db.get(
      'SELECT "State", "DeletedAt" FROM "note_category" WHERE "Id" = ?',
      [10],
    )).toEqual({ State: 1, DeletedAt: 0 });
    expect(await ctx.db.get(
      'SELECT "State", "DeletedAt" FROM "note_category" WHERE "Id" = ?',
      [11],
    )).toEqual({ State: 1, DeletedAt: BASE + 30 });
    expect(await ctx.repositories.notes.list({ status: 'all' })).toHaveLength(1);
  });

  it('rejects a backup whose resource bytes no longer match the recorded hash', async () => {
    const noteId = await ctx.services.notes.createNote({
      title: '资源笔记',
      content: '<p>resource</p>',
      timestamp: BASE,
    });
    const resource = await ctx.services.resources.importBytes(
      new Uint8Array([9, 8, 7]),
      { kind: 'file', mime: 'application/pdf', originalName: 'doc.pdf' },
    );
    await ctx.services.resources.replaceNoteResources(noteId, [resource.id]);
    const archive = await createBackupArchive({
      db: ctx.db,
      lock: ctx.lock,
      storage: ctx.resourceStore,
      kind: 'manual',
      now: BASE,
    });
    const entries = unzipSync(archive.bytes);
    const resourceEntry = `resources/${resource.relPath}`;
    entries[resourceEntry][0] ^= 0xff;
    const tampered = zipSync(entries);

    await expect(restoreBackupArchive({
      input: tampered,
      db: ctx.db,
      lock: ctx.lock,
      storage: ctx.resourceStore,
    })).rejects.toThrow('备份资源校验失败');
  });

  it('builds a metadata-only backup plan without reading resource bytes', async () => {
    const noteId = await ctx.services.notes.createNote({
      title: 'plan note',
      content: '<p>plan</p>',
      timestamp: BASE,
    });
    const resource = await ctx.services.resources.importBytes(
      new Uint8Array([1, 2, 3, 4]),
      { kind: 'image', mime: 'image/png', originalName: 'pic.png' },
    );
    await ctx.services.resources.replaceNoteResources(noteId, [resource.id]);
    ctx.resourceStore.readBytes = async () => {
      throw new Error('resource bytes must not be read while planning');
    };

    const plan = await createBackupPlan({
      db: ctx.db,
      lock: ctx.lock,
      storage: ctx.resourceStore,
      kind: 'manual',
      now: BASE,
    });

    expect(plan.manifest).toMatchObject({
      format: BACKUP_FORMAT,
      kind: 'manual',
      counts: { note: 1, resource: 1, note_resource: 1 },
      missingResources: [],
    });
    expect(plan.resources).toEqual([{ relPath: resource.relPath, store: true }]);
    const parsed = parseBackupDocuments({
      manifest: plan.manifest,
      database: plan.database,
    });
    expect(parsed.tables.note).toHaveLength(1);
    expect(buildBackupResourceExpectations({
      tables: parsed.tables,
      manifest: plan.manifest,
    })).toEqual([{
      relPath: resource.relPath,
      sha256: resource.sha256,
      byteSize: resource.byteSize,
      required: true,
    }]);
  });

  it('marks missing resource files in the plan and makes them optional for extraction', async () => {
    const resource = await ctx.services.resources.importBytes(
      new Uint8Array([5, 6, 7]),
      { kind: 'file', mime: 'application/pdf', originalName: 'missing.pdf' },
    );
    ctx.resourceStore.files.clear();

    const plan = await createBackupPlan({
      db: ctx.db,
      lock: ctx.lock,
      storage: ctx.resourceStore,
      kind: 'manual',
      now: BASE,
    });

    expect(plan.resources).toEqual([]);
    expect(plan.manifest.missingResources).toEqual([resource.relPath]);
    const parsed = parseBackupDocuments({
      manifest: plan.manifest,
      database: plan.database,
    });
    expect(buildBackupResourceExpectations({
      tables: parsed.tables,
      manifest: plan.manifest,
    })[0]).toMatchObject({ relPath: resource.relPath, required: false });
  });

  it('restores extracted tables and removes resource files replaced by the backup', async () => {
    const keptNote = await ctx.services.notes.createNote({
      title: 'kept note',
      content: '<p>kept</p>',
      timestamp: BASE,
    });
    const keptResource = await ctx.services.resources.importBytes(
      new Uint8Array([1, 1, 1]),
      { kind: 'image', mime: 'image/png', originalName: 'kept.png' },
    );
    await ctx.services.resources.replaceNoteResources(keptNote, [keptResource.id]);
    const plan = await createBackupPlan({
      db: ctx.db,
      lock: ctx.lock,
      storage: ctx.resourceStore,
      kind: 'manual',
      now: BASE,
    });

    const removedNote = await ctx.services.notes.createNote({
      title: 'newer note',
      content: '<p>newer</p>',
      timestamp: BASE + 10,
    });
    const removedResource = await ctx.services.resources.importBytes(
      new Uint8Array([2, 2, 2]),
      { kind: 'file', mime: 'application/pdf', originalName: 'newer.pdf' },
    );
    await ctx.services.resources.replaceNoteResources(removedNote, [removedResource.id]);
    const parsed = parseBackupDocuments({
      manifest: plan.manifest,
      database: plan.database,
    });

    const result = await restoreExtractedBackup({
      tables: parsed.tables,
      manifest: parsed.manifest,
      db: ctx.db,
      lock: ctx.lock,
      storage: ctx.resourceStore,
    });

    expect(result.removedResourceFiles).toBe(1);
    expect((await ctx.services.notes.getNote(keptNote))?.title).toBe('kept note');
    expect(await ctx.services.notes.getNote(removedNote)).toBeNull();
    expect(ctx.resourceStore.files.has(keptResource.relPath)).toBe(true);
    expect(ctx.resourceStore.files.has(removedResource.relPath)).toBe(false);
  });
});

describe('automatic backup naming', () => {
  it('parses, sorts and checks the 24-hour interval', () => {
    const now = Date.UTC(2026, 11, 21, 10, 0, 0);
    const older = buildAutoBackupName(new Date(now - 25 * 60 * 60 * 1000));
    const recent = buildAutoBackupName(new Date(now - 23 * 60 * 60 * 1000));
    expect(parseAutoBackupTime(recent)).toBe(now - 23 * 60 * 60 * 1000);
    expect(sortAutoBackupNames([older, recent])).toEqual([recent, older]);
    expect(autoBackupIsDue([], now)).toBe(true);
    expect(autoBackupIsDue([older], now)).toBe(true);
    expect(autoBackupIsDue([recent], now)).toBe(false);
  });

  it('keeps only the newest seven automatic backups', () => {
    const names = Array.from({ length: 9 }, (_, index) => (
      buildAutoBackupName(new Date(Date.UTC(2026, 0, index + 1)))
    ));
    expect(autoBackupNamesToPrune(names)).toHaveLength(2);
    expect(autoBackupNamesToPrune(names)).toEqual([names[1], names[0]]);
  });

  it('prunes automatic backups by count and total size while keeping the newest', () => {
    const names = Array.from({ length: 5 }, (_, index) => (
      buildAutoBackupName(new Date(Date.UTC(2026, 0, index + 1)))
    ));
    const sizes = Object.fromEntries(names.map((name) => [name, 100]));

    expect(autoBackupStoragePlan({ names, sizes, keep: 3, maxBytes: 0 }))
      .toEqual([names[1], names[0]]);
    expect(autoBackupStoragePlan({ names, sizes, keep: 7, maxBytes: 250 }))
      .toEqual([names[2], names[1], names[0]]);
    expect(autoBackupStoragePlan({ names, sizes, keep: 7, maxBytes: 50 }))
      .toEqual([names[3], names[2], names[1], names[0]]);
  });

  it('normalizes automatic backup policy settings', () => {
    expect(normalizeAutoBackupRetention('3')).toBe(3);
    expect(normalizeAutoBackupRetention('0')).toBe(7);
    expect(normalizeAutoBackupRetention('99')).toBe(7);
    expect(normalizeAutoBackupMaxBytes('0')).toBe(0);
    expect(normalizeAutoBackupMaxBytes('-1')).toBe(AUTO_BACKUP_MAX_BYTES);
    expect(normalizeAutoBackupMaxBytes('')).toBe(AUTO_BACKUP_MAX_BYTES);
  });
});
