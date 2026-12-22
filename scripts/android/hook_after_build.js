const fs = require('fs');
const path = require('path');

function formatSize(bytes) {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${bytes} bytes`;
}

module.exports = async function hookAfterBuild(context) {
  if (!context.opts.platforms.includes('android')) return;

  const options = context.opts.options || {};
  const buildType = options.release ? 'release' : 'debug';
  const buildConfig = String(options.buildConfig || '');
  const outputType = buildConfig.includes('aab') ? 'aab' : 'apk';
  const projectRoot = context.opts.projectRoot;
  const filePath =
    outputType === 'aab'
      ? path.join(projectRoot, 'platforms', 'android', 'app', 'build', 'outputs', 'bundle', buildType, `app-${buildType}.aab`)
      : path.join(projectRoot, 'platforms', 'android', 'app', 'build', 'outputs', 'apk', buildType, `app-${buildType}.apk`);

  try {
    const stats = await fs.promises.stat(filePath);
    console.log(`>构建类型：${buildType}`);
    console.log(`>构建产物：${filePath}`);
    console.log(`>构建文件大小：${formatSize(stats.size)}`);
  } catch {
    console.warn(`>未找到构建产物：${filePath}`);
  }
};
