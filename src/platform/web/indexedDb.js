const DB_NAME = 'noteapp-web';
const DATABASE_STORE = 'databases';
const RESOURCE_STORE = 'resources';
const BACKUP_STORE = 'backups';
const DB_VERSION = 3;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(DATABASE_STORE)) {
        database.createObjectStore(DATABASE_STORE);
      }
      if (!database.objectStoreNames.contains(RESOURCE_STORE)) {
        database.createObjectStore(RESOURCE_STORE);
      }
      if (!database.objectStoreNames.contains(BACKUP_STORE)) {
        database.createObjectStore(BACKUP_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('打开浏览器数据库失败'));
  });
}

export async function loadBlob(key) {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(DATABASE_STORE, 'readonly');
      const request = transaction.objectStore(DATABASE_STORE).get(key);
      request.onsuccess = () => {
        const value = request.result;
        resolve(value ? new Uint8Array(value) : null);
      };
      request.onerror = () => reject(request.error || new Error('读取浏览器备份失败'));
    });
  } finally {
    database.close();
  }
}

export async function saveBlob(key, value) {
  const database = await openDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(DATABASE_STORE, 'readwrite');
      transaction.objectStore(DATABASE_STORE).put(value, key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('保存浏览器数据失败'));
      transaction.onabort = () => reject(transaction.error || new Error('保存浏览器数据被中断'));
    });
  } finally {
    database.close();
  }
}

export async function loadResourceBytes(key) {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(RESOURCE_STORE, 'readonly');
      const request = transaction.objectStore(RESOURCE_STORE).get(key);
      request.onsuccess = () => {
        const value = request.result;
        resolve(value ? new Uint8Array(value) : null);
      };
      request.onerror = () => reject(request.error || new Error('读取浏览器资源失败'));
    });
  } finally {
    database.close();
  }
}

export async function saveResourceBytes(key, bytes) {
  const database = await openDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(RESOURCE_STORE, 'readwrite');
      transaction.objectStore(RESOURCE_STORE).put(bytes, key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('保存浏览器资源失败'));
      transaction.onabort = () => reject(transaction.error || new Error('保存浏览器资源被中断'));
    });
  } finally {
    database.close();
  }
}

export async function deleteResourceBytes(key) {
  const database = await openDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(RESOURCE_STORE, 'readwrite');
      transaction.objectStore(RESOURCE_STORE).delete(key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('删除浏览器资源失败'));
      transaction.onabort = () => reject(transaction.error || new Error('删除浏览器资源被中断'));
    });
  } finally {
    database.close();
  }
}

export async function listResourceKeys() {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(RESOURCE_STORE, 'readonly');
      const request = transaction.objectStore(RESOURCE_STORE).getAllKeys();
      request.onsuccess = () => {
        resolve((request.result || []).map((key) => String(key)));
      };
      request.onerror = () => reject(request.error || new Error('读取浏览器资源列表失败'));
    });
  } finally {
    database.close();
  }
}

export async function loadBackupBytes(key) {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(BACKUP_STORE, 'readonly');
      const request = transaction.objectStore(BACKUP_STORE).get(key);
      request.onsuccess = () => {
        const value = request.result;
        resolve(value ? new Uint8Array(value) : null);
      };
      request.onerror = () => reject(request.error || new Error('读取备份失败'));
    });
  } finally {
    database.close();
  }
}

export async function saveBackupBytes(key, bytes) {
  const database = await openDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(BACKUP_STORE, 'readwrite');
      transaction.objectStore(BACKUP_STORE).put(bytes, key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('保存备份失败'));
      transaction.onabort = () => reject(transaction.error || new Error('保存备份被中断'));
    });
  } finally {
    database.close();
  }
}

export async function deleteBackupBytes(key) {
  const database = await openDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(BACKUP_STORE, 'readwrite');
      transaction.objectStore(BACKUP_STORE).delete(key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('删除备份失败'));
      transaction.onabort = () => reject(transaction.error || new Error('删除备份被中断'));
    });
  } finally {
    database.close();
  }
}

export async function listBackupKeys() {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(BACKUP_STORE, 'readonly');
      const request = transaction.objectStore(BACKUP_STORE).getAllKeys();
      request.onsuccess = () => resolve((request.result || []).map(String));
      request.onerror = () => reject(request.error || new Error('读取备份列表失败'));
    });
  } finally {
    database.close();
  }
}
