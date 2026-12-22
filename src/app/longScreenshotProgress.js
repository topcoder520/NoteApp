function clampProgress(progress = {}) {
  const total = Math.max(1, Math.floor(Number(progress.total) || 1));
  const completed = Math.min(total, Math.max(0, Math.floor(Number(progress.completed) || 0)));
  return { total, completed, format: progress.format === 'pdf' ? 'pdf' : 'image' };
}

export function describeLongScreenshotProgress(progress = {}) {
  const { total, completed, format } = clampProgress(progress);
  switch (progress.phase) {
    case 'prepare':
      return { message: `准备渲染 ${total} 段…`, percent: 0 };
    case 'capture':
      return {
        message: `已完成 ${completed}/${total} 段…`,
        percent: Math.min(80, Math.max(0, Math.round((completed / total) * 80))),
      };
    case 'compose':
      return {
        message: format === 'pdf' ? '正在合成 PDF…' : '正在合成长截图…',
        percent: 85,
      };
    case 'save':
      return { message: '正在保存…', percent: 95 };
    case 'done':
      return { message: '已完成', percent: 100 };
    default:
      return { message: '正在生成…', percent: 0 };
  }
}
