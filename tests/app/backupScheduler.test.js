import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  autoBackupIfDue: vi.fn(async () => ({ status: 'skipped' })),
}));

vi.mock('../../src/app/context.js', () => ({
  getAppContext: () => ({
    platform: { kind: 'cordova', backupFiles: {} },
  }),
}));
vi.mock('../../src/app/backupManager.js', () => ({
  autoBackupIfDue: mocks.autoBackupIfDue,
}));

import { scheduleAutoBackupIfNeeded } from '../../src/app/backupScheduler.js';

describe('automatic backup scheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.autoBackupIfDue.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('deduplicates pending checks and can check again after completion', async () => {
    scheduleAutoBackupIfNeeded();
    scheduleAutoBackupIfNeeded();
    await vi.advanceTimersByTimeAsync(3000);
    expect(mocks.autoBackupIfDue).toHaveBeenCalledTimes(1);

    // A later app resume schedules another check, so a long-lived process no
    // longer waits for a cold start before the next daily backup can run.
    scheduleAutoBackupIfNeeded();
    await vi.advanceTimersByTimeAsync(3000);
    expect(mocks.autoBackupIfDue).toHaveBeenCalledTimes(2);
  });
});
