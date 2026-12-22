// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDataLayer } from '../../src/core/data/createDataLayer.js';
import { runMigrations } from '../../src/core/db/migrations.js';
import { createSqlJsTestDb } from '../helpers/sqlJsTestDb.js';
import {
  copyLegacyOriginStorage,
  migrateLegacyWebSettings,
} from '../../src/app/legacyWebSettingsMigration.js';

function createLocalStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
    removeItem(key) {
      values.delete(key);
    },
  };
}

async function setup() {
  const db = await createSqlJsTestDb();
  await runMigrations(db);
  return createDataLayer(db);
}

describe('legacy web settings migration', () => {
  let dataLayer;

  beforeEach(async () => {
    dataLayer = await setup();
  });

  afterEach(() => {
    delete globalThis.window;
  });

  it('moves the fingerprint flag into app_setting and clears the legacy key', async () => {
    const storage = createLocalStorage({ openFingerprint: 'true' });
    globalThis.window = { localStorage: storage };

    await migrateLegacyWebSettings(dataLayer.services);

    expect(await dataLayer.services.settings.getBoolean('openFingerprint')).toBe(true);
    expect(storage.getItem('openFingerprint')).toBeNull();
    expect(
      await dataLayer.services.settings.getBoolean('legacyWebSettingsMigratedV1'),
    ).toBe(true);
  });

  it('does not overwrite a persisted setting once the migration marker exists', async () => {
    const storage = createLocalStorage({ openFingerprint: 'true' });
    globalThis.window = { localStorage: storage };
    await dataLayer.services.settings.setBoolean('legacyWebSettingsMigratedV1', true);
    await dataLayer.services.settings.setBoolean('openFingerprint', false);

    await migrateLegacyWebSettings(dataLayer.services);

    expect(await dataLayer.services.settings.getBoolean('openFingerprint')).toBe(false);
    expect(storage.getItem('openFingerprint')).toBeNull();
  });

  it('keeps an existing database value when there is no legacy value', async () => {
    globalThis.window = { localStorage: createLocalStorage() };
    await dataLayer.services.settings.setBoolean('openFingerprint', true);

    await migrateLegacyWebSettings(dataLayer.services);

    expect(await dataLayer.services.settings.getBoolean('openFingerprint')).toBe(true);
    expect(
      await dataLayer.services.settings.getBoolean('legacyWebSettingsMigratedV1'),
    ).toBe(true);
  });

  it('copies old file-origin storage after the secure-origin switch', async () => {
    const storage = createLocalStorage();
    globalThis.window = {
      location: { protocol: 'https:' },
      localStorage: storage,
      NoteNative: {
        readLegacyOriginStorage(success) {
          success({
            openFingerprint: 'true',
            cy_1: 'expanded',
            unrelated: 'ignored',
          });
        },
      },
    };

    const result = await copyLegacyOriginStorage(dataLayer.services);

    expect(result.status).toBe('copied');
    expect(storage.getItem('openFingerprint')).toBe('true');
    expect(storage.getItem('cy_1')).toBe('expanded');
    expect(storage.getItem('unrelated')).toBeNull();
    expect(
      await dataLayer.services.settings.getBoolean('legacyOriginStorageCopiedV1'),
    ).toBe(true);

    await migrateLegacyWebSettings(dataLayer.services);
    expect(await dataLayer.services.settings.getBoolean('openFingerprint')).toBe(true);
    expect(storage.getItem('openFingerprint')).toBeNull();
  });

  it('does not try the native bridge while the app still uses file origin', async () => {
    globalThis.window = {
      location: { protocol: 'file:' },
      localStorage: createLocalStorage(),
      NoteNative: {
        readLegacyOriginStorage() {
          throw new Error('should not be called');
        },
      },
    };

    await expect(copyLegacyOriginStorage(dataLayer.services)).resolves.toEqual({
      status: 'not-needed',
    });
  });
});
