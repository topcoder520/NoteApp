import { getAppContext } from './context.js';
import { supportsDirectLegacyFileImport } from './legacyResourceImport.js';

let scheduled = false;

export async function scheduleLegacyPlaceholderRepairIfNeeded({ delay = 2000 } = {}) {
  if (scheduled) return false;
  const context = getAppContext();
  if (!supportsDirectLegacyFileImport(context.platform)) return false;
  const pending = await context.repositories.notes.countNotesWithLocalLegacySourceUrls();
  if (pending <= 0) return false;

  scheduled = true;
  setTimeout(() => {
    import('./legacyPlaceholderRepair.js')
      .then(({ startLegacyPlaceholderRepair }) => startLegacyPlaceholderRepair())
      .catch((error) => {
        console.error('Legacy placeholder repair failed to start', error);
      });
  }, delay);
  return true;
}
