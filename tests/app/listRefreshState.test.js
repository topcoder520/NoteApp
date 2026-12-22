import { describe, expect, it } from 'vitest';
import {
  consumeNoteListDirty,
  markNoteListDirty,
} from '../../src/app/listRefreshState.js';

describe('note list refresh state', () => {
  it('lets the next activated list consume a pending refresh once', () => {
    expect(consumeNoteListDirty()).toBe(false);

    markNoteListDirty();
    expect(consumeNoteListDirty()).toBe(true);
    expect(consumeNoteListDirty()).toBe(false);
  });
});
