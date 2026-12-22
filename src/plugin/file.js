import { getPathInfo } from '@/util/path';

function callNative(method, options) {
    return new Promise((resolve, reject) => {
        const native = window.NoteNative;
        if (!native?.[method]) {
            reject(new Error('原生文件操作不可用'));
            return;
        }
        native[method](options || {}, resolve, (error) => reject(error));
    });
}

//寻找打开文件的app
export function fileOpener(filepath, mimeType = '', displayName = '') {
    const info = getPathInfo(filepath);
    const mime = mimeType || info.mimeType || 'application/octet-stream';
    const options = { uri: filepath, mime, title: '选择应用打开' };
    if (displayName) options.displayName = displayName;
    return callNative('openFile', options);
}

export function fileSharer(filepath, mimeType = '', displayName = '') {
    const info = getPathInfo(filepath);
    const mime = mimeType || info.mimeType || 'application/octet-stream';
    const options = { uri: filepath, mime, title: '分享附件' };
    if (displayName) options.displayName = displayName;
    return callNative('shareFile', options);
}

/**
 * Saves a reader attachment to the public Download/NoteApp directory on
 * Android 10+. Older Android versions fall back to the system document picker.
 */
export async function saveFileToDownloads(filepath, name, mimeType = '') {
    const info = getPathInfo(filepath);
    const mime = mimeType || info.mimeType || 'application/octet-stream';
    try {
        const result = await callNative('saveFileToMediaStore', {
            sourcePath: filepath,
            name,
            mime,
            kind: 'download',
        });
        return { ...result, via: 'mediaStore' };
    } catch (error) {
        const message = error?.message || String(error || '');
        if (!/MEDIASTORE_UNSUPPORTED/.test(message)) throw error;
        const result = await callNative('exportFile', {
            sourcePath: filepath,
            name,
            mime,
        });
        return { ...result, via: 'documentPicker' };
    }
}
