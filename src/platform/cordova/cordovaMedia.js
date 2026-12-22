import { mimeFromExtension, normalizeExtension } from '@/core/mime.js';

function normalizeUri(uri) {
  const value = String(uri || '');
  if (/^(?:file|content|cdvfile):\/\//i.test(value)) return value;
  if (value.startsWith('/')) return `file://${value}`;
  return value;
}

function resolveEntry(uri) {
  return new Promise((resolve, reject) => {
    if (typeof window.resolveLocalFileSystemURL !== 'function') {
      reject(new Error('Cordova File API 不可用'));
      return;
    }
    window.resolveLocalFileSystemURL(
      uri,
      resolve,
      (error) => reject(new Error(error?.message || error?.code || '无法读取文件')),
    );
  });
}

function readEntryBlob(entry) {
  return new Promise((resolve, reject) => {
    entry.file(
      (file) => {
        if (typeof file.arrayBuffer === 'function') {
          resolve(file);
          return;
        }
        const reader = new FileReader();
        reader.onload = () => resolve(new Blob([reader.result], { type: file.type || '' }));
        reader.onerror = () => reject(reader.error || new Error('读取文件失败'));
        reader.readAsArrayBuffer(file);
      },
      (error) => reject(new Error(error?.message || error?.code || '无法读取文件')),
    );
  });
}

function describeEntry(entry, fallbackName = 'file', fallbackMime = '') {
  return readEntryBlob(entry).then((blob) => {
    const name = entry.name || fallbackName;
    const extension = normalizeExtension(name, blob.type || fallbackMime, '.bin');
    return {
      blob,
      name,
      mime: blob.type || fallbackMime || mimeFromExtension(extension),
    };
  });
}

function base64ToBytes(base64) {
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function resultToMedia(result, options = {}) {
  const bytes = base64ToBytes(result.base64);
  const name = result.name || options.fallbackName || 'file';
  const mime = result.mime || options.fallbackMime || '';
  return { blob: new Blob([bytes], { type: mime }), name, mime };
}

function legacyUriCandidates(uri) {
  const candidates = [];
  const add = (value) => {
    if (value && !candidates.includes(value)) candidates.push(value);
  };
  const normalized = normalizeUri(uri);
  add(normalized);
  if (normalized.includes('%')) {
    try {
      add(normalizeUri(decodeURIComponent(normalized)));
    } catch {
      // Keep the original encoded URL candidate.
    }
  }
  // A restored backup or an OS-level external storage remount can change the
  // prefix. Rebase the old ".../files/..." suffix onto the current app folder.
  const marker = '/files/';
  const markerIndex = normalized.indexOf(marker);
  const externalDirectory = window.cordova?.file?.externalDataDirectory;
  if (markerIndex >= 0 && externalDirectory) {
    const relative = normalized.slice(markerIndex + marker.length);
    add(`${externalDirectory}${relative}`);
  }
  return candidates;
}

/**
 * Reads a legacy local file (for example an old image or attachment). Tries
 * the stored URI, a URI-decoded variant, and the current external-files prefix
 * for restored data.
 */
export async function readCordovaFileUri(uri, options = {}) {
  if (!uri) throw new Error('文件路径为空');
  let lastError;
  for (const candidate of legacyUriCandidates(uri)) {
    try {
      const entry = await resolveEntry(candidate);
      return await describeEntry(
        entry,
        options.fallbackName || 'file',
        options.fallbackMime || '',
      );
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('无法读取旧文件');
}

export async function readNativeFileUri(uri, options = {}) {
  const plugin = window.NoteNative;
  if (!plugin?.readFileBase64) throw new Error('Native file reader is unavailable');
  const result = await new Promise((resolve, reject) => {
    plugin.readFileBase64(
      uri,
      resolve,
      (error) => reject(new Error(error?.message || error || '无法读取旧文件')),
    );
  });
  return resultToMedia(result, options);
}

export async function importNativeLegacyFile(uri, options = {}) {
  const plugin = window.NoteNative;
  if (!plugin?.importLegacyFile) {
    throw new Error('Native direct legacy importer is unavailable');
  }
  const payload = {
    uri,
    kind: options.kind || 'file',
    name: options.name || '',
    mime: options.mime || '',
    extension: options.extension || '',
  };
  const result = await new Promise((resolve, reject) => {
    plugin.importLegacyFile(
      payload,
      resolve,
      (error) => reject(new Error(error?.message || error || 'Direct legacy import failed')),
    );
  });
  return result;
}

async function pickNativeMedia(options) {
  const plugin = window.NoteNative;
  if (!plugin?.pickFiles) return undefined;
  const result = await new Promise((resolve, reject) => {
    plugin.pickFiles(
      options,
      resolve,
      (error) => reject(new Error(error?.message || error || '选择文件失败')),
    );
  });
  const file = result?.files?.[0];
  if (!file) return null;
  const media = await readNativeFileUri(file.uri, {
    fallbackName: file.name,
    fallbackMime: file.mime,
  });
  return {
    blob: media.blob,
    name: file.name || media.name,
    mime: file.mime || media.mime,
  };
}

function getPicture(sourceType) {
  return new Promise((resolve, reject) => {
    const camera = window.navigator?.camera;
    const Camera = window.Camera;
    if (!camera?.getPicture || !Camera) {
      reject(new Error('相机插件不可用'));
      return;
    }
    camera.getPicture(
      resolve,
      (error) => reject(new Error(String(error || '选择图片失败'))),
      {
        quality: 88,
        destinationType: Camera.DestinationType.FILE_URI,
        sourceType,
        allowEdit: false,
        correctOrientation: true,
        encodingType: Camera.EncodingType.JPEG,
        mediaType: Camera.MediaType?.PICTURE,
        saveToPhotoAlbum: false,
      },
    );
  });
}

export async function pickCordovaImage({ source = 'gallery' } = {}) {
  if (source !== 'camera') {
    const picked = await pickNativeMedia({
      mimeTypes: ['image/*'],
      allowMultiple: false,
    });
    if (picked !== undefined) return picked;
  }
  const Camera = window.Camera;
  if (!Camera?.PictureSourceType) {
    throw new Error('相机插件不可用');
  }
  const sourceType =
    source === 'camera'
      ? Camera.PictureSourceType.CAMERA
      : Camera.PictureSourceType.SAVEDPHOTOALBUM;
  const uri = await getPicture(sourceType);
  const entry = await resolveEntry(normalizeUri(uri));
  return describeEntry(entry, 'image', 'image/jpeg');
}

export async function pickCordovaFile() {
  const picked = await pickNativeMedia({ allowMultiple: false });
  if (picked === undefined) throw new Error('文件选择插件不可用');
  return picked;
}

export async function downloadCordovaImage(url) {
  if (!/^https:\/\//i.test(String(url || ''))) {
    throw new Error('仅支持 HTTPS 图片地址');
  }
  if (window.NoteNative?.downloadFile) {
    const result = await new Promise((resolve, reject) => {
      window.NoteNative.downloadFile(url, resolve, (error) => {
        reject(new Error(error?.message || error || '图片下载失败'));
      });
    });
    return resultToMedia(result, {
      fallbackName: 'image',
      fallbackMime: 'image/jpeg',
    });
  }
  throw new Error('原生下载插件不可用');
}
