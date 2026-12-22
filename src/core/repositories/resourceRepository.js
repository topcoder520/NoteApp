function mapResource(row) {
  if (!row) return null;
  return {
    id: Number(row.Id),
    kind: row.Kind,
    relPath: row.RelPath,
    originalName: row.OriginalName ?? '',
    mime: row.Mime ?? '',
    byteSize: Number(row.ByteSize || 0),
    sha256: row.Sha256,
    createdAt: Number(row.CreatedAt || 0),
    deletedAt: Number(row.DeletedAt || 0),
  };
}

const RESOURCE_COLUMNS = `
  "Id", "Kind", "RelPath", "OriginalName", "Mime", "ByteSize", "Sha256", "CreatedAt", "DeletedAt"`;

export class ResourceRepository {
  constructor(db) {
    this.db = db;
  }

  async getById(id) {
    const row = await this.db.get(
      `SELECT ${RESOURCE_COLUMNS} FROM "resource" WHERE "Id" = ?`,
      [Number(id)],
    );
    return mapResource(row);
  }

  async getBySha256(sha256) {
    const row = await this.db.get(
      `SELECT ${RESOURCE_COLUMNS} FROM "resource" WHERE "Sha256" = ?`,
      [sha256],
    );
    return mapResource(row);
  }

  async insert(resource) {
    const result = await this.db.execute(
      `INSERT INTO "resource" (
        "Kind", "RelPath", "OriginalName", "Mime", "ByteSize", "Sha256", "CreatedAt", "DeletedAt"
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        resource.kind,
        resource.relPath,
        resource.originalName,
        resource.mime,
        resource.byteSize,
        resource.sha256,
        resource.createdAt,
      ],
    );
    return result.insertId;
  }

  async markDeleted(id, timestamp) {
    return this.db.execute(
      'UPDATE "resource" SET "DeletedAt" = ? WHERE "Id" = ? AND "DeletedAt" = 0',
      [timestamp, Number(id)],
    );
  }

  async hardDelete(id) {
    return this.db.execute('DELETE FROM "resource" WHERE "Id" = ?', [Number(id)]);
  }

  async listOrphans({ before = Date.now(), limit = 100 } = {}) {
    const rows = await this.db.query(
      `SELECT ${RESOURCE_COLUMNS}
       FROM "resource" r
       WHERE r."CreatedAt" <= ?
         AND NOT EXISTS (
           SELECT 1 FROM "note_resource" nr WHERE nr."ResourceId" = r."Id"
         )
       ORDER BY r."Id" ASC
       LIMIT ?`,
      [before, Math.max(1, Math.min(1000, Number(limit) || 100))],
    );
    return rows.map(mapResource);
  }

  async listAllRelPaths() {
    const rows = await this.db.query('SELECT "RelPath" FROM "resource"');
    return rows.map((row) => row.RelPath).filter(Boolean);
  }

  async listForNote(noteId) {
    const rows = await this.db.query(
      `SELECT r."Id", r."Kind", r."RelPath", r."OriginalName", r."Mime", r."ByteSize",
              r."Sha256", r."CreatedAt", r."DeletedAt"
       FROM "resource" r
       JOIN "note_resource" nr ON nr."ResourceId" = r."Id"
       WHERE nr."NoteId" = ?
       ORDER BY r."Id" ASC`,
      [Number(noteId)],
    );
    return rows.map(mapResource);
  }

  async replaceNoteReferences(noteId, resourceIds) {
    const ids = [...new Set((resourceIds || []).map((id) => Number(id)).filter((id) => id > 0))];
    const statements = [
      { sql: 'DELETE FROM "note_resource" WHERE "NoteId" = ?', params: [Number(noteId)] },
      ...ids.map((resourceId) => ({
        sql: 'INSERT OR IGNORE INTO "note_resource" ("NoteId", "ResourceId") VALUES (?, ?)',
        params: [Number(noteId), resourceId],
      })),
    ];
    await this.db.batch(statements);
    return ids;
  }

  async countReferences(resourceId) {
    const row = await this.db.get(
      'SELECT COUNT(*) AS "count" FROM "note_resource" WHERE "ResourceId" = ?',
      [Number(resourceId)],
    );
    return Number(row.count);
  }
}
