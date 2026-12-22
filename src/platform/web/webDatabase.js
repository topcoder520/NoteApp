import initSqlJs from 'sql.js/dist/sql-wasm.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { SqlJsDatabase } from './sqlJsDatabase.js';
import { loadBlob, saveBlob } from './indexedDb.js';

const DATABASE_KEY = 'NoteDatabase.sqlite';

class PersistentSqlJsDatabase extends SqlJsDatabase {
  constructor(database) {
    super(database);
    this.persistChain = Promise.resolve();
  }

  persist() {
    const bytes = new Uint8Array(this.database.export());
    this.persistChain = this.persistChain.then(
      () => saveBlob(DATABASE_KEY, bytes),
      () => saveBlob(DATABASE_KEY, bytes),
    );
    return this.persistChain;
  }

  async execute(sql, params = []) {
    const result = await super.execute(sql, params);
    await this.persist();
    return result;
  }

  async batch(statements) {
    const result = await super.batch(statements);
    await this.persist();
    return result;
  }
}

export async function openWebDatabase() {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const bytes = await loadBlob(DATABASE_KEY);
  const raw = bytes ? new SQL.Database(bytes) : new SQL.Database();
  return new PersistentSqlJsDatabase(raw);
}
