import { waitForCordovaReady } from './cordovaReady.js';
import { CordovaSqliteDatabase } from './cordovaSqliteDatabase.js';
import { CordovaResourceStore } from './cordovaResourceStore.js';
import { CordovaBackupFiles } from './cordovaBackupFiles.js';
import {
  downloadCordovaImage,
  importNativeLegacyFile,
  pickCordovaFile,
  pickCordovaImage,
  readCordovaFileUri,
  readNativeFileUri,
} from './cordovaMedia.js';

export class CordovaPlatform {
  kind = 'cordova';

  async initialize() {
    await waitForCordovaReady();
    try {
      this.backupFiles = await CordovaBackupFiles.open();
    } catch (error) {
      console.warn('Backup directory is unavailable', error);
      this.backupFiles = null;
    }
  }

  async prepareLegacyData() {
    await waitForCordovaReady();
    const plugin = window.NoteNative;
    if (!plugin?.prepareLegacyDatabase) {
      console.warn('NoteNative plugin is unavailable; legacy database copy skipped');
      return { migrated: false, available: false };
    }
    return new Promise((resolve, reject) => {
      plugin.prepareLegacyDatabase(resolve, (error) => {
        reject(new Error(error?.message || error || '旧数据库准备失败'));
      });
    });
  }

  async openDatabase() {
    await waitForCordovaReady();
    return CordovaSqliteDatabase.open('NoteDatabase.db');
  }

  async openResourceStore() {
    await waitForCordovaReady();
    return CordovaResourceStore.open();
  }

  async pickImage(options) {
    await waitForCordovaReady();
    return pickCordovaImage(options);
  }

  async pickFile() {
    await waitForCordovaReady();
    return pickCordovaFile();
  }

  async downloadImage(url) {
    await waitForCordovaReady();
    return downloadCordovaImage(url);
  }

  async readFileUri(uri, options) {
    await waitForCordovaReady();
    if (window.NoteNative?.readFileBase64) {
      try {
        return await readNativeFileUri(uri, options);
      } catch (error) {
        if (/too large/i.test(String(error?.message || error))) {
          // Cordova's File API fallback also transfers the file through a
          // memory-heavy base64 bridge and can crash on large legacy files.
          throw error;
        }
        console.warn('Native file read failed, trying Cordova File API', uri, error);
      }
    }
    return readCordovaFileUri(uri, options);
  }

  async importLegacyFile(uri, options) {
    await waitForCordovaReady();
    return importNativeLegacyFile(uri, options);
  }
}
