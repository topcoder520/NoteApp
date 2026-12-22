import { createRequire } from 'node:module';
import path from 'node:path';
import initSqlJs from 'sql.js';
import { SqlJsDatabase } from '../../src/platform/web/sqlJsDatabase.js';

let sqlJsPromise;

function loadSqlJs() {
  if (!sqlJsPromise) {
    const require = createRequire(import.meta.url);
    const wasmPath = path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm');
    sqlJsPromise = initSqlJs({ locateFile: () => wasmPath });
  }
  return sqlJsPromise;
}

export async function createSqlJsTestDb() {
  const SQL = await loadSqlJs();
  const raw = new SQL.Database();
  return new SqlJsDatabase(raw);
}
