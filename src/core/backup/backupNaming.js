export const AUTO_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const AUTO_BACKUP_RETENTION = 7;
export const AUTO_BACKUP_MAX_BYTES = 4 * 1024 * 1024 * 1024;
export const AUTO_BACKUP_RETENTION_OPTIONS = [1, 2, 3, 5, 7];
export const AUTO_BACKUP_SIZE_OPTIONS = [2, 4, 8, 0].map(
  (gigabytes) => gigabytes * 1024 * 1024 * 1024,
);
export const AUTO_BACKUP_PREFIX = 'auto-';
export const MANUAL_BACKUP_PREFIX = 'NoteApp-backup-';

function pad(value, length = 2) {
  return String(value).padStart(length, '0');
}

export function formatBackupTimestamp(date = new Date()) {
  return [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
  ].join('') + '-' + [
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds()),
    pad(date.getUTCMilliseconds(), 3),
  ].join('');
}

export function buildAutoBackupName(date = new Date()) {
  return `${AUTO_BACKUP_PREFIX}${formatBackupTimestamp(date)}.zip`;
}

export function buildManualBackupName(date = new Date()) {
  return `${MANUAL_BACKUP_PREFIX}${formatBackupTimestamp(date)}.zip`;
}

const AUTO_NAME_PATTERN = /^auto-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(\d{3})\.zip$/;

export function parseAutoBackupTime(name) {
  const match = AUTO_NAME_PATTERN.exec(String(name || ''));
  if (!match) return null;
  const [, year, month, day, hour, minute, second, millisecond] = match;
  return Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
    Number(millisecond),
  );
}

export function sortAutoBackupNames(names) {
  return [...names].sort((left, right) => {
    const leftTime = parseAutoBackupTime(left) ?? 0;
    const rightTime = parseAutoBackupTime(right) ?? 0;
    return rightTime - leftTime;
  });
}

export function newestAutoBackupTime(names) {
  const times = names
    .map((name) => parseAutoBackupTime(name))
    .filter((timestamp) => timestamp != null);
  return times.length ? Math.max(...times) : null;
}

export function autoBackupIsDue(names, now = Date.now()) {
  const newest = newestAutoBackupTime(names);
  return newest == null || now - newest >= AUTO_BACKUP_INTERVAL_MS;
}

export function autoBackupNamesToPrune(names, keep = AUTO_BACKUP_RETENTION) {
  return sortAutoBackupNames(
    names.filter((name) => parseAutoBackupTime(name) != null),
  ).slice(keep);
}

export function normalizeAutoBackupRetention(value, fallback = AUTO_BACKUP_RETENTION) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 1) return fallback;
  return Math.min(AUTO_BACKUP_RETENTION, Math.floor(number));
}

export function normalizeAutoBackupMaxBytes(value, fallback = AUTO_BACKUP_MAX_BYTES) {
  if (value == null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return fallback;
  return Math.floor(number);
}

/**
 * Chooses old automatic backups to remove so both the configured count and
 * total-size limits hold. The newest automatic backup is always retained, even
 * when it alone exceeds the size limit.
 */
export function autoBackupStoragePlan({
  names = [],
  sizes = {},
  keep = AUTO_BACKUP_RETENTION,
  maxBytes = AUTO_BACKUP_MAX_BYTES,
} = {}) {
  const autoNames = sortAutoBackupNames(
    names.filter((name) => parseAutoBackupTime(name) != null),
  );
  if (autoNames.length <= 1) return [];
  const keepLimit = normalizeAutoBackupRetention(keep);
  const byteLimit = normalizeAutoBackupMaxBytes(maxBytes);
  const sizeOf = (name) => Math.max(0, Number(sizes[name]) || 0);
  let totalBytes = autoNames.reduce((sum, name) => sum + sizeOf(name), 0);
  let count = autoNames.length;
  let removed = 0;
  while (
    count > 1
    && (count > keepLimit || (byteLimit > 0 && totalBytes > byteLimit))
  ) {
    const name = autoNames[autoNames.length - 1 - removed];
    totalBytes -= sizeOf(name);
    removed += 1;
    count -= 1;
  }
  return autoNames.slice(autoNames.length - removed);
}
