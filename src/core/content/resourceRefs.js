/**
 * Extracts resource ids referenced by image/attachment nodes in stored HTML.
 * The result is deduplicated and limited to positive integer ids.
 */
export function extractResourceIds(html) {
  if (!html) return [];
  const ids = new Set();
  const pattern = /\bdata-resource-id\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/gi;
  for (const match of String(html).matchAll(pattern)) {
    const id = Number(match[1] || match[2] || match[3]);
    if (Number.isInteger(id) && id > 0) ids.add(id);
  }
  return Array.from(ids);
}
