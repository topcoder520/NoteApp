import { getAppContext } from './context.js';

export const RESOURCE_GC_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const RESOURCE_GC_GRACE_MS = 24 * 60 * 60 * 1000;
const LAST_RUN_KEY = 'resourceGcLastRunAt';

let scheduled = false;

export async function runResourceGcIfNeeded({
  context = getAppContext(),
  now = Date.now(),
} = {}) {
  const { settings, resources } = context.services;
  const lastRun = Number(await settings.get(LAST_RUN_KEY, 0)) || 0;
  if (now - lastRun < RESOURCE_GC_INTERVAL_MS) {
    return { status: 'skipped' };
  }
  const orphanResult = await resources.collectOrphanResources({
    before: now - RESOURCE_GC_GRACE_MS,
    limit: 200,
  });
  const untrackedResult = await resources.collectUntrackedFiles({ limit: 200 });
  await settings.set(LAST_RUN_KEY, now, now);
  return {
    status: 'ran',
    removed: orphanResult.removed + untrackedResult.removed,
    failed: [...orphanResult.failed, ...untrackedResult.failed],
  };
}

/**
 * Runs at most once per process after the UI is ready. There is no background
 * service; cleanup only happens while the app is open.
 */
export function scheduleResourceGcIfNeeded() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(async () => {
    try {
      const result = await runResourceGcIfNeeded();
      if (result.status === 'ran' && (result.removed || result.failed?.length)) {
        console.info('Resource GC finished', result);
      }
    } catch (error) {
      console.warn('Resource GC skipped', error);
    }
  }, 8000);
}
