import { describe, expect, it } from 'vitest';
import { describeLongScreenshotProgress } from '../../src/app/longScreenshotProgress.js';

describe('long screenshot progress messages', () => {
  it('maps capture, compose, save, and done phases to progress', () => {
    expect(describeLongScreenshotProgress({
      phase: 'prepare',
      total: 4,
    })).toEqual({ message: '准备渲染 4 段…', percent: 0 });
    expect(describeLongScreenshotProgress({
      phase: 'capture',
      completed: 2,
      total: 4,
    })).toEqual({ message: '已完成 2/4 段…', percent: 40 });
    expect(describeLongScreenshotProgress({
      phase: 'compose',
      format: 'pdf',
      total: 4,
    })).toEqual({ message: '正在合成 PDF…', percent: 85 });
    expect(describeLongScreenshotProgress({
      phase: 'compose',
      format: 'image',
      total: 4,
    })).toEqual({ message: '正在合成长截图…', percent: 85 });
    expect(describeLongScreenshotProgress({ phase: 'save' })).toEqual({
      message: '正在保存…',
      percent: 95,
    });
    expect(describeLongScreenshotProgress({ phase: 'done' })).toEqual({
      message: '已完成',
      percent: 100,
    });
  });

  it('clamps invalid progress totals and completion values', () => {
    expect(describeLongScreenshotProgress({
      phase: 'capture',
      completed: 9,
      total: 2,
    })).toEqual({ message: '已完成 2/2 段…', percent: 80 });
    expect(describeLongScreenshotProgress({
      phase: 'capture',
      completed: -1,
      total: 0,
    })).toEqual({ message: '已完成 0/1 段…', percent: 0 });
    expect(describeLongScreenshotProgress({ phase: 'unknown' })).toEqual({
      message: '正在生成…',
      percent: 0,
    });
  });
});
