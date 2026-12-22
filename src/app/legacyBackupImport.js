import { unzipSync } from 'fflate';
import { findLegacyBackup } from '@/core/backup/legacyImport.js';
import { replaceAllTables } from '@/core/backup/backupArchive.js';
import { runMigrations } from '@/core/db/migrations.js';
import { htmlToPlainText } from '@/core/content/plainText.js';
import { CordovaSqliteDatabase } from '@/platform/cordova/cordovaSqliteDatabase.js';
import { writeLegacyExternalFile } from '@/platform/cordova/cordovaLegacyFiles.js';
import {
  removeTempFile,
  tempFilePath,
  writeTempFile,
} from '@/platform/cordova/cordovaTempFiles.js';
import { runAutoBackup } from './backupManager.js';
import { getAppContext } from './context.js';

function callNative(method, options) {
  return new Promise((resolve, reject) => {
    const native = window.NoteNative;
    if (!native?.[method]) {
      reject(new Error('原生旧版备份导入不可用'));
      return;
    }
    native[method](
      options,
      resolve,
      (error) => reject(new Error(error?.message || error || '旧版备份导入失败')),
    );
  });
}

function newLegacyToken() {
  return `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

function nativeLegacyImportAvailable() {
  return typeof window.NoteNative?.extractLegacyDatabase === 'function'
    && typeof window.NoteNative?.extractLegacyFiles === 'function';
}

function legacyExternalDatabasePath() {
  const base = window.cordova?.file?.externalDataDirectory;
  if (!base) return null;
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return `${prefix}NoteDatabase.db`;
}

function legacyExternalDatabaseExists() {
  const path = legacyExternalDatabasePath();
  if (!path || typeof window.resolveLocalFileSystemURL !== 'function') {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    window.resolveLocalFileSystemURL(
      path,
      (entry) => resolve(Boolean(entry?.isFile)),
      () => resolve(false),
    );
  });
}

function deleteSqliteDatabase(name) {
  return new Promise((resolve) => {
    try {
      const remove = window.sqlitePlugin?.deleteDatabase;
      if (!remove) {
        resolve();
        return;
      }
      remove.call(window.sqlitePlugin, { name, location: 'default' }, resolve, resolve);
    } catch {
      resolve();
    }
  });
}

function normalizeLegacyNote(row) {
  const content = row.Content == null ? '' : String(row.Content);
  return {
    Id: row.Id,
    ParentId: row.ParentId ?? 0,
    SType: row.SType ?? 0,
    Title: row.Title ?? '',
    Category: row.Category ?? '',
    note_category_Id: row.note_category_Id ?? 0,
    Content: content,
    CreateTime: row.CreateTime ?? '',
    State: row.State ?? 1,
    Year: row.Year ?? 0,
    Month: row.Month ?? 0,
    Day: row.Day ?? 0,
    Sort: row.Sort ?? 0,
    Timestamp: row.Timestamp ?? 0,
    DeletedAt: row.DeletedAt ?? 0,
    PlainText: row.PlainText ?? htmlToPlainText(content),
    ContentVersion: row.ContentVersion ?? 0,
  };
}

function normalizeLegacyCategory(row) {
  return {
    Id: row.Id,
    CName: row.CName ?? '',
    Timestamp: row.Timestamp ?? 0,
    note_Id: row.note_Id ?? 0,
    Des: row.Des ?? '',
    CreateTime: row.CreateTime ?? '',
    State: row.State ?? 1,
    DeletedAt: row.DeletedAt ?? 0,
  };
}

function normalizeSettingsRow(row) {
  return {
    Key: row.Key,
    Value: row.Value ?? null,
    UpdatedAt: row.UpdatedAt ?? 0,
  };
}

async function readLegacyTables(database, currentDb) {
  let notes;
  let categories;
  try {
    notes = await database.query('SELECT * FROM "note"');
    categories = await database.query('SELECT * FROM "note_category"');
  } catch (error) {
    throw new Error(`旧版数据库结构不受支持：${error?.message || error}`, { cause: error });
  }
  const currentSettings = await currentDb.query(
    'SELECT "Key", "Value", "UpdatedAt" FROM "app_setting"',
  );
  return {
    note: notes.map(normalizeLegacyNote),
    note_category: categories.map(normalizeLegacyCategory),
    resource: [],
    note_resource: [],
    app_setting: currentSettings.map(normalizeSettingsRow),
  };
}

async function readLegacyDatabaseFromSource(sourcePath) {
  const databaseName = `LegacyImport-${newLegacyToken()}.db`;
  let legacyDb = null;
  let databaseCopied = false;
  try {
    await callNative('copyFileToDatabase', {
      sourcePath,
      name: databaseName,
    });
    databaseCopied = true;
    legacyDb = await CordovaSqliteDatabase.open(databaseName);
    const version = await legacyDb.getSchemaVersion();
    if (version >= 2) {
      throw new Error('该数据库已是新结构，请使用“从文件恢复”');
    }
    await runMigrations(legacyDb);
    return await readLegacyTables(legacyDb, getAppContext().db);
  } finally {
    if (legacyDb) {
      await legacyDb.close().catch(() => {});
    }
    if (databaseCopied) {
      await deleteSqliteDatabase(databaseName);
    }
  }
}

async function readLegacyDatabaseFromCache(cacheName) {
  return readLegacyDatabaseFromSource(tempFilePath(cacheName));
}

async function readLegacyDatabase(archive) {
  const cacheName = `legacy-import-${newLegacyToken()}.db`;
  try {
    await writeTempFile(cacheName, archive.databaseBytes, 'application/octet-stream');
    return await readLegacyDatabaseFromCache(cacheName);
  } finally {
    await removeTempFile(cacheName).catch(() => {});
  }
}

/**
 * Streams the legacy database and file tree out of a ZIP already copied to the
 * app cache. Files land in the old external directory because the existing
 * v1 content conversion pipeline resolves attachments from there.
 */
export async function importLegacyArchiveFile(sourcePath) {
  if (!nativeLegacyImportAvailable()) {
    throw new Error('当前运行环境不支持旧版流式导入');
  }
  const databaseCacheName = `legacy-source-${newLegacyToken()}.db`;
  try {
    await callNative('extractLegacyDatabase', {
      sourcePath,
      databaseName: databaseCacheName,
    });
    const tables = await readLegacyDatabaseFromCache(databaseCacheName);

    // Keep a current-format rollback snapshot before replacing any live data.
    await runAutoBackup();

    const extraction = await callNative('extractLegacyFiles', { sourcePath });
    const context = getAppContext();
    const oldResources = await context.db.query('SELECT "RelPath" FROM "resource"');
    await replaceAllTables({
      db: context.db,
      lock: context.lock,
      tables,
    });
    let removedResourceFiles = 0;
    for (const row of oldResources) {
      if (!row.RelPath) continue;
      try {
        await context.resourceStore.remove(row.RelPath);
        removedResourceFiles += 1;
      } catch {
        // Best-effort cleanup; the database replacement has already succeeded.
      }
    }
    return {
      noteCount: tables.note.length,
      categoryCount: tables.note_category.length,
      fileCount: Number(extraction?.files) || 0,
      removedResourceFiles,
    };
  } finally {
    await removeTempFile(databaseCacheName).catch(() => {});
  }
}

async function importLegacyExternalFolder() {
  const databasePath = legacyExternalDatabasePath();
  if (!databasePath) throw new Error('旧版应用数据目录不可用');
  const tables = await readLegacyDatabaseFromSource(databasePath);

  // Keep a current-format rollback snapshot before replacing any live data.
  await runAutoBackup();

  const context = getAppContext();
  const oldResources = await context.db.query('SELECT "RelPath" FROM "resource"');
  await replaceAllTables({
    db: context.db,
    lock: context.lock,
    tables,
  });
  let removedResourceFiles = 0;
  for (const row of oldResources) {
    if (!row.RelPath) continue;
    try {
      await context.resourceStore.remove(row.RelPath);
      removedResourceFiles += 1;
    } catch {
      // Best-effort cleanup; the database replacement has already succeeded.
    }
  }
  return {
    noteCount: tables.note.length,
    categoryCount: tables.note_category.length,
    fileCount: 0,
    removedResourceFiles,
  };
}

export async function importLegacyArchive(bytes) {
  const entries = unzipSync(bytes);
  const archive = findLegacyBackup(entries);
  const tables = await readLegacyDatabase(archive);

  // Keep a current-format rollback snapshot before replacing any live data.
  await runAutoBackup();

  const context = getAppContext();
  const oldResources = await context.db.query('SELECT "RelPath" FROM "resource"');
  for (const file of archive.files) {
    await writeLegacyExternalFile(file.relPath, file.bytes);
  }
  await replaceAllTables({
    db: context.db,
    lock: context.lock,
    tables,
  });
  let removedResourceFiles = 0;
  for (const row of oldResources) {
    if (!row.RelPath) continue;
    try {
      await context.resourceStore.remove(row.RelPath);
      removedResourceFiles += 1;
    } catch {
      // Best-effort cleanup; the database replacement has already succeeded.
    }
  }
  return {
    noteCount: tables.note.length,
    categoryCount: tables.note_category.length,
    fileCount: archive.files.length,
    removedResourceFiles,
  };
}

export async function restoreLegacyBackup() {
  const files = getAppContext().platform?.backupFiles;
  if (!files) throw new Error('当前运行环境不支持旧版备份导入');
  if (nativeLegacyImportAvailable() && typeof files.pickArchiveFile === 'function') {
    const picked = await files.pickArchiveFile();
    if (!picked) return { cancelled: true };
    try {
      const result = await importLegacyArchiveFile(picked.path);
      return {
        cancelled: false,
        fileName: picked.name,
        ...result,
      };
    } finally {
      await files.removeCacheFile(picked.cacheName).catch(() => {});
    }
  }
  const picked = await files.pickArchive();
  if (!picked?.bytes) return { cancelled: true };
  const result = await importLegacyArchive(picked.bytes);
  return {
    cancelled: false,
    fileName: picked.name,
    ...result,
  };
}

export async function restoreLegacyFolder() {
  const files = getAppContext().platform?.backupFiles;
  if (!files) throw new Error('当前运行环境不支持旧版文件夹导入');
  if (nativeLegacyImportAvailable() && await legacyExternalDatabaseExists()) {
    const result = await importLegacyExternalFolder();
    return {
      cancelled: false,
      fileName: '旧版应用数据目录',
      ...result,
    };
  }
  const picked = await callNative('pickLegacyFolderZip', {});
  if (picked?.cancelled || !picked?.name) return { cancelled: true };
  try {
    const result = (nativeLegacyImportAvailable() && picked.path)
      ? await importLegacyArchiveFile(picked.path)
      : await importLegacyArchive(await files.readCacheFile(picked.name));
    return {
      cancelled: false,
      fileName: picked.name,
      ...result,
    };
  } finally {
    await files.removeCacheFile(picked.name).catch(() => {});
  }
}
