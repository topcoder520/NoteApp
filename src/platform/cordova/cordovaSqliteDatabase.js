/**
 * SqlDatabase adapter for cordova-sqlite-storage.
 * Only this file is allowed to touch the global SQLitePlugin API.
 */
function normalizeError(error) {
  if (error instanceof Error) return error;
  const message = error?.message || error?.result?.message || String(error);
  return new Error(message);
}

function rowsToArray(rows) {
  const result = [];
  for (let index = 0; index < rows.length; index += 1) {
    result.push(rows.item(index));
  }
  return result;
}

export class CordovaSqliteDatabase {
  constructor(db) {
    this.db = db;
  }

  static open(name = 'NoteDatabase.db') {
    return new Promise((resolve, reject) => {
      try {
        const open = window.sqlitePlugin?.openDatabase?.bind(window.sqlitePlugin);
        if (!open) {
          reject(new Error('SQLitePlugin is not available in this platform'));
          return;
        }
        const db = open({ name, location: 'default' });
        const adapter = new CordovaSqliteDatabase(db);
        adapter
          .execute('PRAGMA foreign_keys = ON')
          .then(() => resolve(adapter))
          .catch(reject);
      } catch (error) {
        reject(normalizeError(error));
      }
    });
  }

  async query(sql, params = []) {
    return new Promise((resolve, reject) => {
      try {
        this.db.executeSql(
          sql,
          params,
          // Direct executeSql (unlike tx.executeSql inside a transaction)
          // invokes callbacks with a single result/error argument.
          (result) => resolve(rowsToArray(result.rows)),
          (error) => reject(normalizeError(error)),
        );
      } catch (error) {
        reject(normalizeError(error));
      }
    });
  }

  async get(sql, params = []) {
    const rows = await this.query(sql, params);
    return rows[0] ?? null;
  }

  async execute(sql, params = []) {
    return new Promise((resolve, reject) => {
      try {
        this.db.executeSql(
          sql,
          params,
          (result) => {
            resolve({
              rowsAffected: Number(result.rowsAffected || 0),
              insertId: result.insertId == null ? undefined : Number(result.insertId),
            });
          },
          (error) => reject(normalizeError(error)),
        );
      } catch (error) {
        reject(normalizeError(error));
      }
    });
  }

  async batch(statements) {
    return new Promise((resolve, reject) => {
      try {
        this.db.transaction(
          (tx) => {
            for (const statement of statements) {
              const { sql, params = [] } = statement;
              tx.executeSql(
                sql,
                params,
                () => {},
                (_tx, error) => {
                  // Returning anything other than false makes Cordova abort
                  // the surrounding transaction.
                  throw normalizeError(error);
                },
              );
            }
          },
          (error) => reject(normalizeError(error)),
          () => resolve(),
        );
      } catch (error) {
        reject(normalizeError(error));
      }
    });
  }

  async getSchemaVersion() {
    const row = await this.get('PRAGMA user_version');
    return Number(row?.user_version ?? 0);
  }

  async close() {
    await new Promise((resolve, reject) => {
      try {
        this.db.close(
          () => resolve(),
          (error) => reject(normalizeError(error)),
        );
      } catch (error) {
        reject(normalizeError(error));
      }
    });
  }
}
