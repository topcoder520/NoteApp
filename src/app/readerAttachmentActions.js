const CORDOVA_ATTACHMENT_ACTIONS = [
  { name: '打开' },
  { name: '分享' },
  { name: '保存到下载' },
];

export function readerAttachmentActions(isCordova) {
  return isCordova ? CORDOVA_ATTACHMENT_ACTIONS.map((action) => ({ ...action })) : [];
}

export function resolveAttachmentName({ fileName, originalName, relPath } = {}) {
  const pathName = String(relPath || '').split(/[\\/]/).pop();
  return [originalName, fileName, pathName]
    .map((value) => String(value || '').trim())
    .find(Boolean) || '附件';
}

export function safeAttachmentName(name) {
  const cleaned = String(name || '')
    .replace(/[\\/]/g, '_')
    .replace(/\.{2,}/g, '.')
    .trim();
  return cleaned || '附件';
}
