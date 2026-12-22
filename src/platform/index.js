/**
 * Select the runtime adapter. The web adapter is intentionally DEV-only:
 * production packages use SQLite through Cordova.
 */
export async function createPlatform() {
  const hasCordova =
    typeof window !== 'undefined' && Boolean(window.cordova) && window.cordova.platformId !== 'browser';

  if (hasCordova) {
    const { CordovaPlatform } = await import('./cordova/cordovaPlatform.js');
    return new CordovaPlatform();
  }

  if (import.meta.env.DEV) {
    const { WebPlatform } = await import('./web/webPlatform.js');
    return new WebPlatform();
  }

  throw new Error('当前运行环境不支持数据存储：请在 NoteApp 容器内运行，或使用 npm run dev 预览。');
}
