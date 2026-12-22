import { escapeLike, normalizePaging } from '../db/queryUtils.js';

const NOTE_COLUMNS = `
  n."Id", n."ParentId", n."SType", n."Title", n."Category", n."note_category_Id",
  n."CreateTime", n."State", n."Year", n."Month", n."Day", n."Sort", n."Timestamp",
  n."DeletedAt", n."ContentVersion",
  nc."CName" AS "CategoryName", kb."Title" AS "KnowledgeBaseTitle"`;

const NOTE_JOINS = `
  FROM "note" n
  LEFT JOIN "note_category" nc
    ON nc."Id" = n."note_category_Id" AND nc."DeletedAt" = 0
  LEFT JOIN "note" kb
    ON kb."Id" = n."ParentId" AND kb."SType" = 1 AND kb."DeletedAt" = 0`;

function mapNote(row) {
  if (!row) return null;
  const parentId = Number(row.ParentId || 0);
  const categoryId = Number(row.note_category_Id || 0);
  let categoryPath = '未分类';
  if (parentId > 0) {
    categoryPath = row.KnowledgeBaseTitle
      ? `${row.KnowledgeBaseTitle}/${categoryId > 0 && row.CategoryName ? row.CategoryName : '未分类'}`
      : '未分类';
  } else if (categoryId > 0 && row.CategoryName) {
    categoryPath = row.CategoryName;
  }

  return {
    id: Number(row.Id),
    parentId,
    type: Number(row.SType || 0),
    title: row.Title ?? '',
    legacyCategory: row.Category ?? '',
    categoryId,
    categoryPath,
    knowledgeBaseTitle: row.KnowledgeBaseTitle ?? null,
    content: row.Content,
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
  };
}

function mapSummary(row) {
  const note = mapNote(row);
  if (!note) return null;
  delete note.content;
  return note;
}

export class NoteRepository {
  constructor(db) {
    this.db = db;
  }

  async list({
    status = 'active',
    knowledgeBaseId = null,
    categoryId = null,
    date = null,
    keyword = '',
    sort = 'default',
    page = 1,
    pageSize = 20,
    all = false,
  } = {}) {
    const where = ['n."SType" = 0', 'n."DeletedAt" = 0'];
    const params = [];

    if (status === 'active') {
      where.push('n."State" = 1');
    } else if (status === 'completed') {
      where.push('n."State" = 0');
    } else if (status !== 'all') {
      throw new Error(`Invalid note status: ${status}`);
    }

    if (knowledgeBaseId != null) {
      where.push('n."ParentId" = ?');
      params.push(Number(knowledgeBaseId));
    }
    if (categoryId != null) {
      where.push('n."note_category_Id" = ?');
      params.push(Number(categoryId));
    }
    if (date) {
      if (Number(date.year) > 0) {
        where.push('n."Year" = ?');
        params.push(Number(date.year));
      }
      if (Number(date.month) > 0) {
        where.push('n."Month" = ?');
        params.push(Number(date.month));
      }
      if (Number(date.day) > 0) {
        where.push('n."Day" = ?');
        params.push(Number(date.day));
      }
    }
    if (keyword != null && String(keyword).trim().length > 0) {
      where.push(`(n."Title" LIKE ? ESCAPE '\\' OR COALESCE(NULLIF(n."PlainText", ''), n."Content") LIKE ? ESCAPE '\\')`);
      const pattern = `%${escapeLike(String(keyword).trim())}%`;
      params.push(pattern, pattern);
    }

    let orderBy = 'n."Sort" DESC, n."Timestamp" DESC, n."Id" DESC';
    if (sort === 'recent') {
      orderBy = 'n."Timestamp" DESC, n."Id" DESC';
    } else if (sort === 'manual') {
      orderBy = 'n."Timestamp" ASC, n."Id" ASC';
    } else if (sort === 'category') {
      orderBy = 'n."note_category_Id" ASC, n."Timestamp" ASC, n."Id" ASC';
    }

    const paging = normalizePaging({ page, pageSize });
    const offset = (paging.page - 1) * paging.pageSize;
    const sql = `
      SELECT ${NOTE_COLUMNS}
      ${NOTE_JOINS}
      WHERE ${where.join(' AND ')}
      ORDER BY ${orderBy}
      ${all ? '' : 'LIMIT ? OFFSET ?'}`;

    const rows = await this.db.query(
      sql,
      all ? params : [...params, paging.pageSize, offset],
    );
    return rows.map(mapSummary);
  }

  async listNearMonths(months) {
    if (!Array.isArray(months) || months.length === 0) return [];
    const clauses = months
      .map(() => '((n."Year" = ? AND n."Month" = ?))')
      .join(' OR ');
    const params = months.flatMap(({ year, month }) => [Number(year), Number(month)]);
    const rows = await this.db.query(
      `SELECT ${NOTE_COLUMNS}
       ${NOTE_JOINS}
       WHERE n."SType" = 0 AND n."DeletedAt" = 0 AND (${clauses})
       ORDER BY n."Year" DESC, n."Month" DESC, n."Timestamp" DESC, n."Id" DESC`,
      params,
    );
    return rows.map(mapSummary);
  }

  async listDeleted({ limit = 500 } = {}) {
    const safeLimit = Math.max(1, Math.min(2000, Number(limit) || 500));
    return this.db.query(
      `SELECT "Id", "Title", "CreateTime", "DeletedAt", "State"
       FROM "note"
       WHERE "SType" = 0 AND "DeletedAt" > 0
       ORDER BY "DeletedAt" DESC, "Id" DESC
       LIMIT ?`,
      [safeLimit],
    );
  }

  async listPendingContentMigration({ limit = 20, afterId = 0 } = {}) {
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
    const rows = await this.db.query(
      `SELECT "Id", "Title", "Content"
       FROM "note"
       WHERE "SType" = 0
         AND "DeletedAt" = 0
         AND "ContentVersion" = 0
         AND "Id" > ?
       ORDER BY "Id" ASC
       LIMIT ?`,
      [Number(afterId) || 0, safeLimit],
    );
    return rows.map((row) => ({
      id: Number(row.Id),
      title: row.Title ?? '',
      content: row.Content ?? '',
    }));
  }

  async countPendingContentMigration() {
    const row = await this.db.get(
      `SELECT COUNT(*) AS "count"
       FROM "note"
       WHERE "SType" = 0 AND "DeletedAt" = 0 AND "ContentVersion" = 0`,
    );
    return Number(row?.count || 0);
  }

  async listNotesWithLocalLegacySourceUrls({ limit = 50, afterId = 0 } = {}) {
    const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));
    const rows = await this.db.query(
      `SELECT "Id", "Content"
       FROM "note"
       WHERE "SType" = 0
         AND "DeletedAt" = 0
         AND "ContentVersion" > 0
         AND "Id" > ?
         AND (
           "Content" LIKE '%data-source-url="file://%'
           OR "Content" LIKE '%data-source-url="content://%'
           OR "Content" LIKE '%data-source-url="/%'
         )
       ORDER BY "Id" ASC
       LIMIT ?`,
      [Number(afterId) || 0, safeLimit],
    );
    return rows.map((row) => ({
      id: Number(row.Id),
      content: row.Content ?? '',
    }));
  }

  async countNotesWithLocalLegacySourceUrls() {
    const row = await this.db.get(
      `SELECT COUNT(*) AS "count"
       FROM "note"
       WHERE "SType" = 0
         AND "DeletedAt" = 0
         AND "ContentVersion" > 0
         AND (
           "Content" LIKE '%data-source-url="file://%'
           OR "Content" LIKE '%data-source-url="content://%'
           OR "Content" LIKE '%data-source-url="/%'
         )`,
    );
    return Number(row?.count || 0);
  }

  async listNotesWithRemoteLegacySourceUrls({ limit = 50, afterId = 0 } = {}) {
    const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));
    const rows = await this.db.query(
      `SELECT "Id", "Content"
       FROM "note"
       WHERE "SType" = 0
         AND "DeletedAt" = 0
         AND "ContentVersion" > 0
         AND "Id" > ?
         AND (
           "Content" LIKE '%data-source-url="http://%'
           OR "Content" LIKE '%data-source-url="https://%'
         )
       ORDER BY "Id" ASC
       LIMIT ?`,
      [Number(afterId) || 0, safeLimit],
    );
    return rows.map((row) => ({
      id: Number(row.Id),
      content: row.Content ?? '',
    }));
  }

  async getById(id, { withContent = true } = {}) {
    const contentColumn = withContent ? ', n."Content", n."PlainText"' : '';
    const row = await this.db.get(
      `SELECT ${NOTE_COLUMNS}${contentColumn}
       ${NOTE_JOINS}
       WHERE n."Id" = ? AND n."SType" = 0 AND n."DeletedAt" = 0`,
      [Number(id)],
    );
    return row ? mapNote(row) : null;
  }

  async getRaw(id) {
    return this.db.get(
      `SELECT "Id", "ParentId", "SType", "Title", "note_category_Id", "Content",
              "CreateTime", "State", "Year", "Month", "Day", "Sort", "Timestamp",
              "DeletedAt", "PlainText", "ContentVersion"
       FROM "note"
       WHERE "Id" = ? AND "SType" = 0`,
      [Number(id)],
    );
  }

  async create(note) {
    const result = await this.db.execute(
      `INSERT INTO "note" (
        "ParentId", "SType", "Title", "Category", "note_category_Id", "Content",
        "CreateTime", "State", "Year", "Month", "Day", "Sort", "Timestamp",
        "DeletedAt", "PlainText", "ContentVersion"
      ) VALUES (?, 0, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        note.parentId,
        note.title,
        note.categoryId,
        note.content,
        note.createTime,
        note.state,
        note.year,
        note.month,
        note.day,
        note.sort,
        note.timestamp,
        note.plainText,
        note.contentVersion,
      ],
    );
    return result.insertId;
  }

  async updateFields(id, fields) {
    const columns = {
      title: 'Title',
      content: 'Content',
      plainText: 'PlainText',
      contentVersion: 'ContentVersion',
      parentId: 'ParentId',
      categoryId: 'note_category_Id',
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
       WHERE "Id" = ? AND "SType" = 0 AND "DeletedAt" = 0`,
      params,
    );
  }

  async setState(id, state) {
    return this.db.execute(
      `UPDATE "note" SET "State" = ?
       WHERE "Id" = ? AND "SType" = 0 AND "DeletedAt" = 0`,
      [state ? 1 : 0, Number(id)],
    );
  }

  async setSort(id, sort) {
    return this.db.execute(
      `UPDATE "note" SET "Sort" = ?
       WHERE "Id" = ? AND "SType" = 0 AND "DeletedAt" = 0`,
      [sort, Number(id)],
    );
  }

  async move(id, parentId, categoryId) {
    return this.db.execute(
      `UPDATE "note" SET "ParentId" = ?, "note_category_Id" = ?
       WHERE "Id" = ? AND "SType" = 0 AND "DeletedAt" = 0`,
      [parentId, categoryId, Number(id)],
    );
  }

  async softDelete(id, timestamp = Date.now()) {
    return this.db.execute(
      `UPDATE "note" SET "DeletedAt" = ?
       WHERE "Id" = ? AND "SType" = 0 AND "DeletedAt" = 0`,
      [Number(timestamp), Number(id)],
    );
  }

  async restore(id, parentId = 0, categoryId = 0) {
    return this.db.execute(
      `UPDATE "note" SET "DeletedAt" = 0, "ParentId" = ?, "note_category_Id" = ?
       WHERE "Id" = ? AND "SType" = 0 AND "DeletedAt" > 0`,
      [Number(parentId), Number(categoryId), Number(id)],
    );
  }

  async permanentlyDelete(id) {
    return this.db.execute(
      'DELETE FROM "note" WHERE "Id" = ? AND "SType" = 0 AND "DeletedAt" > 0',
      [Number(id)],
    );
  }

  async countByParent(parentId) {
    const row = await this.db.get(
      `SELECT COUNT(*) AS "count" FROM "note"
       WHERE "SType" = 0 AND "ParentId" = ? AND "DeletedAt" = 0`,
      [Number(parentId)],
    );
    return Number(row.count);
  }
}
