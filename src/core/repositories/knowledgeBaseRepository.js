import { normalizePaging } from '../db/queryUtils.js';

const KB_COLUMNS = `
  n."Id", n."ParentId", n."SType", n."Title", n."Category", n."note_category_Id",
  n."Content", n."CreateTime", n."State", n."Year", n."Month", n."Day", n."Sort",
  n."Timestamp", n."DeletedAt", n."PlainText", n."ContentVersion",
  (SELECT COUNT(1) FROM "note" child
   WHERE child."SType" = 0 AND child."ParentId" = n."Id" AND child."DeletedAt" = 0)
    AS "totalNotes"`;

function mapKnowledgeBase(row) {
  if (!row) return null;
  return {
    id: Number(row.Id),
    title: row.Title ?? '',
    content: row.Content ?? '',
    createTime: row.CreateTime ?? '',
    state: row.State == null ? 1 : Number(row.State),
    year: row.Year == null ? null : Number(row.Year),
    month: row.Month == null ? null : Number(row.Month),
    day: row.Day == null ? null : Number(row.Day),
    sort: row.Sort == null ? 1 : Number(row.Sort),
    timestamp: row.Timestamp == null ? 0 : Number(row.Timestamp),
    deletedAt: Number(row.DeletedAt || 0),
    plainText: row.PlainText ?? null,
    contentVersion: Number(row.ContentVersion || 0),
    totalNotes: Number(row.totalNotes || 0),
  };
}

export class KnowledgeBaseRepository {
  constructor(db) {
    this.db = db;
  }

  async list({ page = 1, pageSize = 20 } = {}) {
    const paging = normalizePaging({ page, pageSize });
    const offset = (paging.page - 1) * paging.pageSize;
    const rows = await this.db.query(
      `SELECT ${KB_COLUMNS}
       FROM "note" n
       WHERE n."SType" = 1 AND n."DeletedAt" = 0 AND n."State" = 1
       ORDER BY n."Sort" DESC, n."Timestamp" DESC, n."Id" DESC
       LIMIT ? OFFSET ?`,
      [paging.pageSize, offset],
    );
    return rows.map(mapKnowledgeBase);
  }

  async listAll() {
    const rows = await this.db.query(
      `SELECT ${KB_COLUMNS}
       FROM "note" n
       WHERE n."SType" = 1 AND n."DeletedAt" = 0 AND n."State" = 1
       ORDER BY n."Sort" DESC, n."Timestamp" DESC, n."Id" DESC`,
    );
    return rows.map(mapKnowledgeBase);
  }

  async getById(id) {
    const row = await this.db.get(
      `SELECT ${KB_COLUMNS}
       FROM "note" n
       WHERE n."Id" = ? AND n."SType" = 1 AND n."DeletedAt" = 0 AND n."State" = 1`,
      [Number(id)],
    );
    return row ? mapKnowledgeBase(row) : null;
  }

  async createWithCategories(knowledgeBase, categories) {
    const statements = [
      {
        sql: `INSERT INTO "note" (
          "Id", "ParentId", "SType", "Title", "Category", "note_category_Id", "Content",
          "CreateTime", "State", "Year", "Month", "Day", "Sort", "Timestamp",
          "DeletedAt", "PlainText", "ContentVersion"
        ) VALUES (?, 0, 1, ?, '', 0, ?, ?, 1, ?, ?, ?, ?, ?, 0, ?, 0)`,
        params: [
          knowledgeBase.id,
          knowledgeBase.title,
          knowledgeBase.content,
          knowledgeBase.createTime,
          knowledgeBase.year,
          knowledgeBase.month,
          knowledgeBase.day,
          knowledgeBase.sort,
          knowledgeBase.timestamp,
          knowledgeBase.plainText,
        ],
      },
      ...categories.map((category) => ({
        sql: `INSERT INTO "note_category" (
          "Id", "CName", "Timestamp", "note_Id", "Des", "CreateTime", "State", "DeletedAt"
        ) VALUES (?, ?, ?, ?, ?, ?, 1, 0)`,
        params: [
          category.id,
          category.name,
          category.timestamp,
          knowledgeBase.id,
          category.description,
          category.createTime,
        ],
      })),
    ];
    await this.db.batch(statements);
    return knowledgeBase.id;
  }

  async updateFields(id, fields) {
    const columns = {
      title: 'Title',
      content: 'Content',
      plainText: 'PlainText',
      timestamp: 'Timestamp',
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
      `UPDATE "note" SET ${sets.join(', ')}
       WHERE "Id" = ? AND "SType" = 1 AND "DeletedAt" = 0`,
      params,
    );
  }

  async setSort(id, sort) {
    return this.db.execute(
      `UPDATE "note" SET "Sort" = ?
       WHERE "Id" = ? AND "SType" = 1 AND "DeletedAt" = 0`,
      [sort, Number(id)],
    );
  }

  async softDeleteWithCategories(id, timestamp) {
    await this.db.batch([
      {
        sql: `UPDATE "note_category"
              SET "DeletedAt" = ?, "State" = 1
              WHERE "note_Id" = ? AND "DeletedAt" = 0`,
        params: [timestamp, Number(id)],
      },
      {
        sql: `UPDATE "note"
              SET "DeletedAt" = ?, "State" = 1
              WHERE "Id" = ? AND "SType" = 1 AND "DeletedAt" = 0`,
        params: [timestamp, Number(id)],
      },
    ]);
  }

  async countNotesForDeletion(id) {
    const row = await this.db.get(
      `SELECT COUNT(*) AS "count"
       FROM "note"
       WHERE "SType" = 0 AND "DeletedAt" = 0
         AND ("ParentId" = ? OR "note_category_Id" IN (
           SELECT "Id" FROM "note_category" WHERE "note_Id" = ?
         ))`,
      [Number(id), Number(id)],
    );
    return Number(row.count);
  }
}
