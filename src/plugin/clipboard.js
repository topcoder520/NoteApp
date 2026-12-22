function nativeCall(method, ...requests) {
  return new Promise((resolve, reject) => {
    const native = window.NoteNative;
    if (!native?.[method]) {
      reject(new Error('原生剪贴板不可用'));
      return;
    }
    native[method](
      ...requests,
      resolve,
      (error) => reject(error?.message || error || '剪贴板操作失败'),
    );
  });
}

export async function copyText(text) {
  if (window.NoteNative?.copyText) {
    await nativeCall('copyText', text);
    return;
  }
  if (window.navigator?.clipboard?.writeText) {
    await window.navigator.clipboard.writeText(text);
    return;
  }
  throw new Error('当前环境不支持剪贴板');
}

export async function pasteText() {
  if (window.NoteNative?.pasteText) {
    const result = await nativeCall('pasteText');
    return result?.text ?? '';
  }
  if (window.navigator?.clipboard?.readText) {
    return window.navigator.clipboard.readText();
  }
  throw new Error('当前环境不支持剪贴板');
}

export async function clearText() {
  if (window.NoteNative?.clearClipboard) {
    await nativeCall('clearClipboard');
    return;
  }
  if (window.navigator?.clipboard?.writeText) {
    await window.navigator.clipboard.writeText('');
    return;
  }
  throw new Error('当前环境不支持剪贴板');
}
