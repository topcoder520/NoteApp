export const READING_PROGRESS_KEY_PREFIX = 'readingProgress:';

export function readingProgressKey(noteId) {
  if (noteId === null || noteId === undefined || noteId === '') return null;
  return `${READING_PROGRESS_KEY_PREFIX}${String(noteId)}`;
}

export function normalizeReadingProgress(value) {
  let progress = value;
  if (typeof progress === 'string') {
    try {
      progress = JSON.parse(progress);
    } catch {
      return null;
    }
  }
  if (!progress || typeof progress !== 'object') return null;

  const scrollTop = Number(progress.scrollTop);
  const scrollRatio = Number(progress.scrollRatio);
  if (!Number.isFinite(scrollTop) || scrollTop < 0 || !Number.isFinite(scrollRatio)) {
    return null;
  }
  return {
    scrollTop: Math.round(scrollTop),
    scrollRatio: Math.min(1, Math.max(0, scrollRatio)),
    updatedAt: Number.isFinite(Number(progress.updatedAt))
      ? Number(progress.updatedAt)
      : 0,
  };
}

export async function loadReadingProgress(settings, noteId) {
  const key = readingProgressKey(noteId);
  if (!settings?.get || !key) return null;
  try {
    return normalizeReadingProgress(await settings.get(key, null));
  } catch (error) {
    console.warn('Unable to read reading progress', error);
    return null;
  }
}

export async function saveReadingProgress(settings, noteId, progress) {
  const key = readingProgressKey(noteId);
  const normalized = normalizeReadingProgress(progress);
  if (!settings?.set || !key || !normalized) return false;
  await settings.set(key, JSON.stringify(normalized));
  return true;
}

export function resolveReadingTop(progress, maxScrollTop) {
  if (!progress) return 0;
  const max = Number.isFinite(Number(maxScrollTop))
    ? Math.max(0, Number(maxScrollTop))
    : 0;
  return Math.min(max, Math.max(0, Math.round(progress.scrollRatio * max)));
}
