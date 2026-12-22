const LEGACY_DATABASE_NAME = 'notedatabase.db';

function normalizeZipPath(name) {
  return String(name || '').replace(/\\/g, '/').replace(/^\.\/+/, '');
}

function splitSafeRelativePath(path) {
  if (!path || path.startsWith('/') || path.includes('\\') || path.includes('\0')) {
    throw new Error('旧版备份包含不安全的文件路径');
  }
  const parts = path.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) {
    throw new Error('旧版备份包含不安全的文件路径');
  }
  return parts;
}

function isSidecarFile(relativePath, databaseName) {
  const base = relativePath.split('/').pop()?.toLowerCase() || '';
  const databaseBase = databaseName.split('/').pop()?.toLowerCase() || '';
  return base === `${databaseBase}-wal` || base === `${databaseBase}-shm`;
}

/**
 * Finds the v1 SQLite database and its old external-files tree in a legacy
 * backup ZIP. Every file below the database's directory is treated as part of
 * the old app files root; the database's WAL sidecars are intentionally not
 * imported.
 */
export function findLegacyBackup(entries) {
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
    throw new Error('旧版备份压缩包无效');
  }
  const normalized = new Map();
  for (const [rawName, bytes] of Object.entries(entries)) {
    const name = normalizeZipPath(rawName);
    if (!name || name.endsWith('/')) continue;
    normalized.set(name, bytes);
  }

  const databases = [...normalized.keys()].filter((name) => (
    name.split('/').pop()?.toLowerCase() === LEGACY_DATABASE_NAME
  ));
  if (databases.length === 0) {
    throw new Error('未在 ZIP 中找到旧版 NoteDatabase.db');
  }
  if (databases.length > 1) {
    throw new Error('ZIP 中包含多个旧版数据库文件，无法判断应导入哪一个');
  }

  const databaseName = databases[0];
  const databaseBytes = normalized.get(databaseName);
  if (!(databaseBytes instanceof Uint8Array) || databaseBytes.length === 0) {
    throw new Error('旧版数据库文件为空');
  }
  const rootPrefix = databaseName.slice(0, databaseName.lastIndexOf('/') + 1);
  const files = [];
  for (const [name, bytes] of normalized.entries()) {
    if (name === databaseName || !name.startsWith(rootPrefix)) continue;
    const relPath = name.slice(rootPrefix.length);
    if (!relPath || isSidecarFile(relPath, databaseName)) continue;
    if (relPath.startsWith('__MACOSX/') || relPath.split('/').pop() === '.DS_Store') {
      continue;
    }
    splitSafeRelativePath(relPath);
    if (!(bytes instanceof Uint8Array)) {
      throw new Error(`旧版备份文件内容无效：${relPath}`);
    }
    files.push({ relPath, bytes });
  }
  return { databaseName, rootPrefix, databaseBytes, files };
}
