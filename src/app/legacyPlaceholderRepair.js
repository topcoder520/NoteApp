import { createContentCodec } from '@/core/content/codec.js';
import { extractResourceIds } from '@/core/content/resourceRefs.js';
import { getAppContext } from './context.js';
import {
  importLegacyFileDirect,
  isLocalLegacyUri,
  legacyFileBasename,
  supportsDirectLegacyFileImport,
} from './legacyResourceImport.js';

const BATCH_SIZE = 20;
const BATCH_DELAY_MS = 30;

function yieldToUi() {
  return new Promise((resolve) => setTimeout(resolve, BATCH_DELAY_MS));
}

export async function repairLegacyPlaceholderContent(
  content,
  { codec, importLegacyResource },
) {
  if (!content || !content.includes('data-source-url')) {
    return { html: content, changed: false, imported: 0, failed: 0 };
  }

  const template = document.createElement('template');
  template.innerHTML = content;
  const elements = Array.from(
    template.content.querySelectorAll('img[data-source-url], .note-attachment[data-source-url]'),
  );
  let changed = false;
  let imported = 0;
  let failed = 0;

  for (const element of elements) {
    if (element.hasAttribute('data-resource-id')) continue;
    const source = element.getAttribute('data-source-url') || '';
    if (!isLocalLegacyUri(source)) continue;
    const kind = element.tagName === 'IMG' ? 'image' : 'file';
    const fallbackName =
      kind === 'image'
        ? element.getAttribute('alt') || ''
        : element.getAttribute('data-attachment-name') || element.textContent?.trim() || '';
    const name =
      kind === 'image'
        ? legacyFileBasename(source, fallbackName)
        : fallbackName || legacyFileBasename(source, '');
    const mime = element.getAttribute('data-mime') || '';

    let resource;
    try {
      resource = await importLegacyResource({ uri: source, kind, name, mime });
    } catch (error) {
      console.warn('Legacy placeholder import failed', source, error);
      failed += 1;
      continue;
    }

    element.setAttribute('data-resource-id', String(resource.id));
    if (kind !== 'image') {
      const resourceMime = resource.mime || mime;
      if (resourceMime) element.setAttribute('data-mime', resourceMime);
    }
    element.removeAttribute('data-source-url');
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

export async function startLegacyPlaceholderRepair() {
  const context = getAppContext();
  if (!supportsDirectLegacyFileImport(context.platform)) {
    return { notes: 0, resources: 0, failed: 0, skipped: 0 };
  }

  const codec = createContentCodec();
  const repositories = context.repositories;
  const services = context.services;
  let afterId = 0;
  let notesRepaired = 0;
  let resourcesImported = 0;
  let failed = 0;
  let skipped = 0;

  for (;;) {
    const notes = await repositories.notes.listNotesWithLocalLegacySourceUrls({
      limit: BATCH_SIZE,
      afterId,
    });
    if (notes.length === 0) break;

    for (const note of notes) {
      const result = await repairLegacyPlaceholderContent(note.content, {
        codec,
        importLegacyResource: (options) =>
          importLegacyFileDirect({
            platform: context.platform,
            resources: services.resources,
            ...options,
          }),
      });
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

      if (updated) {
        notesRepaired += 1;
        resourcesImported += result.imported;
      } else {
        skipped += 1;
      }
    }

    if (notes.length < BATCH_SIZE) break;
    afterId = notes[notes.length - 1].id;
    await yieldToUi();
  }

  const summary = { notes: notesRepaired, resources: resourcesImported, failed, skipped };
  if (notesRepaired || failed) {
    console.info('Legacy placeholder repair finished', summary);
  }
  return summary;
}
