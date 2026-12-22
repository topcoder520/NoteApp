// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('html2canvas-pro', () => ({ default: vi.fn() }));
vi.mock('@/platform/cordova/cordovaTempFiles.js', () => ({
  writeTempFile: vi.fn(async (name) => `/cache/${name}`),
  removeTempFile: vi.fn(async () => {}),
}));

import html2canvas from 'html2canvas-pro';
import {
  exportLongScreenshot,
  resolveSegmentHeight,
} from '../../src/plugin/longScreenshot.js';

function fakeCanvas() {
  return {
    width: 0,
    height: 0,
    toBlob(callback) {
      callback({
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      });
    },
  };
}

describe('long screenshot export', () => {
  let element;

  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (callback) => {
      callback(0);
      return 0;
    });
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { ready: Promise.resolve() },
    });
    html2canvas.mockImplementation(async () => fakeCanvas());
    element = document.createElement('div');
    Object.defineProperty(element, 'scrollWidth', { configurable: true, value: 120 });
    Object.defineProperty(element, 'scrollHeight', { configurable: true, value: 2500 });
    document.body.appendChild(element);
    window.NoteNative = {
      composeLongImage: vi.fn((_options, success) => success({ path: '/cache/composed.jpg' })),
      createPdfFromImages: vi.fn((_options, success) => success({ path: '/cache/composed.pdf' })),
      saveFileToMediaStore: vi.fn((_options, success) => success({ name: 'output.jpg' })),
    };
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
    delete window.NoteNative;
  });

  it('reports capture, compose, save, and done progress', async () => {
    const progress = [];
    const result = await exportLongScreenshot(element, {
      format: 'image',
      title: '进度测试',
      onProgress: (event) => progress.push(event),
    });

    expect(result.cancelled).toBe(false);
    expect(html2canvas).toHaveBeenCalledTimes(2);
    expect(html2canvas.mock.calls.map((call) => call[1].height)).toEqual([2400, 100]);
    expect(progress.map((event) => event.phase)).toEqual([
      'prepare',
      'capture',
      'capture',
      'compose',
      'save',
      'done',
    ]);
    expect(progress.every((event) => event.format === 'image')).toBe(true);
    expect(progress[0]).toEqual({
      phase: 'prepare',
      completed: 0,
      total: 2,
      format: 'image',
    });
    expect(progress.filter((event) => event.phase === 'capture')).toEqual([
      { phase: 'capture', completed: 1, total: 2, format: 'image' },
      { phase: 'capture', completed: 2, total: 2, format: 'image' },
    ]);
    expect(window.NoteNative.composeLongImage).toHaveBeenCalledTimes(1);
  });

  it('raises the segment height without exceeding the per-segment pixel budget', () => {
    expect(resolveSegmentHeight(360, 2)).toBe(2400);
    expect(resolveSegmentHeight(768, 2)).toBe(1302);
    expect(resolveSegmentHeight(1080, 2)).toBe(1200);
  });

  it('rejects very long exports before any segment is captured', async () => {
    Object.defineProperty(element, 'scrollHeight', {
      configurable: true,
      value: 200000,
    });

    await expect(exportLongScreenshot(element, {
      format: 'pdf',
      title: '超长内容',
    })).rejects.toMatchObject({
      code: 'SCREENSHOT_TOO_LONG',
      segmentCount: 84,
    });
    expect(html2canvas).not.toHaveBeenCalled();
  });
});
