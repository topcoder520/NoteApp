// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { LATEST_SCHEMA_VERSION, runMigrations } from '../../../src/core/db/migrations.js';
import { createSqlJsTestDb } from '../../helpers/sqlJsTestDb.js';

async function tableNames(db) {
  const rows = await db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'");
  return new Set(rows.map((row) => row.name));
}

describe('database migrations', () => {
  it('creates the v2 schema for a new database', async () => {
    const db = await createSqlJsTestDb();

    await expect(db.getSchemaVersion()).resolves.toBe(0);
    await runMigrations(db);

    expect(await db.getSchemaVersion()).toBe(LATEST_SCHEMA_VERSION);
    const tables = await tableNames(db);
    expect([...tables]).toEqual(
      expect.arrayContaining([
        'note',
        'note_category',
        'resource',
        'note_resource',
        'app_setting',
      ]),
    );
    expect(tables.has('note_version')).toBe(false);

    const noteColumns = (await db.query('PRAGMA table_info("note")')).map((row) => row.name);
    expect(noteColumns).toEqual(
      expect.arrayContaining(['DeletedAt', 'PlainText', 'ContentVersion']),
    );
    const categoryColumns = (await db.query('PRAGMA table_info("note_category")')).map(
      (row) => row.name,
    );
    expect(categoryColumns).toContain('DeletedAt');

    const setting = await db.get("SELECT \"Value\" FROM \"app_setting\" WHERE \"Key\" = 'openFingerprint'");
    expect(setting?.Value).toBe('false');
  });

  it('upgrades a v1 database without losing notes and separates completion from deletion', async () => {
    const db = await createSqlJsTestDb();
    await runMigrations(db, { targetVersion: 1 });
    // The v1 app never wrote user_version, so simulate a real v1 database.
    await db.execute('PRAGMA user_version = 0');

    await db.execute(
      `INSERT INTO "note" ("ParentId", "SType", "Title", "Category", "note_category_Id",
        "Content", "CreateTime", "State", "Year", "Month", "Day", "Sort", "Timestamp")
       VALUES (0, 0, 'completed note', '', 0, '<p>done</p>', '2025年1月2日 03:04', 0, 2025, 1, 2, 1, 100)`,
    );
    await db.execute(
      `INSERT INTO "note" ("ParentId", "SType", "Title", "Category", "note_category_Id",
        "Content", "CreateTime", "State", "Year", "Month", "Day", "Sort", "Timestamp")
       VALUES (0, 1, 'deleted knowledge base', '', 0, '', '2025年1月2日 03:04', 0, 2025, 1, 2, 1, 500)`,
    );
    await db.execute(
      `INSERT INTO "note_category" ("CName", "Timestamp", "note_Id", "Des", "CreateTime", "State")
       VALUES ('deleted category', 600, 2, '', '2025年1月2日 03:04', 0)`,
    );
    await db.execute(
      `INSERT INTO "note_version" ("Version", "Timestamp", "Des", "CreateTime", "State", "Sort")
       VALUES ('1.0.0', 1, 'legacy', '2025年1月2日 03:04', 1, 1)`,
    );

    await runMigrations(db);

    expect(await db.getSchemaVersion()).toBe(2);
    const completed = await db.get(
      `SELECT "State", "DeletedAt", "ContentVersion" FROM "note" WHERE "Title" = 'completed note'`,
    );
    expect(completed).toEqual({ State: 0, DeletedAt: 0, ContentVersion: 0 });

    const knowledgeBase = await db.get(
      `SELECT "State", "DeletedAt" FROM "note" WHERE "Title" = 'deleted knowledge base'`,
    );
    expect(knowledgeBase).toEqual({ State: 1, DeletedAt: 500 });

    const category = await db.get(
      `SELECT "State", "DeletedAt" FROM "note_category" WHERE "CName" = 'deleted category'`,
    );
    expect(category).toEqual({ State: 1, DeletedAt: 600 });

    const tables = await tableNames(db);
    expect(tables.has('note_version')).toBe(false);
    expect(tables.has('note_version_legacy')).toBe(true);
    const legacyVersion = await db.get('SELECT "Version" FROM "note_version_legacy"');
    expect(legacyVersion).toEqual({ Version: '1.0.0' });
  });

  it('is idempotent', async () => {
    const db = await createSqlJsTestDb();
    await runMigrations(db);
    await expect(runMigrations(db)).resolves.toBe(LATEST_SCHEMA_VERSION);
    expect(await tableNames(db)).toContain('resource');
  });

  it('rolls back a failed migration statement batch', async () => {
    const db = await createSqlJsTestDb();
    await runMigrations(db, { targetVersion: 1 });
    await db.execute('PRAGMA user_version = 0');
    await expect(
      db.batch([
        { sql: 'ALTER TABLE "note" ADD COLUMN "DeletedAt" integer NOT NULL DEFAULT 0' },
        { sql: 'THIS IS NOT VALID SQL' },
      ]),
    ).rejects.toThrow();
    expect(await db.getSchemaVersion()).toBe(0);
    const columns = (await db.query('PRAGMA table_info("note")')).map((row) => row.name);
    expect(columns).not.toContain('DeletedAt');
  });
});
