(function () {
  function markReady() {
    window.__NOTEAPP_DEVICE_READY__ = true;
    window.dispatchEvent(new CustomEvent('noteapp:deviceready'));
  }

  if (window.__NOTEAPP_DEVICE_READY__) return;
  document.addEventListener('deviceready', markReady, false);
})();
