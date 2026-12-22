export class SettingsRepository {
  constructor(db) {
    this.db = db;
  }

  async get(key, fallback = null) {
    const row = await this.db.get('SELECT "Value" FROM "app_setting" WHERE "Key" = ?', [key]);
    return row ? row.Value : fallback;
  }

  async set(key, value, timestamp = Date.now()) {
    await this.db.execute(
      `INSERT OR REPLACE INTO "app_setting" ("Key", "Value", "UpdatedAt")
       VALUES (?, ?, ?)`,
      [key, String(value), timestamp],
    );
  }

  async remove(key) {
    await this.db.execute('DELETE FROM "app_setting" WHERE "Key" = ?', [key]);
  }
}
