export function dataUrlToBlob(dataUrl) {
  const comma = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:') || comma < 0) {
    throw new Error('无效的图片数据');
  }
  const meta = dataUrl.slice(5, comma);
  const rawData = dataUrl.slice(comma + 1);
  const parts = meta.split(';');
  const mime = parts[0] || 'application/octet-stream';
  const isBase64 = parts.slice(1).some((part) => part.toLowerCase() === 'base64');
  let bytes;
  if (isBase64) {
    const binary = atob(decodeURIComponent(rawData));
    bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
  } else {
    bytes = new TextEncoder().encode(decodeURIComponent(rawData));
  }
  return new Blob([bytes], { type: mime });
}
