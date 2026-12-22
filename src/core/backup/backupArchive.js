import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { LATEST_SCHEMA_VERSION } from '../db/migrations.js';
import { htmlToPlainText } from '../content/plainText.js';

export const BACKUP_FORMAT = 'noteapp-backup';
export const BACKUP_FORMAT_VERSION = 1;

const BACKUP_TABLES = {
  note: [
    'Id',
    'ParentId',
    'SType',
    'Title',
    'Category',
    'note_category_Id',
    'Content',
    'CreateTime',
    'State',
    'Year',
    'Month',
    'Day',
    'Sort',
    'Timestamp',
    'DeletedAt',
    'PlainText',
    'ContentVersion',
  ],
  note_category: ['Id', 'CName', 'Timestamp', 'note_Id', 'Des', 'CreateTime', 'State', 'DeletedAt'],
  resource: [
    'Id',
    'Kind',
    'RelPath',
    'OriginalName',
    'Mime',
    'ByteSize',
    'Sha256',
    'CreatedAt',
    'DeletedAt',
  ],
  note_resource: ['NoteId', 'ResourceId'],
  app_setting: ['Key', 'Value', 'UpdatedAt'],
};

// Schema v1 predates the resource and app_setting tables. Its note rows use
// State=0 for completed notes and for logically deleted knowledge bases and
// categories; the v1 -> v2 migration below restores those semantics.
const V1_BACKUP_TABLES = {
  note: [
    'Id',
    'ParentId',
    'SType',
    'Title',
    'Category',
    'note_category_Id',
    'Content',
    'CreateTime',
    'State',
    'Year',
    'Month',
    'Day',
    'Sort',
    'Timestamp',
  ],
  note_category: ['Id', 'CName', 'Timestamp', 'note_Id', 'Des', 'CreateTime', 'State'],
};

const RESTORE_DELETE_ORDER = ['note_resource', 'resource', 'note', 'note_category', 'app_setting'];
const RESTORE_INSERT_ORDER = ['note', 'note_category', 'resource', 'note_resource', 'app_setting'];

function quoteIdentifier(identifier) {
  return `"${identifier}"`;
}

function asBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  throw new Error('备份文件内容无效');
}

export function isSafeResourcePath(relPath) {
  if (typeof relPath !== 'string' || !relPath) return false;
  if (relPath.startsWith('/') || relPath.includes('\\') || relPath.includes('\0')) return false;
  const parts = relPath.split('/');
  if (parts.length < 2) return false;
  if (parts[0] !== 'images' && parts[0] !== 'files') return false;
  return parts.every((part) => part && part !== '.' && part !== '..');
}

// Store already-compressed media directly instead of running deflate again.
// This trades a small potential size change for noticeably faster backups of
// large image/audio/video/PDF/archive attachments.
const STORED_RESOURCE_MIME = /^(?:image\/(?:jpe?g|png|webp|gif|heic|heif|avif)|audio\/|video\/|application\/(?:pdf|zip|gzip|x-7z-compressed|x-rar-compressed|vnd\.rar))$/i;

function shouldStoreResource(mime) {
  return STORED_RESOURCE_MIME.test(String(mime || ''));
}

function normalizeScalar(value) {
  if (value === null) return null;
  if (['string', 'number', 'boolean'].includes(typeof value)) return value;
  throw new Error('备份数据包含不支持的值类型');
}

function validateRowsForSchema(tables, schema) {
  if (!tables || typeof tables !== 'object' || Array.isArray(tables)) {
    throw new Error('备份数据库格式错误');
  }
  const validated = {};
  for (const [table, columns] of Object.entries(schema)) {
    const rows = tables[table];
    if (!Array.isArray(rows)) throw new Error(`备份缺少数据表：${table}`);
    validated[table] = rows.map((row) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new Error(`备份表 ${table} 的行格式错误`);
      }
      const normalized = {};
      for (const column of columns) {
        if (!Object.prototype.hasOwnProperty.call(row, column)) {
          throw new Error(`备份表 ${table} 缺少字段：${column}`);
        }
        normalized[column] = normalizeScalar(row[column]);
      }
      return normalized;
    });
  }
  return validated;
}

function validateRows(tables) {
  return validateRowsForSchema(tables, BACKUP_TABLES);
}

function toNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function migrateV1Tables(tables) {
  const legacy = validateRowsForSchema(tables, V1_BACKUP_TABLES);
  const now = Date.now();
  const note = legacy.note.map((row) => {
    const state = toNumber(row.State, 1);
    const type = toNumber(row.SType, 0);
    const timestamp = toNumber(row.Timestamp, 0);
    const isDeletedKnowledgeBase = type === 1 && state === 0;
    const content = row.Content == null ? '' : String(row.Content);
    return {
      Id: row.Id,
      ParentId: row.ParentId,
      SType: type,
      Title: row.Title,
      Category: row.Category,
      note_category_Id: row.note_category_Id,
      Content: content,
      CreateTime: row.CreateTime,
      State: isDeletedKnowledgeBase ? 1 : state,
      Year: row.Year,
      Month: row.Month,
      Day: row.Day,
      Sort: row.Sort,
      Timestamp: row.Timestamp,
      DeletedAt: isDeletedKnowledgeBase ? (timestamp > 0 ? timestamp : now) : 0,
      PlainText: htmlToPlainText(content),
      ContentVersion: 0,
    };
  });
  const note_category = legacy.note_category.map((row) => {
    const state = toNumber(row.State, 1);
    const timestamp = toNumber(row.Timestamp, 0);
    return {
      Id: row.Id,
      CName: row.CName,
      Timestamp: row.Timestamp,
      note_Id: row.note_Id,
      Des: row.Des,
      CreateTime: row.CreateTime,
      State: state === 0 ? 1 : state,
      DeletedAt: state === 0 ? (timestamp > 0 ? timestamp : now) : 0,
    };
  });
  return {
    note,
    note_category,
    resource: [],
    note_resource: [],
    app_setting: [],
  };
}

function migrateBackupTables(schemaVersion, tables) {
  if (schemaVersion === LATEST_SCHEMA_VERSION) {
    return validateRows(tables);
  }
  if (schemaVersion === 1) {
    // Future schema versions must add their own migration before accepting
    // older archives; an unsupported version is rejected in parseBackupArchive.
    return validateRows(migrateV1Tables(tables));
  }
  throw new Error('备份数据库版本不兼容');
}

function validateResourceRows(rows) {
  for (const row of rows) {
    if (!isSafeResourcePath(row.RelPath)) {
      throw new Error(`备份包含不安全的资源路径：${row.RelPath}`);
    }
    if (!row.Sha256) throw new Error(`备份资源缺少校验值：${row.RelPath}`);
  }
}

function restoreStatements(tables) {
  const statements = RESTORE_DELETE_ORDER.map((table) => ({
    sql: `DELETE FROM ${quoteIdentifier(table)}`,
  }));
  for (const table of RESTORE_INSERT_ORDER) {
    const columns = BACKUP_TABLES[table];
    const sql = `INSERT INTO ${quoteIdentifier(table)} (${columns
      .map(quoteIdentifier)
      .join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
    for (const row of tables[table]) {
      statements.push({ sql, params: columns.map((column) => row[column]) });
    }
  }
  return statements;
}

/**
 * Replaces every user data table inside the current write queue. Used by
 * special importers whose rows are already built for the current schema.
 */
export async function replaceAllTables({ db, lock, tables }) {
  const validated = validateRows(tables);
  await lock.run(async () => {
    await db.batch(restoreStatements(validated));
  });
}

export async function createBackupArchive({
  db,
  lock,
  storage,
  kind = 'manual',
  now = Date.now(),
  appVersion = '2.0.0',
}) {
  if (!storage) throw new Error('资源存储尚未初始化');

  const readSnapshot = async () => {
    const tables = {};
    for (const [table, columns] of Object.entries(BACKUP_TABLES)) {
      tables[table] = await db.query(
        `SELECT ${columns.map(quoteIdentifier).join(', ')} FROM ${quoteIdentifier(table)}`,
      );
    }
    const resources = {};
    const missingResources = [];
    for (const row of tables.resource) {
      if (!isSafeResourcePath(row.RelPath)) {
        missingResources.push(String(row.RelPath || ''));
        continue;
      }
      try {
        resources[row.RelPath] = await storage.readBytes(row.RelPath);
      } catch {
        missingResources.push(row.RelPath);
      }
    }
    return { tables, resources, missingResources };
  };

  const snapshot = lock ? await lock.run(readSnapshot) : await readSnapshot();
  const database = {
    schemaVersion: LATEST_SCHEMA_VERSION,
    tables: snapshot.tables,
  };
  const manifest = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: LATEST_SCHEMA_VERSION,
    appVersion,
    kind,
    createdAt: now,
    counts: Object.fromEntries(
      Object.entries(snapshot.tables).map(([table, rows]) => [table, rows.length]),
    ),
    missingResources: snapshot.missingResources,
  };
  const files = {
    'manifest.json': strToU8(JSON.stringify(manifest)),
    'database.json': strToU8(JSON.stringify(database)),
  };
  const resourceMimeByPath = new Map(
    snapshot.tables.resource.map((row) => [row.RelPath, row.Mime]),
  );
  for (const [relPath, bytes] of Object.entries(snapshot.resources)) {
    files[`resources/${relPath}`] = [
      asBytes(bytes),
      { level: shouldStoreResource(resourceMimeByPath.get(relPath)) ? 0 : 6 },
    ];
  }
  return {
    bytes: zipSync(files),
    manifest,
  };
}

/**
 * Collects the database rows and a resource list without loading any resource
 * file into JavaScript memory. Native/streaming writers use this plan to build
 * the same archive format as createBackupArchive().
 */
export async function createBackupPlan({
  db,
  lock,
  storage,
  kind = 'manual',
  now = Date.now(),
  appVersion = '2.0.0',
}) {
  if (!storage) throw new Error('资源存储尚未初始化');

  const readSnapshot = async () => {
    const tables = {};
    for (const [table, columns] of Object.entries(BACKUP_TABLES)) {
      tables[table] = await db.query(
        `SELECT ${columns.map(quoteIdentifier).join(', ')} FROM ${quoteIdentifier(table)}`,
      );
    }
    const existingPaths = new Set(await storage.listPaths());
    const resources = [];
    const missingResources = [];
    const seenPaths = new Set();
    for (const row of tables.resource) {
      if (!isSafeResourcePath(row.RelPath)) {
        missingResources.push(String(row.RelPath || ''));
        continue;
      }
      if (!existingPaths.has(row.RelPath)) {
        missingResources.push(row.RelPath);
        continue;
      }
      if (seenPaths.has(row.RelPath)) continue;
      seenPaths.add(row.RelPath);
      resources.push({
        relPath: row.RelPath,
        store: shouldStoreResource(row.Mime),
      });
    }
    return { tables, resources, missingResources };
  };

  const snapshot = lock ? await lock.run(readSnapshot) : await readSnapshot();
  return {
    manifest: {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      schemaVersion: LATEST_SCHEMA_VERSION,
      appVersion,
      kind,
      createdAt: now,
      counts: Object.fromEntries(
        Object.entries(snapshot.tables).map(([table, rows]) => [table, rows.length]),
      ),
      missingResources: snapshot.missingResources,
    },
    database: {
      schemaVersion: LATEST_SCHEMA_VERSION,
      tables: snapshot.tables,
    },
    resources: snapshot.resources,
  };
}

export function parseBackupDocuments({ manifest, database }) {
  if (manifest?.format !== BACKUP_FORMAT) throw new Error('不是 NoteApp 备份文件');
  if (Number(manifest.formatVersion) !== BACKUP_FORMAT_VERSION) {
    throw new Error('备份格式版本不兼容');
  }
  const schemaVersion = Number(manifest.schemaVersion);
  if (
    !Number.isInteger(schemaVersion)
    || schemaVersion < 1
    || schemaVersion > LATEST_SCHEMA_VERSION
  ) {
    throw new Error('备份数据库版本不兼容');
  }
  if (Number(database?.schemaVersion) !== schemaVersion) {
    throw new Error('备份数据库版本不一致');
  }
  const tables = migrateBackupTables(schemaVersion, database.tables);
  validateResourceRows(tables.resource);
  return { manifest, tables };
}

export function buildBackupResourceExpectations({ tables, manifest }) {
  const missing = new Set(
    Array.isArray(manifest?.missingResources) ? manifest.missingResources : [],
  );
  const seen = new Set();
  return tables.resource.map((row) => {
    if (seen.has(row.RelPath)) throw new Error(`备份资源路径重复：${row.RelPath}`);
    seen.add(row.RelPath);
    return {
      relPath: row.RelPath,
      sha256: String(row.Sha256 || '').toLowerCase(),
      byteSize: Number(row.ByteSize),
      required: !missing.has(row.RelPath),
    };
  });
}

export async function restoreExtractedBackup({
  tables,
  manifest,
  db,
  lock,
  storage,
}) {
  if (!storage) throw new Error('资源存储尚未初始化');
  const validated = validateRows(tables);
  let removedResourceFiles = 0;
  const cleanupFailures = [];
  await lock.run(async () => {
    const oldResources = await db.query('SELECT "RelPath" FROM "resource"');
    await db.batch(restoreStatements(validated));
    const newPaths = new Set(validated.resource.map((row) => row.RelPath));
    for (const row of oldResources) {
      if (!row.RelPath || newPaths.has(row.RelPath)) continue;
      try {
        await storage.remove(row.RelPath);
        removedResourceFiles += 1;
      } catch (error) {
        cleanupFailures.push({ path: row.RelPath, error: error?.message || String(error) });
      }
    }
  });
  return {
    manifest,
    counts: manifest.counts ?? {},
    removedResourceFiles,
    cleanupFailures,
  };
}

export function parseBackupArchive(input) {
  const bytes = asBytes(input);
  let entries;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new Error('无法解压备份文件');
  }
  if (!entries['manifest.json'] || !entries['database.json']) {
    throw new Error('备份文件缺少元数据或数据库');
  }

  let manifest;
  let database;
  try {
    manifest = JSON.parse(strFromU8(entries['manifest.json']));
    database = JSON.parse(strFromU8(entries['database.json']));
  } catch {
    throw new Error('备份文件内容不是有效的 JSON');
  }
  const parsedDocuments = parseBackupDocuments({ manifest, database });
  const { tables } = parsedDocuments;
  const resources = new Map();
  for (const [name, data] of Object.entries(entries)) {
    if (!name.startsWith('resources/') || name.endsWith('/')) continue;
    const relPath = name.slice('resources/'.length);
    if (!isSafeResourcePath(relPath)) throw new Error(`备份文件包含不安全的资源路径：${relPath}`);
    resources.set(relPath, data);
  }

  return { manifest, tables, resources };
}

export async function restoreBackupArchive({
  input,
  db,
  lock,
  storage,
}) {
  if (!storage) throw new Error('资源存储尚未初始化');
  const parsed = parseBackupArchive(input);
  const missingResources = new Set(
    Array.isArray(parsed.manifest.missingResources)
      ? parsed.manifest.missingResources
      : [],
  );
  const resourceWrites = [];
  const seenPaths = new Set();

  for (const row of parsed.tables.resource) {
    if (seenPaths.has(row.RelPath)) throw new Error(`备份资源路径重复：${row.RelPath}`);
    seenPaths.add(row.RelPath);
    const bytes = parsed.resources.get(row.RelPath);
    if (!bytes) {
      if (missingResources.has(row.RelPath)) continue;
      throw new Error(`备份缺少资源文件：${row.RelPath}`);
    }
    if (Number(row.ByteSize) !== bytes.byteLength) {
      throw new Error(`备份资源大小不一致：${row.RelPath}`);
    }
    if (String(row.Sha256).toLowerCase() !== bytesToHex(sha256(bytes))) {
      throw new Error(`备份资源校验失败：${row.RelPath}`);
    }
    resourceWrites.push([row.RelPath, bytes]);
  }

  let removedResourceFiles = 0;
  const cleanupFailures = [];
  await lock.run(async () => {
    const oldResources = await db.query('SELECT "RelPath" FROM "resource"');
    for (const [relPath, bytes] of resourceWrites) {
      await storage.put(relPath, bytes);
    }
    await db.batch(restoreStatements(parsed.tables));
    const newPaths = new Set(parsed.tables.resource.map((row) => row.RelPath));
    for (const row of oldResources) {
      if (!row.RelPath || newPaths.has(row.RelPath)) continue;
      try {
        await storage.remove(row.RelPath);
        removedResourceFiles += 1;
      } catch (error) {
        cleanupFailures.push({ path: row.RelPath, error: error?.message || String(error) });
      }
    }
  });

  return {
    manifest: parsed.manifest,
    counts: parsed.manifest.counts ?? {},
    restoredResources: resourceWrites.length,
    removedResourceFiles,
    cleanupFailures,
  };
}
