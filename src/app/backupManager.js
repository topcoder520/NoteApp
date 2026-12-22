import {
  buildBackupResourceExpectations,
  createBackupArchive,
  createBackupPlan,
  parseBackupDocuments,
  restoreBackupArchive,
  restoreExtractedBackup,
} from '@/core/backup/backupArchive.js';
import {
  AUTO_BACKUP_MAX_BYTES,
  AUTO_BACKUP_RETENTION,
  autoBackupIsDue,
  autoBackupStoragePlan,
  buildAutoBackupName,
  buildManualBackupName,
  normalizeAutoBackupMaxBytes,
  normalizeAutoBackupRetention,
  parseAutoBackupTime,
  sortAutoBackupNames,
} from '@/core/backup/backupNaming.js';
import { getAppContext } from './context.js';

let autoBackupInFlight = null;

function requireBackupFiles() {
  const files = getAppContext().platform?.backupFiles;
  if (!files) throw new Error('当前运行环境不支持应用内备份');
  return files;
}

export async function listAutoBackups() {
  const context = getAppContext();
  const files = context.platform?.backupFiles;
  if (!files) return [];
  let info = [];
  if (typeof files.listInternalBackupInfo === 'function') {
    try {
      info = await files.listInternalBackupInfo();
    } catch {
      info = [];
    }
  }
  const names = info.length
    ? info.map((item) => item.name)
    : await files.listInternalBackups();
  const sizes = new Map(info.map((item) => [item.name, Number(item.size) || 0]));
  const autoNames = names.filter((name) => parseAutoBackupTime(name) != null);
  return sortAutoBackupNames(autoNames).map((name) => ({
    name,
    createdAt: parseAutoBackupTime(name),
    size: sizes.get(name) || 0,
  }));
}

function supportsStreamingBackup(files) {
  return typeof files.buildArchiveFromPlan === 'function'
    && typeof files.exportCachedArchive === 'function';
}

function supportsStreamingRestore(files) {
  return typeof files.pickArchiveFile === 'function'
    && typeof files.copyInternalBackupToCache === 'function'
    && typeof files.readBackupDocuments === 'function'
    && typeof files.extractBackupResources === 'function'
    && typeof files.removeCacheFile === 'function';
}

function backupCacheName(prefix) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}.zip`;
}

async function loadAutoBackupPolicy() {
  const settings = getAppContext().services?.settings;
  let retention = AUTO_BACKUP_RETENTION;
  let maxBytes = AUTO_BACKUP_MAX_BYTES;
  if (settings) {
    retention = normalizeAutoBackupRetention(
      await settings.get('autoBackupRetention', retention),
    );
    maxBytes = normalizeAutoBackupMaxBytes(
      await settings.get('autoBackupMaxBytes', maxBytes),
    );
  }
  return { retention, maxBytes };
}

async function loadBackupFileInfo(files) {
  if (typeof files.listInternalBackupInfo === 'function') {
    const info = await files.listInternalBackupInfo();
    return {
      names: info.map((item) => item.name),
      sizes: Object.fromEntries(
        info.map((item) => [item.name, Number(item.size) || 0]),
      ),
    };
  }
  return { names: await files.listInternalBackups(), sizes: {} };
}

async function pruneAutoBackupFiles(files, info, policy) {
  const pruneNames = autoBackupStoragePlan({
    names: info.names,
    sizes: info.sizes,
    keep: policy.retention,
    maxBytes: policy.maxBytes,
  });
  const pruneFailures = [];
  for (const pruneName of pruneNames) {
    try {
      await files.removeInternalBackup(pruneName);
    } catch (error) {
      pruneFailures.push({ name: pruneName, error: error?.message || String(error) });
    }
  }
  return {
    pruned: pruneNames.length - pruneFailures.length,
    pruneFailures,
  };
}

export async function pruneAutoBackups() {
  const files = requireBackupFiles();
  if (autoBackupInFlight) {
    await autoBackupInFlight.catch(() => {});
  }
  const policy = await loadAutoBackupPolicy();
  const info = await loadBackupFileInfo(files);
  return pruneAutoBackupFiles(files, info, policy);
}

async function createAutoBackup() {
  const context = getAppContext();
  const files = requireBackupFiles();
  const now = Date.now();
  const name = buildAutoBackupName(new Date(now));
  let manifest;
  if (supportsStreamingBackup(files)) {
    const plan = await createBackupPlan({
      db: context.db,
      lock: context.lock,
      storage: context.resourceStore,
      kind: 'auto',
      now,
    });
    manifest = plan.manifest;
    await files.buildArchiveFromPlan({
      manifest: plan.manifest,
      database: plan.database,
      resources: plan.resources,
      targetKind: 'backup',
      targetName: name,
    });
  } else {
    const archive = await createBackupArchive({
      db: context.db,
      lock: context.lock,
      storage: context.resourceStore,
      kind: 'auto',
      now,
    });
    manifest = archive.manifest;
    await files.writeInternalBackup(name, archive.bytes);
  }

  const policy = await loadAutoBackupPolicy();
  const info = await loadBackupFileInfo(files);
  const prune = await pruneAutoBackupFiles(files, info, policy);
  return {
    name,
    manifest,
    ...prune,
  };
}

export function runAutoBackup() {
  if (!autoBackupInFlight) {
    autoBackupInFlight = createAutoBackup().finally(() => {
      autoBackupInFlight = null;
    });
  }
  return autoBackupInFlight;
}

export async function autoBackupIfDue(now = Date.now()) {
  const files = requireBackupFiles();
  await pruneAutoBackups();
  const names = await files.listInternalBackups();
  if (!autoBackupIsDue(names, now)) return { status: 'skipped' };
  const result = await runAutoBackup();
  return { status: 'created', ...result };
}

function restoreContext() {
  const context = getAppContext();
  return {
    db: context.db,
    lock: context.lock,
    storage: context.resourceStore,
  };
}

export async function restoreFromBytes(bytes) {
  // Preserve the current state as a rollback point before replacing it. A
  // failed snapshot aborts the restore rather than proceeding without one.
  await runAutoBackup();
  return restoreBackupArchive({
    input: bytes,
    ...restoreContext(),
  });
}

export async function exportManualBackup() {
  const context = getAppContext();
  const files = requireBackupFiles();
  const now = Date.now();
  const name = buildManualBackupName(new Date(now));
  if (supportsStreamingBackup(files)) {
    const plan = await createBackupPlan({
      db: context.db,
      lock: context.lock,
      storage: context.resourceStore,
      kind: 'manual',
      now,
    });
    const cacheName = backupCacheName('export');
    await files.buildArchiveFromPlan({
      manifest: plan.manifest,
      database: plan.database,
      resources: plan.resources,
      targetKind: 'cache',
      targetName: cacheName,
    });
    try {
      const result = await files.exportCachedArchive(cacheName, name);
      return {
        name,
        cancelled: result?.cancelled === true,
        cleanupFailed: result?.cleanupFailed === true,
        manifest: plan.manifest,
      };
    } finally {
      await files.removeCacheFile(cacheName).catch(() => {});
    }
  }

  const archive = await createBackupArchive({
    db: context.db,
    lock: context.lock,
    storage: context.resourceStore,
    kind: 'manual',
    now,
  });
  const result = await files.saveArchive(archive.bytes, name);
  return {
    name,
    cancelled: result?.cancelled === true,
    cleanupFailed: result?.cleanupFailed === true,
    manifest: archive.manifest,
  };
}

async function restoreFromStreamFile(sourcePath) {
  const files = requireBackupFiles();
  const { manifest, database } = await files.readBackupDocuments(sourcePath);
  const parsed = parseBackupDocuments({ manifest, database });
  const expected = buildBackupResourceExpectations({
    tables: parsed.tables,
    manifest: parsed.manifest,
  });
  await runAutoBackup();
  const extraction = await files.extractBackupResources(sourcePath, expected);
  const result = await restoreExtractedBackup({
    tables: parsed.tables,
    manifest: parsed.manifest,
    ...restoreContext(),
  });
  return {
    ...result,
    restoredResources: extraction?.extracted ?? 0,
    expectedResources: extraction?.expected ?? expected.length,
  };
}

export async function restoreManualBackup() {
  const files = requireBackupFiles();
  if (supportsStreamingRestore(files)) {
    const picked = await files.pickArchiveFile();
    if (!picked) return { cancelled: true };
    try {
      const result = await restoreFromStreamFile(picked.path);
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
  const result = await restoreFromBytes(picked.bytes);
  return {
    cancelled: false,
    fileName: picked.name,
    ...result,
  };
}

export async function restoreAutoBackup(name) {
  if (parseAutoBackupTime(name) == null) throw new Error('无效的自动备份文件名');
  const files = requireBackupFiles();
  if (supportsStreamingRestore(files)) {
    const copy = await files.copyInternalBackupToCache(name);
    try {
      const result = await restoreFromStreamFile(copy.path);
      return {
        cancelled: false,
        ...result,
      };
    } finally {
      await files.removeCacheFile(copy.cacheName).catch(() => {});
    }
  }
  const bytes = await files.readInternalBackup(name);
  return {
    cancelled: false,
    ...(await restoreFromBytes(bytes)),
  };
}
