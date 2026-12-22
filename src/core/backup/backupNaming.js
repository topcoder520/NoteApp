export const AUTO_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const AUTO_BACKUP_RETENTION = 7;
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
