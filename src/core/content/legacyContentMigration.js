import { convertLegacyHtml } from './legacyHtml.js';

export async function migrateLegacyNote(
  note,
  { repositories, lock, codec, resolveImage, resolveFile },
) {
  const original = String(note.content ?? '');
  const converted = await convertLegacyHtml(original, { resolveImage, resolveFile });
  const normalized = codec.normalizeHtml(converted.html);
  const plainText = codec.htmlToText(normalized);
  const status = await lock.run(async () => {
    const raw = await repositories.notes.getRaw(note.id);
    if (
      !raw ||
      Number(raw.DeletedAt || 0) !== 0 ||
      Number(raw.ContentVersion || 0) !== 0 ||
      String(raw.Content ?? '') !== original
    ) {
      return 'skipped';
    }
    await repositories.notes.updateFields(note.id, {
      content: normalized,
      plainText,
      contentVersion: 1,
    });
    await repositories.resources.replaceNoteReferences(
      note.id,
      converted.resourceIds,
    );
    return 'migrated';
  });
  return { id: note.id, title: note.title, status };
}

/**
 * Converts legacy note HTML into the Tiptap content contract and imports its
 * old images/attachments through the injected resolvers.
 *
 * The old note content is re-read under the shared write queue before the
 * final update. A concurrent legacy-editor save therefore wins and the note
 * remains at ContentVersion=0 for a later attempt instead of being overwritten.
 */
export async function migratePendingLegacyNotes({
  repositories,
  lock,
  codec,
  resolveImage,
  resolveFile,
  limit = 20,
  afterId = 0,
  onResult,
}) {
  const pending = await repositories.notes.listPendingContentMigration({ limit, afterId });
  const results = [];

  for (const note of pending) {
    try {
      const result = await migrateLegacyNote(note, {
        repositories,
        lock,
        codec,
        resolveImage,
        resolveFile,
      });
      results.push(result);
      onResult?.(result);
    } catch (error) {
      const result = { id: note.id, title: note.title, status: 'failed', error };
      results.push(result);
      onResult?.(result);
    }
  }

  return {
    processed: pending.length,
    results,
    lastId: pending.length ? pending[pending.length - 1].id : afterId,
  };
}
