/**
 * Versioned schema migrations.
 *
 * Every migration must be applied through SqlDatabase.batch() so the DDL and
 * data updates inside one migration are atomic. Plans are read-only: they may
 * inspect the current schema, then return the statements to execute.
 */

const NOW_MS_SQL = "CAST(strftime('%s','now') AS INTEGER) * 1000";

const V1_STATEMENTS = [
  {
    sql: `CREATE TABLE IF NOT EXISTS "note" (
      "Id" integer NOT NULL PRIMARY KEY AUTOINCREMENT,
      "ParentId" integer,
      "SType" integer,
      "Title" text,
      "Category" text,
      "note_category_Id" integer,
      "Content" text,
      "CreateTime" text,
      "State" integer,
      "Year" integer,
      "Month" integer,
      "Day" integer,
      "Sort" integer,
      "Timestamp" integer
    )`,
  },
  {
    sql: `CREATE TABLE IF NOT EXISTS "note_category" (
      "Id" integer NOT NULL PRIMARY KEY AUTOINCREMENT,
      "CName" text,
      "Timestamp" integer,
      "note_Id" integer,
      "Des" text,
      "CreateTime" text,
      "State" integer
    )`,
  },
  {
    sql: `CREATE TABLE IF NOT EXISTS "note_version" (
      "Id" integer NOT NULL PRIMARY KEY AUTOINCREMENT,
      "Version" text,
      "Timestamp" integer,
      "Des" text,
      "CreateTime" text,
      "Info1" text,
      "Info2" text,
      "Info3" text,
      "State" integer,
      "Sort" integer
    )`,
  },
  { sql: 'PRAGMA user_version = 1' },
];

async function tableColumns(db, tableName) {
  const rows = await db.query(`PRAGMA table_info("${tableName}")`);
  return new Set(rows.map((row) => row.name));
}

async function tableExists(db, tableName) {
  const row = await db.get(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
    [tableName],
  );
  return Boolean(row);
}

async function planV2(db) {
  const statements = [];
  const noteColumns = await tableColumns(db, 'note');
  const categoryColumns = await tableColumns(db, 'note_category');
  const noteHasDeletedAt = noteColumns.has('DeletedAt');
  const categoryHasDeletedAt = categoryColumns.has('DeletedAt');

  if (!noteColumns.has('DeletedAt')) {
    statements.push({ sql: 'ALTER TABLE "note" ADD COLUMN "DeletedAt" integer NOT NULL DEFAULT 0' });
  }
  if (!noteColumns.has('PlainText')) {
    statements.push({ sql: 'ALTER TABLE "note" ADD COLUMN "PlainText" text' });
  }
  if (!noteColumns.has('ContentVersion')) {
    statements.push({
      sql: 'ALTER TABLE "note" ADD COLUMN "ContentVersion" integer NOT NULL DEFAULT 0',
    });
  }
  if (!categoryHasDeletedAt) {
    statements.push({
      sql: 'ALTER TABLE "note_category" ADD COLUMN "DeletedAt" integer NOT NULL DEFAULT 0',
    });
  }

  if (!noteHasDeletedAt) {
    // v1 used State=0 for soft-deleted knowledge bases. A v1 note with
    // State=0 was already "completed", not deleted, so only SType=1 rows
    // (knowledge bases) are converted here.
    statements.push({
      sql: `UPDATE "note"
            SET "DeletedAt" = CASE
              WHEN "Timestamp" IS NOT NULL AND "Timestamp" > 0 THEN "Timestamp"
              ELSE ${NOW_MS_SQL}
            END
            WHERE "SType" = 1 AND "State" = 0`,
    });
    statements.push({
      sql: 'UPDATE "note" SET "State" = 1 WHERE "SType" = 1 AND "State" = 0',
    });
  }

  if (!categoryHasDeletedAt) {
    statements.push({
      sql: `UPDATE "note_category"
            SET "DeletedAt" = CASE
              WHEN "Timestamp" IS NOT NULL AND "Timestamp" > 0 THEN "Timestamp"
              ELSE ${NOW_MS_SQL}
            END
            WHERE "State" = 0`,
    });
    statements.push({
      sql: 'UPDATE "note_category" SET "State" = 1 WHERE "State" = 0',
    });
  }

  statements.push({
    sql: `CREATE TABLE IF NOT EXISTS "resource" (
      "Id" integer NOT NULL PRIMARY KEY AUTOINCREMENT,
      "Kind" text NOT NULL CHECK ("Kind" IN ('image', 'file')),
      "RelPath" text NOT NULL UNIQUE,
      "OriginalName" text,
      "Mime" text NOT NULL DEFAULT '',
      "ByteSize" integer NOT NULL DEFAULT 0,
      "Sha256" text NOT NULL,
      "CreatedAt" integer NOT NULL,
      "DeletedAt" integer NOT NULL DEFAULT 0
    )`,
  });
  statements.push({
    sql: 'CREATE UNIQUE INDEX IF NOT EXISTS "idx_resource_sha256" ON "resource" ("Sha256")',
  });
  statements.push({
    sql: `CREATE TABLE IF NOT EXISTS "note_resource" (
      "NoteId" integer NOT NULL REFERENCES "note" ("Id") ON DELETE CASCADE,
      "ResourceId" integer NOT NULL REFERENCES "resource" ("Id") ON DELETE CASCADE,
      PRIMARY KEY ("NoteId", "ResourceId")
    )`,
  });
  statements.push({
    sql: 'CREATE INDEX IF NOT EXISTS "idx_note_resource_resource" ON "note_resource" ("ResourceId")',
  });
  statements.push({
    sql: `CREATE TABLE IF NOT EXISTS "app_setting" (
      "Key" text NOT NULL PRIMARY KEY,
      "Value" text NOT NULL,
      "UpdatedAt" integer NOT NULL DEFAULT 0
    )`,
  });

  statements.push({
    sql: 'CREATE INDEX IF NOT EXISTS "idx_note_list" ON "note" ("SType", "DeletedAt", "State", "Sort" DESC, "Timestamp" DESC)',
  });
  statements.push({
    sql: 'CREATE INDEX IF NOT EXISTS "idx_note_parent" ON "note" ("ParentId", "DeletedAt", "State", "Timestamp")',
  });
  statements.push({
    sql: 'CREATE INDEX IF NOT EXISTS "idx_note_category" ON "note" ("note_category_Id", "DeletedAt", "Timestamp")',
  });
  statements.push({
    sql: 'CREATE INDEX IF NOT EXISTS "idx_note_date" ON "note" ("SType", "DeletedAt", "Year", "Month", "Day")',
  });
  statements.push({
    sql: 'CREATE INDEX IF NOT EXISTS "idx_note_category_kb" ON "note_category" ("note_Id", "DeletedAt", "State", "Timestamp")',
  });

  // note_version was created by v1 but never written. Preserve non-empty
  // tables under a legacy name instead of silently destroying data.
  if (await tableExists(db, 'note_version')) {
    const row = await db.get('SELECT COUNT(*) AS "count" FROM "note_version"');
    if (Number(row?.count) === 0) {
      statements.push({ sql: 'DROP TABLE "note_version"' });
    } else if (!(await tableExists(db, 'note_version_legacy'))) {
      statements.push({ sql: 'ALTER TABLE "note_version" RENAME TO "note_version_legacy"' });
    }
  }

  statements.push({
    sql: `INSERT OR IGNORE INTO "app_setting" ("Key", "Value", "UpdatedAt")
          VALUES ('openFingerprint', 'false', ${NOW_MS_SQL})`,
  });
  statements.push({ sql: 'PRAGMA user_version = 2' });
  return statements;
}

export const MIGRATIONS = [
  {
    version: 1,
    plan: async () => V1_STATEMENTS,
  },
  {
    version: 2,
    plan: planV2,
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

/**
 * Apply all migrations newer than the database's PRAGMA user_version.
 * The caller is responsible for taking a backup before invoking this.
 */
export async function runMigrations(db, { targetVersion = LATEST_SCHEMA_VERSION } = {}) {
  let version = await db.getSchemaVersion();

  for (const migration of MIGRATIONS) {
    if (migration.version <= version) continue;
    if (migration.version > targetVersion) break;

    const statements = await migration.plan(db);
    await db.batch(statements);

    version = await db.getSchemaVersion();
    if (version !== migration.version) {
      throw new Error(
        `Schema migration ${migration.version} did not set user_version (got ${version})`,
      );
    }
  }

  return version;
}
