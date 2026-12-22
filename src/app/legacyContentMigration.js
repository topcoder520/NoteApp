import { createContentCodec } from '@/core/content/codec.js';
import {
  migrateLegacyNote,
  migratePendingLegacyNotes,
} from '@/core/content/legacyContentMigration.js';
import { getAppContext } from './context.js';
import { createLegacyContentResolvers } from './legacyContentResolvers.js';

const BATCH_SIZE = 10;
const BATCH_DELAY_MS = 30;

function yieldToUi() {
  return new Promise((resolve) => setTimeout(resolve, BATCH_DELAY_MS));
}

let runtime = null;

function getMigrationRuntime() {
  if (!runtime) {
    const context = getAppContext();
    runtime = {
      context,
      codec: createContentCodec(),
      resolvers: createLegacyContentResolvers(context),
    };
  }
  return runtime;
}

export async function migrateLegacyNoteOnDemand(noteId) {
  const { context, codec, resolvers } = getMigrationRuntime();
  const raw = await context.repositories.notes.getRaw(noteId);
  if (!raw) return { id: noteId, status: 'missing' };
  if (
    Number(raw.SType || 0) !== 0 ||
    Number(raw.DeletedAt || 0) !== 0 ||
    Number(raw.ContentVersion || 0) !== 0
  ) {
    return { id: noteId, status: 'not-legacy' };
  }
  return migrateLegacyNote(
    {
      id: Number(raw.Id),
      title: raw.Title ?? '',
      content: raw.Content ?? '',
    },
    {
      repositories: context.repositories,
      lock: context.lock,
      codec,
      resolveImage: resolvers.resolveImage,
      resolveFile: resolvers.resolveFile,
    },
  );
}

/**
 * Background conversion of old HTML and old image/attachment files. Runs only
 * after the app has booted; each note keeps its old version if the conversion
 * or its commit fails.
 */
export async function startLegacyContentMigration() {
  const { context, codec, resolvers } = getMigrationRuntime();
  let afterId = 0;
  let migrated = 0;
  let skipped = 0;
  let failed = 0;

  for (;;) {
    const batch = await migratePendingLegacyNotes({
      repositories: context.repositories,
      lock: context.lock,
      codec,
      resolveImage: resolvers.resolveImage,
      resolveFile: resolvers.resolveFile,
      limit: BATCH_SIZE,
      afterId,
      onResult: (result) => {
        if (result.status === 'migrated') migrated += 1;
        else if (result.status === 'skipped') skipped += 1;
        else if (result.status === 'failed') {
          failed += 1;
          console.warn('Legacy note conversion failed', result.id, result.error);
        }
      },
    });
    if (batch.processed === 0) break;
    afterId = batch.lastId;
    if (batch.processed < BATCH_SIZE) break;
    await yieldToUi();
  }

  const summary = { migrated, skipped, failed };
  if (migrated || skipped || failed) {
    console.info('Legacy content migration finished', summary);
  }
  return summary;
}
