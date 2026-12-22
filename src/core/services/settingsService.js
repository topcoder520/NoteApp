export class SettingsService {
  constructor({ settings, lock }) {
    this.settings = settings;
    this.lock = lock;
  }

  async get(key, fallback = null) {
    return this.settings.get(key, fallback);
  }

  async set(key, value, timestamp = Date.now()) {
    if (!key) throw new Error('Setting key is required');
    return this.lock.run(() => this.settings.set(key, value, timestamp));
  }

  async remove(key) {
    return this.lock.run(() => this.settings.remove(key));
  }

  async getBoolean(key, fallback = false) {
    const value = await this.settings.get(key, null);
    if (value == null) return fallback;
    return value === true || value === 'true' || value === '1';
  }

  async setBoolean(key, value, timestamp = Date.now()) {
    return this.set(key, value ? 'true' : 'false', timestamp);
  }
}
