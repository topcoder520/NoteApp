import { getPathInfo } from '@/util/path';

//寻找打开文件的app
export function fileOpener(filepath, mimeType = '') {
    const info = getPathInfo(filepath);
    const mime = mimeType || info.mimeType || 'application/octet-stream';
    return new Promise((resolve, reject) => {
        if (!window.NoteNative?.openFile) {
            reject('原生文件打开不可用');
            return;
        }
        window.NoteNative.openFile(
            { uri: filepath, mime, title: '选择应用打开' },
            () => resolve(),
            (error) => reject(error?.message || error || '打开文件失败'),
        );
    });
}
