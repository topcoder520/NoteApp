let noteListDirty = false;

export function markNoteListDirty() {
  noteListDirty = true;
}

export function consumeNoteListDirty() {
  if (!noteListDirty) return false;
  noteListDirty = false;
  return true;
}
