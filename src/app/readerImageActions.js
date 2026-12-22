const CORDOVA_IMAGE_ACTIONS = [
  { name: '保存到下载' },
  { name: '分享图片' },
];

export function readerImageActions(isCordova) {
  return isCordova
    ? CORDOVA_IMAGE_ACTIONS.map((action) => ({ ...action }))
    : [];
}
