/**
 * Serializes read-modify-write operations for the single-writer local app.
 * SQLite itself still provides statement atomicity; this queue makes
 * "inspect then batch-write" sequences race-free inside the WebView.
 */
export class WriteQueue {
  constructor() {
    this.tail = Promise.resolve();
  }

  run(task) {
    const result = this.tail.then(task, task);
    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}
