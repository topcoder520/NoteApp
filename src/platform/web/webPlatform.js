import { openWebDatabase } from './webDatabase.js';
import { WebResourceStore } from './webResourceStore.js';
import { WebBackupFiles } from './webBackupFiles.js';
import { downloadWebImage, pickWebFile, pickWebImage, readWebFileUri } from './webMedia.js';

export class WebPlatform {
  kind = 'web';

  async initialize() {
    this.backupFiles = new WebBackupFiles();
  }

  async prepareLegacyData() {
    return { migrated: false, available: false };
  }

  async openDatabase() {
    return openWebDatabase();
  }

  async openResourceStore() {
    return new WebResourceStore();
  }

  async pickImage(options) {
    return pickWebImage(options);
  }

  async pickFile() {
    return pickWebFile();
  }

  async downloadImage(url) {
    return downloadWebImage(url);
  }

  async readFileUri(uri, options) {
    return readWebFileUri(uri, options);
  }
}
