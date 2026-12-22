function mapCategory(row) {
  if (!row) return null;
  return {
    id: Number(row.Id),
    name: row.CName ?? '',
    knowledgeBaseId: Number(row.note_Id || 0),
    description: row.Des ?? '',
    createTime: row.CreateTime ?? '',
    state: row.State == null ? 1 : Number(row.State),
    timestamp: row.Timestamp == null ? 0 : Number(row.Timestamp),
    deletedAt: Number(row.DeletedAt || 0),
    totalNotes: row.TotalNoteNum == null ? undefined : Number(row.TotalNoteNum),
    knowledgeBaseTitle: row.KnowledgeBaseTitle ?? null,
  };
}

export class CategoryRepository {
  constructor(db) {
    this.db = db;
  }

  async listByKnowledgeBase(knowledgeBaseId) {
    const rows = await this.db.query(
      `SELECT c."Id", c."CName", c."Timestamp", c."note_Id", c."Des", c."CreateTime",
              c."State", c."DeletedAt",
              (SELECT COUNT(1) FROM "note" n
               WHERE n."SType" = 0 AND n."note_category_Id" = c."Id" AND n."DeletedAt" = 0)
                AS "TotalNoteNum"
       FROM "note_category" c
       WHERE c."note_Id" = ? AND c."DeletedAt" = 0 AND c."State" = 1
       ORDER BY c."Timestamp" ASC, c."Id" ASC`,
      [Number(knowledgeBaseId)],
    );
    return rows.map(mapCategory);
  }

  async getById(id) {
    const row = await this.db.get(
      `SELECT c."Id", c."CName", c."Timestamp", c."note_Id", c."Des", c."CreateTime",
              c."State", c."DeletedAt", kb."Title" AS "KnowledgeBaseTitle"
       FROM "note_category" c
       LEFT JOIN "note" kb
         ON kb."Id" = c."note_Id" AND kb."SType" = 1 AND kb."DeletedAt" = 0
       WHERE c."Id" = ? AND c."DeletedAt" = 0 AND c."State" = 1`,
      [Number(id)],
    );
    return mapCategory(row);
  }

  async create(category) {
    const result = await this.db.execute(
      `INSERT INTO "note_category" (
        "CName", "Timestamp", "note_Id", "Des", "CreateTime", "State", "DeletedAt"
      ) VALUES (?, ?, ?, ?, ?, 1, 0)`,
      [
        category.name,
        category.timestamp,
        category.knowledgeBaseId,
        category.description,
        category.createTime,
      ],
    );
    return result.insertId;
  }

  async updateFields(id, fields) {
    const columns = {
      name: 'CName',
      description: 'Des',
    };
    const sets = [];
    const params = [];
    for (const [key, column] of Object.entries(columns)) {
      if (fields[key] !== undefined) {
        sets.push(`"${column}" = ?`);
        params.push(fields[key]);
      }
    }
    if (sets.length === 0) return { rowsAffected: 0 };
    params.push(Number(id));
    return this.db.execute(
      `UPDATE "note_category" SET ${sets.join(', ')}
       WHERE "Id" = ? AND "DeletedAt" = 0`,
      params,
    );
  }

  async softDelete(id, timestamp) {
    return this.db.execute(
      `UPDATE "note_category" SET "DeletedAt" = ?, "State" = 1
       WHERE "Id" = ? AND "DeletedAt" = 0`,
      [timestamp, Number(id)],
    );
  }

  async countNotes(categoryId) {
    const row = await this.db.get(
      `SELECT COUNT(*) AS "count" FROM "note"
       WHERE "SType" = 0 AND "DeletedAt" = 0 AND "note_category_Id" = ?`,
      [Number(categoryId)],
    );
    return Number(row.count);
  }
}
