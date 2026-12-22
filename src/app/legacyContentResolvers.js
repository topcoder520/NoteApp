import { dataUrlToBlob } from '@/core/content/dataUrl.js';
import { mimeFromExtension, normalizeExtension } from '@/core/mime.js';
import {
  importLegacyFileDirect,
  isLocalLegacyUri,
  legacyFileBasename,
  supportsDirectLegacyFileImport,
} from './legacyResourceImport.js';

function mediaMime(media, fallbackName = '') {
  if (media?.mime) return media.mime;
  if (media?.blob?.type) return media.blob.type;
  return mimeFromExtension(normalizeExtension(fallbackName, '', '.bin'));
}

function mediaName(media, fallback) {
  return media?.name || fallback || '文件';
}

export function createLegacyContentResolvers(context) {
  const { platform, services } = context;

  async function importImageBlob(blob, name, mime) {
    const resource = await services.resources.importBlob(blob, {
      kind: 'image',
      originalName: name,
      mime,
    });
    return { resourceId: resource.id };
  }

  async function resolveImage(src, info = {}) {
    if (!src) return null;
    try {
      if (/^https?:\/\//i.test(src)) {
        const secureUrl = src.replace(/^http:\/\//i, 'https://');
        const media = await platform.downloadImage(secureUrl);
        const name = mediaName(media, info.alt);
        const resource = await services.resources.importBlob(media.blob, {
          kind: 'image',
          originalName: name,
          mime: mediaMime(media, name),
        });
        return { resourceId: resource.id, sourceUrl: src };
      }

      let media;
      if (/^data:/i.test(src)) {
        const blob = dataUrlToBlob(src);
        const extension = normalizeExtension('', blob.type, '.png');
        media = { blob, name: referenceImageName(info.alt, extension), mime: blob.type };
      } else {
        media = await platform.readFileUri(src, {
          fallbackName: info.alt || '旧图片',
        });
      }
      const name = mediaName(media, info.alt || '旧图片');
      return await importImageBlob(media.blob, name, mediaMime(media, name));
    } catch (error) {
      if (isLocalLegacyUri(src) && supportsDirectLegacyFileImport(platform)) {
        try {
          const name = legacyFileBasename(src, info.alt || '');
          const resource = await importLegacyFileDirect({
            platform,
            resources: services.resources,
            uri: src,
            kind: 'image',
            name,
          });
          return { resourceId: resource.id };
        } catch (directError) {
          console.warn('Legacy image could not be imported directly', src, directError);
        }
      }
      console.warn('Legacy image could not be migrated', src, error);
      return null;
    }
  }

  async function resolveFile(path, info = {}) {
    if (!path) return null;
    try {
      const media = await platform.readFileUri(path, {
        fallbackName: info.name || '旧附件',
      });
      const name = info.name || mediaName(media, '旧附件');
      const mime = mediaMime(media, name);
      const resource = await services.resources.importBlob(media.blob, {
        kind: 'file',
        originalName: name,
        mime,
      });
      return { resourceId: resource.id, mime };
    } catch (error) {
      if (isLocalLegacyUri(path) && supportsDirectLegacyFileImport(platform)) {
        try {
          const name = info.name || legacyFileBasename(path, '');
          const resource = await importLegacyFileDirect({
            platform,
            resources: services.resources,
            uri: path,
            kind: 'file',
            name,
          });
          return { resourceId: resource.id, mime: resource.mime };
        } catch (directError) {
          console.warn('Legacy attachment could not be imported directly', path, directError);
        }
      }
      console.warn('Legacy attachment could not be migrated', path, error);
      return null;
    }
  }

  return { resolveImage, resolveFile };
}

function referenceImageName(alt, extension) {
  if (alt) return alt.includes('.') ? alt : `${alt}${extension}`;
  return `旧图片${extension}`;
}
