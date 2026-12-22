export function waitForCordovaReady() {
  if (window.__NOTEAPP_DEVICE_READY__) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const onReady = () => {
      window.__NOTEAPP_DEVICE_READY__ = true;
      resolve();
    };
    window.addEventListener('noteapp:deviceready', onReady, { once: true });
    document.addEventListener('deviceready', onReady, { once: true });
  });
}
