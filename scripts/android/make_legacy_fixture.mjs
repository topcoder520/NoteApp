/**
 * Builds a v1-shaped NoteDatabase.db plus sample local files for device
 * upgrade tests. It intentionally has no PRAGMA user_version, matching the
 * database written by the 1.x app.
 *
 * Usage: node scripts/android/make_legacy_fixture.mjs [outputDir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import initSqlJs from 'sql.js';

const outputDir = path.resolve(process.argv[2] || 'platforms/android/legacy-fixture');
const require = createRequire(import.meta.url);
const wasmPath = path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm');
const SQL = await initSqlJs({ locateFile: () => wasmPath });
const db = new SQL.Database();

db.run(`
  CREATE TABLE "note" (
    "Id" integer NOT NULL PRIMARY KEY AUTOINCREMENT,
    "ParentId" integer,
    "SType" integer,
    "Title" text,
    "Category" text,
    "note_category_Id" integer,
    "Content" text,
    "CreateTime" text,
    "State" integer,
    "Year" integer,
    "Month" integer,
    "Day" integer,
    "Sort" integer,
    "Timestamp" integer
  );
  CREATE TABLE "note_category" (
    "Id" integer NOT NULL PRIMARY KEY AUTOINCREMENT,
    "CName" text,
    "Timestamp" integer,
    "note_Id" integer,
    "Des" text,
    "CreateTime" text,
    "State" integer
  );
  CREATE TABLE "note_version" (
    "Id" integer NOT NULL PRIMARY KEY AUTOINCREMENT,
    "Version" text,
    "Timestamp" integer,
    "Des" text,
    "CreateTime" text,
    "Info1" text,
    "Info2" text,
    "Info3" text,
    "State" integer,
    "Sort" integer
  );
`);

const basePath = '/storage/emulated/0/Android/data/com.github.topcoder520/files';
const imagePath = `${basePath}/local/legacy.png`;
const attachmentPath = `${basePath}/document.pdf/upload_file_legacy.pdf`;
const legacyContent = [
  '<p>旧版正文 <font color="#C4927A">颜色</font></p>',
  '<div class="checkdiv checkdivChecked"><input type="checkbox" class="checkbox" checked><span>旧版待办</span></div>',
  '<div class="appUrl" data-Id="2">旧版站内引用</div>',
  `<div class="uploadfile" data-path="${attachmentPath}">legacy.pdf</div>`,
  `<div class="photobox"><img src="file://${imagePath}" alt="旧版图片"></div>`,
].join('');

db.run(
  `INSERT INTO "note" ("Id", "ParentId", "SType", "Title", "Category", "note_category_Id",
    "Content", "CreateTime", "State", "Year", "Month", "Day", "Sort", "Timestamp")
   VALUES (1, 0, 0, '旧版迁移笔记', '未分类', 0, ?, '2025年1月2日 03:04', 1, 2025, 1, 2, 1, 1735767840000)`,
  [legacyContent],
);
db.run(
  `INSERT INTO "note" ("Id", "ParentId", "SType", "Title", "Category", "note_category_Id",
    "Content", "CreateTime", "State", "Year", "Month", "Day", "Sort", "Timestamp")
   VALUES (2, 0, 0, '旧版引用目标', '未分类', 0, '<p>目标正文</p>', '2025年1月2日 03:05', 1, 2025, 1, 2, 1, 1735767900000)`,
);
db.run('PRAGMA user_version = 0');

fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(path.join(outputDir, 'NoteDatabase.db'), Buffer.from(db.export()));

const imageBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n0sAAAAASUVORK5CYII=',
  'base64',
);
fs.mkdirSync(path.join(outputDir, 'files', 'local'), { recursive: true });
fs.writeFileSync(path.join(outputDir, 'files', 'local', 'legacy.png'), imageBytes);
fs.mkdirSync(path.join(outputDir, 'files', 'document.pdf'), { recursive: true });
fs.writeFileSync(
  path.join(outputDir, 'files', 'document.pdf', 'upload_file_legacy.pdf'),
  '%PDF-1.4\n% legacy fixture attachment\n',
);

db.close();
console.log(`Legacy fixture written to ${outputDir}`);
