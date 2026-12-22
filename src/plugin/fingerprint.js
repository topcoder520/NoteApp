function callNative(method, options) {
  return new Promise((resolve, reject) => {
    const native = window.NoteNative;
    if (!native?.[method]) {
      reject(new Error('原生生物识别不可用'));
      return;
    }
    native[method](
      options || {},
      resolve,
      (error) => reject(error),
    );
  });
}

function normalizeNativeError(error) {
  let data = error;
  if (typeof error === 'string') {
    try {
      data = JSON.parse(error);
    } catch {
      data = { message: error };
    }
  }
  const code = Number(data?.code);
  return {
    code: Number.isFinite(code) ? code : 1,
    msg: data?.message || String(error || '指纹解锁失败'),
    systemCode: data?.systemCode,
  };
}

export async function BiometricAvailable(options = { allowDeviceCredential: true }) {
  if (window.NoteNative?.isBiometricAvailable) {
    return callNative('isBiometricAvailable', options);
  }
  return { available: false, status: -1 };
}

// App lock validation. A failed or canceled prompt is an error (not a silent
// bypass); the caller decides whether to exit or return to the lock screen.
export async function FingerprintVerification(options = {}) {
  if (window.NoteNative?.biometricAuthenticate) {
    try {
      const result = await callNative('biometricAuthenticate', {
        title: '指纹验证',
        subtitle: '请验证身份以打开笔记',
        allowDeviceCredential: true,
        ...options,
      });
      return { authenticated: Boolean(result?.authenticated ?? true) };
    } catch (error) {
      throw normalizeNativeError(error);
    }
  }

  throw { code: 2, msg: '生物识别不可用' };
}
