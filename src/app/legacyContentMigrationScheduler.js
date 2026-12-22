import { getRepositories } from './context.js';

let scheduled = false;

export async function scheduleLegacyContentMigrationIfNeeded({ delay = 800 } = {}) {
  if (scheduled) return false;
  const pending = await getRepositories().notes.countPendingContentMigration();
  if (pending <= 0) return false;
  scheduled = true;
  setTimeout(() => {
    import('./legacyContentMigration.js')
      .then(({ startLegacyContentMigration }) => startLegacyContentMigration())
      .catch((error) => {
        console.error('Legacy content migration failed to start', error);
      });
  }, delay);
  return true;
}
