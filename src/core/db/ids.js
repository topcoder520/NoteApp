export async function nextId(db, table) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(table)) {
    throw new Error(`Unsafe table name: ${table}`);
  }
  const row = await db.get(`SELECT COALESCE(MAX("Id"), 0) + 1 AS "nextId" FROM "${table}"`);
  return Number(row.nextId);
}
