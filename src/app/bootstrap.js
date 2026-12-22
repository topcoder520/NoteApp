import { createDataLayer } from '@/core/data/createDataLayer.js';
import { runMigrations } from '@/core/db/migrations.js';
import { createPlatform } from '@/platform/index.js';
import { setAppContext } from './context.js';
import { SetSecureDisplay } from '@/plugin/secureDisplay.js';
import {
  copyLegacyOriginStorage,
  migrateLegacyWebSettings,
} from './legacyWebSettingsMigration.js';
import { migrateLegacyCategoryTreeState } from './categoryTreeState.js';

/**
 * Platform + database bootstrap. The Vue app must not be mounted until this
 * resolves, so pages can never query a partially initialized database.
 */
export async function bootstrapApp() {
  const platform = await createPlatform();
  await platform.initialize();
  if (typeof platform.prepareLegacyData === 'function') {
    const legacyData = await platform.prepareLegacyData();
    if (legacyData?.migrated) {
      console.info('Legacy NoteDatabase.db was copied into the v2 database location');
    }
  }
  const database = await platform.openDatabase();
  await runMigrations(database);
  const resourceStore = await platform.openResourceStore();
  const dataLayer = createDataLayer(database, { resourceStore });
  const context = { platform, resourceStore, ...dataLayer };
  setAppContext(context);
  try {
    const lockEnabled = await context.services.settings.getBoolean('openFingerprint', false);
    await SetSecureDisplay(lockEnabled);
  } catch (error) {
    console.warn('Unable to apply screen protection', error);
  }
  const originCopy = await copyLegacyOriginStorage(context.services);
  if (originCopy.status === 'failed' || originCopy.status === 'unavailable') {
    console.warn('Legacy web origin storage copy skipped', originCopy.error || originCopy.status);
  } else {
    await migrateLegacyWebSettings(context.services);
  }
  try {
    const migratedExpansionKeys = await migrateLegacyCategoryTreeState(
      context.services.settings,
    );
    if (migratedExpansionKeys > 0) {
      console.info(`Migrated ${migratedExpansionKeys} category tree keys`);
    }
  } catch (error) {
    console.warn('Unable to migrate category tree expansion state', error);
  }
  return context;
}
