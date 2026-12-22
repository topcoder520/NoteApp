export const APP_LOCK_GRACE_MS = 30 * 1000;

/**
 * Returning from the background only requires re-authentication after a short
 * grace period. This avoids prompting after routine system pickers such as a
 * camera or document picker while still protecting a real app switch.
 */
export function isRelockRequired({
  backgroundedAt,
  resumedAt,
  graceMs = APP_LOCK_GRACE_MS,
}) {
  if (!Number.isFinite(backgroundedAt) || backgroundedAt <= 0) return false;
  if (!Number.isFinite(resumedAt)) return false;
  return resumedAt - backgroundedAt >= graceMs;
}

export function appLockErrorMessage(error) {
  if (Number(error?.code) === 2) {
    return '当前无法使用生物识别，请检查系统设置后重试';
  }
  if (Number(error?.code) === 3) {
    return '验证已取消或已锁定，请重试';
  }
  return error?.msg || '身份验证失败，请重试';
}
