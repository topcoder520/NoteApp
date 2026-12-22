import { describe, expect, it, vi } from 'vitest';
import {
  loadReadingProgress,
  normalizeReadingProgress,
  readingProgressKey,
  resolveReadingTop,
  saveReadingProgress,
} from '../../src/app/readingProgress.js';

describe('reading progress persistence', () => {
  it('normalizes saved positions and ignores malformed values', () => {
    expect(normalizeReadingProgress('{"scrollTop":1200.4,"scrollRatio":1.5,"updatedAt":9}'))
      .toEqual({ scrollTop: 1200, scrollRatio: 1, updatedAt: 9 });
    expect(normalizeReadingProgress({ scrollTop: 10, scrollRatio: -0.2, updatedAt: 0 }))
      .toEqual({ scrollTop: 10, scrollRatio: 0, updatedAt: 0 });
    expect(normalizeReadingProgress('not-json')).toBeNull();
    expect(normalizeReadingProgress({ scrollTop: -1, scrollRatio: 0.2 })).toBeNull();
    expect(normalizeReadingProgress(null)).toBeNull();
    expect(normalizeReadingProgress({ scrollTop: 1 })).toBeNull();
  });

  it('saves and loads progress per note without touching other notes', async () => {
    const values = new Map();
    const settings = {
      get: vi.fn(async (key, fallback = null) => (
        values.has(key) ? values.get(key) : fallback
      )),
      set: vi.fn(async (key, value) => {
        values.set(key, value);
      }),
    };

    await expect(saveReadingProgress(settings, 171, {
      scrollTop: 900,
      scrollRatio: 0.5,
      updatedAt: 123,
    })).resolves.toBe(true);
    await expect(saveReadingProgress(settings, 172, {
      scrollTop: 300,
      scrollRatio: 0.25,
      updatedAt: 124,
    })).resolves.toBe(true);

    expect(readingProgressKey(171)).toBe('readingProgress:171');
    await expect(loadReadingProgress(settings, 171)).resolves.toEqual({
      scrollTop: 900,
      scrollRatio: 0.5,
      updatedAt: 123,
    });
    await expect(loadReadingProgress(settings, 172)).resolves.toEqual({
      scrollTop: 300,
      scrollRatio: 0.25,
      updatedAt: 124,
    });
    await expect(loadReadingProgress(settings, 173)).resolves.toBeNull();
    await expect(saveReadingProgress(settings, 171, { scrollTop: -5, scrollRatio: 0 }))
      .resolves.toBe(false);
  });

  it('converts the saved ratio against the current scroll range', () => {
    expect(resolveReadingTop({ scrollRatio: 0.25 }, 4000)).toBe(1000);
    expect(resolveReadingTop({ scrollRatio: 2 }, 4000)).toBe(4000);
    expect(resolveReadingTop({ scrollRatio: 0.5 }, -10)).toBe(0);
    expect(resolveReadingTop(null, 4000)).toBe(0);
  });
});
