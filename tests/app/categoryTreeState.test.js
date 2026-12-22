// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDataLayer } from '../../src/core/data/createDataLayer.js';
import { runMigrations } from '../../src/core/db/migrations.js';
import { createSqlJsTestDb } from '../helpers/sqlJsTestDb.js';
import {
  CATEGORY_TREE_EXPANDED_KEYS_SETTING,
  loadExpandedCategoryKeys,
  migrateLegacyCategoryTreeState,
  normalizeExpandedCategoryKeys,
  setCategoryExpanded,
} from '../../src/app/categoryTreeState.js';

function createLocalStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    get length() {
      return values.size;
    },
    key(index) {
      return Array.from(values.keys())[index] ?? null;
    },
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

describe('category tree expansion state', () => {
  let dataLayer;

  beforeEach(async () => {
    dataLayer = await setup();
  });

  afterEach(() => {
    delete globalThis.window;
  });

  it('normalizes persisted keys and tolerates malformed values', async () => {
    expect(
      normalizeExpandedCategoryKeys('["cy_7","cy_7","cy_bad",12,"cy_1"]'),
    ).toEqual(['cy_7', 'cy_1']);
    expect(normalizeExpandedCategoryKeys('not-json')).toEqual([]);
    expect(normalizeExpandedCategoryKeys({})).toEqual([]);

    await dataLayer.services.settings.set(CATEGORY_TREE_EXPANDED_KEYS_SETTING, 'bad');
    await expect(
      loadExpandedCategoryKeys(dataLayer.services.settings),
    ).resolves.toEqual([]);
  });

  it('persists expand and collapse updates in app_setting', async () => {
    const { settings } = dataLayer.services;

    await setCategoryExpanded(settings, 'cy_3', true);
    await setCategoryExpanded(settings, 'cy_7', true);
    await setCategoryExpanded(settings, 'cy_3', false);
    await setCategoryExpanded(settings, 'not-a-category', true);

    expect(JSON.parse(await settings.get(CATEGORY_TREE_EXPANDED_KEYS_SETTING))).toEqual([
      'cy_7',
    ]);
    await expect(loadExpandedCategoryKeys(settings)).resolves.toEqual(['cy_7']);
  });

  it('moves legacy localStorage keys into the database only after a successful write', async () => {
    const storage = createLocalStorage({
      cy_1: 'cy_1',
      cy_2: 'cy_2',
      other: 'keep',
      cy_bad: 'ignore',
    });
    globalThis.window = { localStorage: storage };
    const { settings } = dataLayer.services;
    await settings.set(CATEGORY_TREE_EXPANDED_KEYS_SETTING, JSON.stringify(['cy_2', 'cy_9']));

    await expect(migrateLegacyCategoryTreeState(settings)).resolves.toBe(2);

    await expect(loadExpandedCategoryKeys(settings)).resolves.toEqual([
      'cy_1',
      'cy_2',
      'cy_9',
    ]);
    expect(storage.getItem('cy_1')).toBeNull();
    expect(storage.getItem('cy_2')).toBeNull();
    expect(storage.getItem('other')).toBe('keep');
    expect(storage.getItem('cy_bad')).toBe('ignore');
    await expect(migrateLegacyCategoryTreeState(settings)).resolves.toBe(0);
  });

  it('keeps legacy localStorage keys when the database write fails', async () => {
    const storage = createLocalStorage({ cy_1: 'cy_1' });
    globalThis.window = { localStorage: storage };
    const failingSettings = {
      get: async () => '[]',
      set: async () => {
        throw new Error('disk full');
      },
    };

    await expect(
      migrateLegacyCategoryTreeState(failingSettings),
    ).resolves.toBe(0);
    expect(storage.getItem('cy_1')).toBe('cy_1');
  });
});
