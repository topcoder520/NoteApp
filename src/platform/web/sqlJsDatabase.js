/**
 * SqlDatabase adapter for sql.js (browser development and automated tests).
 * The sql.js Database instance is provided by the caller so this module can
 * also be loaded in Node tests without Vite-specific wasm handling.
 */
export class SqlJsDatabase {
  constructor(database) {
    this.database = database;
    this.database.run('PRAGMA foreign_keys = ON');
  }

  async query(sql, params = []) {
    const statement = this.database.prepare(sql);
    try {
      statement.bind(params);
      const rows = [];
      while (statement.step()) {
        rows.push(statement.getAsObject());
      }
      return rows;
    } finally {
      statement.free();
    }
  }

  async get(sql, params = []) {
    const rows = await this.query(sql, params);
    return rows[0] ?? null;
  }

  async execute(sql, params = []) {
    this.database.run(sql, params);
    const rowsAffected = this.database.getRowsModified();
    const row = await this.get('SELECT last_insert_rowid() AS "id"');
    return { rowsAffected, insertId: row ? Number(row.id) : undefined };
  }

  async batch(statements) {
    this.database.run('BEGIN');
    try {
      for (const statement of statements) {
        const { sql, params = [] } = statement;
        this.database.run(sql, params);
      }
      this.database.run('COMMIT');
    } catch (error) {
      try {
        this.database.run('ROLLBACK');
      } catch {
        // Preserve the original failure.
      }
      throw error;
    }
  }

  async getSchemaVersion() {
    const row = await this.get('PRAGMA user_version');
    return Number(row?.user_version ?? 0);
  }

  async close() {
    this.database.close();
  }
}
