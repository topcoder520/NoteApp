export function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, (character) => `\\${character}`);
}

export function normalizePaging({ page = 1, pageSize = 20 } = {}) {
  const normalizedPage = Number.isFinite(Number(page)) ? Math.max(1, Math.floor(Number(page))) : 1;
  const normalizedSize = Number.isFinite(Number(pageSize))
    ? Math.min(100, Math.max(1, Math.floor(Number(pageSize))))
    : 20;
  return { page: normalizedPage, pageSize: normalizedSize };
}
