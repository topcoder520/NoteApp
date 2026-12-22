// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  RESOURCE_GC_GRACE_MS,
  RESOURCE_GC_INTERVAL_MS,
  runResourceGcIfNeeded,
} from '../../src/app/resourceGcScheduler.js';

const NOW = Date.UTC(2026, 11, 21, 12, 0, 0);

function createContext(lastRun) {
  const store = new Map();
  if (lastRun !== undefined) store.set('resourceGcLastRunAt', String(lastRun));
  const settings = {
    get: vi.fn(async (key, fallback) => (store.has(key) ? store.get(key) : fallback)),
    set: vi.fn(async (key, value) => {
      store.set(key, String(value));
    }),
  };
  const resources = {
    collectOrphanResources: vi.fn(async () => ({ removed: 2, failed: [] })),
    collectUntrackedFiles: vi.fn(async () => ({ removed: 1, failed: [] })),
  };
  return {
    context: { services: { settings, resources } },
    store,
    settings,
    resources,
  };
}

describe('resource GC scheduler', () => {
  it('runs when the 24-hour interval has elapsed and records the run time', async () => {
    const { context, settings, resources, store } = createContext(0);
    const result = await runResourceGcIfNeeded({ context, now: NOW });

    expect(result).toEqual({ status: 'ran', removed: 3, failed: [] });
    expect(resources.collectOrphanResources).toHaveBeenCalledWith({
      before: NOW - RESOURCE_GC_GRACE_MS,
      limit: 200,
    });
    expect(resources.collectUntrackedFiles).toHaveBeenCalledWith({ limit: 200 });
    expect(settings.set).toHaveBeenCalledWith('resourceGcLastRunAt', NOW, NOW);
    expect(store.get('resourceGcLastRunAt')).toBe(String(NOW));
  });

  it('skips inside the interval and retries once the interval has passed', async () => {
    const { context, settings, resources } = createContext(
      NOW - RESOURCE_GC_INTERVAL_MS + 1,
    );
    expect(await runResourceGcIfNeeded({ context, now: NOW })).toEqual({ status: 'skipped' });
    expect(resources.collectOrphanResources).not.toHaveBeenCalled();
    expect(settings.set).not.toHaveBeenCalled();

    const later = NOW + RESOURCE_GC_INTERVAL_MS;
    expect(await runResourceGcIfNeeded({ context, now: later })).toEqual({
      status: 'ran',
      removed: 3,
      failed: [],
    });
    expect(resources.collectOrphanResources).toHaveBeenCalledTimes(1);
  });
});
