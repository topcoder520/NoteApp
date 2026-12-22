const OPEN_FINGERPRINT_KEY = 'openFingerprint';
const MIGRATION_MARKER = 'legacyWebSettingsMigratedV1';
const ORIGIN_COPY_MARKER = 'legacyOriginStorageCopiedV1';

function readLegacyValue(key) {
  try {
    return window.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function removeLegacyValue(key) {
  try {
    window.localStorage?.removeItem(key);
  } catch {
    // Storage may be unavailable in a restricted browser context.
  }
}

/**
 * Moves the app-lock flag from the old localStorage location into app_setting.
 * It must run while the app is still served from the legacy file:// origin.
 */
export async function migrateLegacyWebSettings(services) {
  if (!services?.settings) return;
  const alreadyMigrated = await services.settings.getBoolean(MIGRATION_MARKER, false);
  if (alreadyMigrated) {
    removeLegacyValue(OPEN_FINGERPRINT_KEY);
    return;
  }

  const legacyValue = readLegacyValue(OPEN_FINGERPRINT_KEY);
  if (legacyValue !== null) {
    await services.settings.setBoolean(OPEN_FINGERPRINT_KEY, legacyValue === 'true');
    removeLegacyValue(OPEN_FINGERPRINT_KEY);
  }
  await services.settings.setBoolean(MIGRATION_MARKER, true);
}

/**
 * After moving to a secure origin, the old file:// localStorage is no longer
 * visible to page JavaScript. A hidden native WebView reads it once so copied
 * UI state (category tree expansion) and the lock flag survive the origin
 * switch. Call this before migrateLegacyWebSettings().
 */
export async function copyLegacyOriginStorage(services) {
  if (!services?.settings) return { status: 'unavailable' };
  if (typeof window === 'undefined' || window.location?.protocol !== 'https:') {
    return { status: 'not-needed' };
  }
  const alreadyCopied = await services.settings.getBoolean(ORIGIN_COPY_MARKER, false);
  if (alreadyCopied) return { status: 'already-copied' };
  const native = window.NoteNative;
  if (!native?.readLegacyOriginStorage || !window.localStorage) {
    return { status: 'unavailable' };
  }

  try {
    const legacy = await new Promise((resolve, reject) => {
      native.readLegacyOriginStorage(resolve, reject);
    });
    let copied = 0;
    for (const [key, value] of Object.entries(legacy || {})) {
      if (key !== OPEN_FINGERPRINT_KEY && !key.startsWith('cy_')) continue;
      try {
        window.localStorage.setItem(key, String(value ?? ''));
        copied += 1;
      } catch {
        // Ignore a single storage quota failure and keep the remaining keys.
      }
    }
    await services.settings.setBoolean(ORIGIN_COPY_MARKER, true);
    return { status: 'copied', copied };
  } catch (error) {
    return { status: 'failed', error };
  }
}
