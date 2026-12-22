import { createContentCodec } from '@/core/content/codec.js';
import { extractResourceIds } from '@/core/content/resourceRefs.js';
import { getAppContext } from './context.js';
import { legacyFileBasename } from './legacyResourceImport.js';

const BATCH_SIZE = 20;
const BATCH_DELAY_MS = 30;

function yieldToUi() {
  return new Promise((resolve) => setTimeout(resolve, BATCH_DELAY_MS));
}

function secureUrl(uri) {
  return String(uri || '').replace(/^http:\/\//i, 'https://');
}

export async function repairLegacyRemoteImagesInContent(
  content,
  { codec, importRemoteImage },
) {
  if (!content || !content.includes('data-source-url')) {
    return { html: content, changed: false, imported: 0, failed: 0 };
  }

  const template = document.createElement('template');
  template.innerHTML = content;
  const images = Array.from(
    template.content.querySelectorAll('img[data-source-url]'),
  );
  let changed = false;
  let imported = 0;
  let failed = 0;

  for (const image of images) {
    if (image.hasAttribute('data-resource-id')) continue;
    const source = image.getAttribute('data-source-url') || '';
    if (!/^https?:\/\//i.test(source)) continue;
    const name =
      image.getAttribute('alt')
      || legacyFileBasename(source, '')
      || 'remote-image';
    let resource;
    try {
      resource = await importRemoteImage({ sourceUrl: source, name });
    } catch (error) {
      console.warn('Legacy remote image could not be imported', source, error);
      failed += 1;
      continue;
    }
    image.setAttribute('data-resource-id', String(resource.id));
    changed = true;
    imported += 1;
  }

  if (!changed) {
    return { html: content, changed: false, imported: 0, failed };
  }
  const holder = document.createElement('div');
  holder.append(template.content);
  return {
    html: codec.normalizeHtml(holder.innerHTML),
    changed: true,
    imported,
    failed,
  };
}

export async function runLegacyRemoteImageRecovery(context) {
  const { platform, services, repositories } = context;
  if (typeof platform?.downloadImage !== 'function') {
    throw new Error('Remote image downloads are unavailable');
  }

  const codec = createContentCodec();
  const cache = new Map();
  const importRemoteImage = async ({ sourceUrl, name }) => {
    const fetchUrl = secureUrl(sourceUrl);
    if (!cache.has(fetchUrl)) {
      cache.set(fetchUrl, (async () => {
        const media = await platform.downloadImage(fetchUrl);
        const mime = media?.mime || media?.blob?.type || '';
        if (!/^image\//i.test(mime)) {
          throw new Error(`Remote resource is not an image (${mime || 'unknown type'})`);
        }
        return services.resources.importBlob(media.blob, {
          kind: 'image',
          originalName: name || legacyFileBasename(fetchUrl, 'remote-image'),
          mime,
        });
      })());
    }
    return cache.get(fetchUrl);
  };

  let afterId = 0;
  let notesRepaired = 0;
  let imported = 0;
  let failed = 0;
  let skipped = 0;

  for (;;) {
    const notes = await repositories.notes.listNotesWithRemoteLegacySourceUrls({
      limit: BATCH_SIZE,
      afterId,
    });
    if (notes.length === 0) break;

    for (const note of notes) {
      const result = await repairLegacyRemoteImagesInContent(note.content, {
        codec,
        importRemoteImage,
      });
      imported += result.imported;
      failed += result.failed;
      if (!result.changed) {
        skipped += 1;
        continue;
      }

      const updated = await context.lock.run(async () => {
        const raw = await repositories.notes.getRaw(note.id);
        if (
          !raw ||
          Number(raw.DeletedAt || 0) !== 0 ||
          Number(raw.ContentVersion || 0) < 1 ||
          String(raw.Content ?? '') !== note.content
        ) {
          return false;
        }
        const validResourceIds = [];
        for (const id of extractResourceIds(result.html)) {
          const resource = await repositories.resources.getById(id);
          if (resource && Number(resource.deletedAt || 0) === 0) validResourceIds.push(id);
        }
        await repositories.notes.updateFields(note.id, {
          content: result.html,
          plainText: codec.htmlToText(result.html),
        });
        await repositories.resources.replaceNoteReferences(note.id, validResourceIds);
        return true;
      });

      if (updated) notesRepaired += 1;
      else skipped += 1;
    }

    if (notes.length < BATCH_SIZE) break;
    afterId = notes[notes.length - 1].id;
    await yieldToUi();
  }

  return {
    notes: notesRepaired,
    imported,
    failed,
    skipped,
    downloads: cache.size,
  };
}

export async function retryLegacyRemoteImages() {
  const summary = await runLegacyRemoteImageRecovery(getAppContext());
  console.info('Legacy remote image retry finished', summary);
  return summary;
}
