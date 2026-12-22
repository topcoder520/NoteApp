export const CATEGORY_TREE_EXPANDED_KEYS_SETTING = 'categoryTreeExpandedKeys';

const CATEGORY_KEY_PATTERN = /^cy_\d+$/;
let writeChain = Promise.resolve();

export function normalizeExpandedCategoryKeys(value) {
  let keys = value;
  if (typeof value === 'string') {
    try {
      keys = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(keys)) return [];

  const unique = new Set();
  for (const key of keys) {
    if (typeof key === 'string' && CATEGORY_KEY_PATTERN.test(key)) unique.add(key);
  }
  return Array.from(unique);
}

export async function loadExpandedCategoryKeys(settings) {
  if (!settings?.get) return [];
  const raw = await settings.get(CATEGORY_TREE_EXPANDED_KEYS_SETTING, '[]');
  return normalizeExpandedCategoryKeys(raw);
}

export function setCategoryExpanded(settings, key, expanded) {
  if (!settings?.set || typeof key !== 'string' || !CATEGORY_KEY_PATTERN.test(key)) {
    return Promise.resolve();
  }

  // Serialize read-modify-write updates so rapid expand/collapse events cannot
  // overwrite one another.
  writeChain = writeChain.catch(() => {}).then(async () => {
    const keys = new Set(await loadExpandedCategoryKeys(settings));
    if (expanded) keys.add(key);
    else keys.delete(key);
    await settings.set(
      CATEGORY_TREE_EXPANDED_KEYS_SETTING,
      JSON.stringify(Array.from(keys).sort()),
    );
  });
  return writeChain;
}

export async function migrateLegacyCategoryTreeState(settings) {
  try {
    const storage = typeof window !== 'undefined' ? window.localStorage : null;
    if (!settings?.get || !storage) return 0;

    const legacyKeys = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (
        typeof key === 'string'
        && CATEGORY_KEY_PATTERN.test(key)
        && storage.getItem(key)
      ) {
        legacyKeys.push(key);
      }
    }
    if (legacyKeys.length === 0) return 0;

    const keys = new Set(await loadExpandedCategoryKeys(settings));
    for (const key of legacyKeys) keys.add(key);
    await settings.set(
      CATEGORY_TREE_EXPANDED_KEYS_SETTING,
      JSON.stringify(Array.from(keys).sort()),
    );
    // Only clear the old UI state after the database write succeeds.
    for (const key of legacyKeys) storage.removeItem(key);
    return legacyKeys.length;
  } catch (error) {
    console.warn('Unable to migrate legacy category tree state', error);
    return 0;
  }
}
