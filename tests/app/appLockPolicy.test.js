// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  APP_LOCK_GRACE_MS,
  appLockErrorMessage,
  isRelockRequired,
} from '../../src/app/appLockPolicy.js';

describe('app lock policy', () => {
  it('re-locks only after the background grace period', () => {
    const pausedAt = Date.UTC(2026, 11, 21, 12, 0, 0);
    expect(isRelockRequired({ backgroundedAt: 0, resumedAt: pausedAt })).toBe(false);
    expect(isRelockRequired({
      backgroundedAt: pausedAt,
      resumedAt: pausedAt + APP_LOCK_GRACE_MS - 1,
    })).toBe(false);
    expect(isRelockRequired({
      backgroundedAt: pausedAt,
      resumedAt: pausedAt + APP_LOCK_GRACE_MS,
    })).toBe(true);
    expect(isRelockRequired({
      backgroundedAt: pausedAt,
      resumedAt: pausedAt - 1,
    })).toBe(false);
  });

  it('turns biometric failures into actionable messages', () => {
    expect(appLockErrorMessage({ code: 2 })).toContain('无法使用生物识别');
    expect(appLockErrorMessage({ code: 3 })).toContain('请重试');
    expect(appLockErrorMessage({ code: 1, msg: '系统错误' })).toBe('系统错误');
    expect(appLockErrorMessage(null)).toBe('身份验证失败，请重试');
  });
});
