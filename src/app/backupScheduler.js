import { getAppContext } from './context.js';

let timer = null;
let checking = false;

/**
 * Runs the one-per-day check after startup or an app resume. This is
 * deliberately not a background service: it only runs while the app is open.
 */
export function scheduleAutoBackupIfNeeded() {
  if (timer != null || checking) return;
  timer = setTimeout(async () => {
    timer = null;
    checking = true;
    try {
      const context = getAppContext();
      if (context.platform.kind !== 'cordova') return;
      const files = context.platform.backupFiles;
      if (!files) return;
      const { autoBackupIfDue } = await import('./backupManager.js');
      await autoBackupIfDue();
    } catch (error) {
      console.warn('Auto backup skipped', error);
    } finally {
      checking = false;
    }
  }, 3000);
}
