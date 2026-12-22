/**
 * Applies or clears FLAG_SECURE on the main window. While app lock is enabled,
 * this blocks screenshots/screen recording and hides the app in the recent
 * tasks preview.
 */
export async function SetSecureDisplay(enabled) {
  if (!window.NoteNative?.setSecureDisplay) return false;
  return new Promise((resolve, reject) => {
    window.NoteNative.setSecureDisplay(
      { enabled: Boolean(enabled) },
      () => resolve(true),
      (error) => reject(error),
    );
  });
}
