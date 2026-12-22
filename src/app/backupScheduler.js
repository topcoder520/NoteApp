import { getAppContext } from './context.js';

let scheduled = false;

/**
 * Runs the one-per-day check after the main UI is ready. This is deliberately
 * not a background service: it only runs while the app is open.
 */
export function scheduleAutoBackupIfNeeded() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(async () => {
    try {
      const context = getAppContext();
      if (context.platform.kind !== 'cordova') return;
      const files = context.platform.backupFiles;
      if (!files) return;
      const { autoBackupIfDue } = await import('./backupManager.js');
      await autoBackupIfDue();
    } catch (error) {
      console.warn('Auto backup skipped', error);
    }
  }, 3000);
}
