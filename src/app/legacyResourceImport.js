import { mimeFromExtension, normalizeExtension } from '@/core/mime.js';

export function isLocalLegacyUri(uri) {
  const value = String(uri || '').trim();
  return /^file:\/\//i.test(value) || /^content:\/\//i.test(value) || value.startsWith('/');
}

export function legacyFileBasename(uri, fallback = '') {
  const withoutQuery = String(uri || '').split(/[?#]/)[0].replace(/\/+$/, '');
  const segment = withoutQuery.slice(withoutQuery.lastIndexOf('/') + 1);
  if (!segment) return fallback;
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function supportsDirectLegacyFileImport(platform) {
  return typeof platform?.importLegacyFile === 'function';
}

export async function importLegacyFileDirect({
  platform,
  resources,
  uri,
  kind,
  name = '',
  mime = '',
}) {
  if (!supportsDirectLegacyFileImport(platform)) {
    throw new Error('Native direct legacy importer is unavailable');
  }
  const safeKind = kind === 'image' ? 'image' : 'file';
  const fallbackExtension = safeKind === 'image' ? '.jpg' : '.bin';
  const originalName =
    String(name || '').trim()
    || legacyFileBasename(uri, safeKind === 'image' ? 'legacy-image' : 'legacy-file');
  const extension = normalizeExtension(originalName, mime, fallbackExtension);
  const effectiveMime = mime || mimeFromExtension(extension);
  const prepared = await platform.importLegacyFile(uri, {
    kind: safeKind,
    name: originalName,
    mime: effectiveMime,
    extension,
  });
  return resources.registerPreparedFile({
    kind: safeKind,
    relPath: prepared?.relPath,
    originalName: prepared?.name || originalName,
    mime: prepared?.mime || effectiveMime,
    byteSize: prepared?.byteSize,
    sha256: prepared?.sha256,
  });
}
