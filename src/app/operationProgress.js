/**
 * Reads the current long-running native operation (ZIP build/extract, backup
 * file copy) for the progress overlay. The native bridge exposes progress as a
 * polled snapshot so it does not change the one-result Cordova callbacks used
 * by the backup and legacy-import flows.
 */
export function getNativeOperationProgress() {
  const native = window.NoteNative;
  if (!native?.getOperationProgress) {
    return Promise.resolve({ active: false });
  }
  return new Promise((resolve) => {
    native.getOperationProgress(
      (result) => resolve(result || { active: false }),
      () => resolve({ active: false }),
    );
  });
}

export function cancelNativeOperation() {
  const native = window.NoteNative;
  if (!native?.cancelOperation) {
    return Promise.resolve({ cancelled: false });
  }
  return new Promise((resolve) => {
    native.cancelOperation(
      (result) => resolve(result || { cancelled: false }),
      () => resolve({ cancelled: false }),
    );
  });
}
