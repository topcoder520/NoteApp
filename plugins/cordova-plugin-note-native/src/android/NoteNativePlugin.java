package com.github.topcoder520.notenative;

import android.annotation.SuppressLint;
import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.pdf.PdfDocument;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.system.Os;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.MimeTypeMap;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.ViewParent;

import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.fragment.app.FragmentActivity;

import org.apache.cordova.CallbackContext;
import org.apache.cordova.CordovaPlugin;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.ByteArrayOutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Enumeration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/**
 * Project-owned Android bridge. Functions are added incrementally while the
 * legacy Cordova plugins are replaced.
 */
public class NoteNativePlugin extends CordovaPlugin {
    private static final int COPY_BUFFER_SIZE = 64 * 1024;
    // Base64 results cross the Cordova bridge and need several times the file
    // size in native/JS memory. A 64 MB attachment caused OutOfMemoryError on
    // a real device, so bridge reads and downloads are capped at 16 MB.
    private static final long MAX_READ_FILE_BYTES = 16L * 1024L * 1024L;
    private static final long MAX_DIRECT_IMPORT_BYTES = 1024L * 1024L * 1024L;
    private static final int REQUEST_PICK_FILES = 0x4E41;
    private static final int REQUEST_EXPORT_FILE = 0x4E42;
    private static final int REQUEST_PICK_LEGACY_FOLDER = 0x4E43;
    private static final int REQUEST_CALENDAR_REMINDER_PERMISSIONS = 0x4E44;
    private static final int MAX_LEGACY_FOLDER_FILES = 20000;
    private static final int MAX_LEGACY_FOLDER_DEPTH = 32;
    private static final long MAX_LEGACY_FOLDER_BYTES = 4L * 1024L * 1024L * 1024L;
    private static final long MAX_LEGACY_EXTRACT_BYTES = 4L * 1024L * 1024L * 1024L;
    private static final long MAX_BACKUP_METADATA_BYTES = 512L * 1024L * 1024L;
    private CallbackContext pickFilesCallback;
    private CallbackContext exportFileCallback;
    private CallbackContext pickLegacyFolderCallback;
    private CallbackContext calendarReminderCalendarsCallback;
    private File exportSourceFile;
    private volatile OperationState operationState;

    private static final class OperationState {
        final String label;
        final long total;
        final boolean cancelable;
        volatile long completed;
        volatile boolean cancelled;
        volatile boolean active = true;

        OperationState(String label, long total, boolean cancelable) {
            this.label = label;
            this.total = total;
            this.cancelable = cancelable;
        }
    }

    private OperationState beginOperation(String label, long total, boolean cancelable) {
        OperationState state = new OperationState(label, total, cancelable);
        operationState = state;
        return state;
    }

    private void endOperation(OperationState state) {
        if (state != null) state.active = false;
        if (operationState == state) operationState = null;
    }

    private void markOperation(OperationState state, long completed) {
        if (state != null) state.completed = completed;
    }

    private static void checkOperationCancelled(OperationState state) throws IOException {
        if (state != null && state.cancelled) throw new IOException("操作已取消");
    }

    private void getOperationProgress(CallbackContext callbackContext) {
        try {
            OperationState state = operationState;
            JSONObject result = new JSONObject();
            if (state != null && state.active) {
                result.put("active", true);
                result.put("label", state.label);
                result.put("completed", state.completed);
                result.put("total", state.total);
                result.put("cancelable", state.cancelable);
                result.put("cancelled", state.cancelled);
            } else {
                result.put("active", false);
            }
            callbackContext.success(result);
        } catch (JSONException error) {
            callbackContext.error("getOperationProgress failed: " + error.getMessage());
        }
    }

    private void cancelOperation(CallbackContext callbackContext) {
        try {
            OperationState state = operationState;
            boolean cancelled = state != null && state.active && state.cancelable;
            if (cancelled) state.cancelled = true;
            JSONObject result = new JSONObject();
            result.put("cancelled", cancelled);
            callbackContext.success(result);
        } catch (JSONException error) {
            callbackContext.error("cancelOperation failed: " + error.getMessage());
        }
    }

    @Override
    public boolean execute(String action, JSONArray args, CallbackContext callbackContext)
            throws JSONException {
        if ("prepareLegacyDatabase".equals(action)) {
            prepareLegacyDatabase(callbackContext);
            return true;
        }
        if ("readFileBase64".equals(action)) {
            readFileBase64(args.getString(0), callbackContext);
            return true;
        }
        if ("importLegacyFile".equals(action)) {
            importLegacyFile(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("isBiometricAvailable".equals(action)) {
            isBiometricAvailable(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("biometricAuthenticate".equals(action)) {
            authenticateWithBiometric(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("setSecureDisplay".equals(action)) {
            setSecureDisplay(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("copyText".equals(action)) {
            copyText(args.getString(0), callbackContext);
            return true;
        }
        if ("pasteText".equals(action)) {
            pasteText(callbackContext);
            return true;
        }
        if ("clearClipboard".equals(action)) {
            clearClipboard(callbackContext);
            return true;
        }
        if ("readLegacyOriginStorage".equals(action)) {
            readLegacyOriginStorage(callbackContext);
            return true;
        }
        if ("pickFiles".equals(action)) {
            pickFiles(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("pickLegacyFolderZip".equals(action)) {
            pickLegacyFolderZip(callbackContext);
            return true;
        }
        if ("copyContentUriToCache".equals(action)) {
            copyContentUriToCache(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("copyInternalBackupToCache".equals(action)) {
            copyInternalBackupToCache(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("copyFileToDatabase".equals(action)) {
            copyFileToDatabase(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("exportFile".equals(action)) {
            exportFile(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("buildBackupArchive".equals(action)) {
            buildBackupArchive(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("extractBackupMetadata".equals(action)) {
            extractBackupMetadata(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("extractBackupResources".equals(action)) {
            extractBackupResources(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("extractLegacyDatabase".equals(action)) {
            extractLegacyDatabase(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("extractLegacyFiles".equals(action)) {
            extractLegacyFiles(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("getOperationProgress".equals(action)) {
            getOperationProgress(callbackContext);
            return true;
        }
        if ("cancelOperation".equals(action)) {
            cancelOperation(callbackContext);
            return true;
        }
        if ("composeLongImage".equals(action)) {
            composeLongImage(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("createPdfFromImages".equals(action)) {
            createPdfFromImages(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("saveFileToMediaStore".equals(action)) {
            saveFileToMediaStore(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("downloadFile".equals(action)) {
            downloadFile(args.getString(0), callbackContext);
            return true;
        }
        if ("openFile".equals(action)) {
            openOrShareFile(args.optJSONObject(0), false, callbackContext);
            return true;
        }
        if ("shareFile".equals(action)) {
            openOrShareFile(args.optJSONObject(0), true, callbackContext);
            return true;
        }
        if ("setCalendarAlarm".equals(action)) {
            setCalendarAlarm(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("listCalendarAlarms".equals(action)) {
            listCalendarAlarms(callbackContext);
            return true;
        }
        if ("cancelCalendarAlarm".equals(action)) {
            cancelCalendarAlarm(args.optJSONObject(0), callbackContext);
            return true;
        }
        if ("getCalendarAlarmStatus".equals(action)) {
            getCalendarAlarmStatus(callbackContext);
            return true;
        }
        if ("restoreCalendarAlarms".equals(action)) {
            restoreCalendarAlarms(callbackContext);
            return true;
        }
        if ("getCalendarReminderCalendars".equals(action)) {
            getCalendarReminderCalendars(callbackContext);
            return true;
        }
        if ("openCalendarNotificationSettings".equals(action)) {
            openCalendarNotificationSettings(callbackContext);
            return true;
        }
        return false;
    }

    private void setCalendarAlarm(JSONObject options, CallbackContext callbackContext) {
        try {
            Context context = cordova.getActivity().getApplicationContext();
            callbackContext.success(NoteNativeCalendarAlarms.setAlarm(context, options));
        } catch (Exception error) {
            callbackContext.error("setCalendarAlarm failed: " + error.getMessage());
        }
    }

    private void listCalendarAlarms(CallbackContext callbackContext) {
        try {
            Context context = cordova.getActivity().getApplicationContext();
            callbackContext.success(NoteNativeCalendarAlarms.listAlarms(context));
        } catch (Exception error) {
            callbackContext.error("listCalendarAlarms failed: " + error.getMessage());
        }
    }

    private void cancelCalendarAlarm(JSONObject options, CallbackContext callbackContext) {
        try {
            String id = options == null ? "" : options.optString("id", "");
            if (id.trim().isEmpty()) throw new IllegalArgumentException("缺少闹钟 ID");
            Context context = cordova.getActivity().getApplicationContext();
            callbackContext.success(
                    NoteNativeCalendarAlarms.cancelAlarm(context, id));
        } catch (Exception error) {
            callbackContext.error("cancelCalendarAlarm failed: " + error.getMessage());
        }
    }

    private void getCalendarAlarmStatus(CallbackContext callbackContext) {
        try {
            Context context = cordova.getActivity().getApplicationContext();
            callbackContext.success(NoteNativeCalendarAlarms.getStatus(context));
        } catch (Exception error) {
            callbackContext.error("getCalendarAlarmStatus failed: " + error.getMessage());
        }
    }

    private void restoreCalendarAlarms(CallbackContext callbackContext) {
        try {
            Context context = cordova.getActivity().getApplicationContext();
            NoteNativeCalendarAlarms.restoreAll(context);
            JSONObject result = new JSONObject();
            result.put("restored", NoteNativeCalendarAlarms.countUpcoming(context));
            callbackContext.success(result);
        } catch (Exception error) {
            callbackContext.error("restoreCalendarAlarms failed: " + error.getMessage());
        }
    }

    private boolean hasCalendarReminderPermissions() {
        return cordova.hasPermission(Manifest.permission.READ_CALENDAR)
                && cordova.hasPermission(Manifest.permission.WRITE_CALENDAR);
    }

    private void sendCalendarReminderCalendars(CallbackContext callbackContext) {
        try {
            Context context = cordova.getActivity().getApplicationContext();
            callbackContext.success(
                    NoteNativeSystemCalendar.listWritableCalendars(context));
        } catch (Exception error) {
            callbackContext.error(
                    "getCalendarReminderCalendars failed: " + error.getMessage());
        }
    }

    private void getCalendarReminderCalendars(CallbackContext callbackContext) {
        if (hasCalendarReminderPermissions()) {
            sendCalendarReminderCalendars(callbackContext);
            return;
        }
        if (calendarReminderCalendarsCallback != null) {
            callbackContext.error("CALENDAR_PERMISSION_REQUEST_IN_PROGRESS");
            return;
        }
        calendarReminderCalendarsCallback = callbackContext;
        cordova.requestPermissions(
                this,
                REQUEST_CALENDAR_REMINDER_PERMISSIONS,
                new String[] {
                        Manifest.permission.READ_CALENDAR,
                        Manifest.permission.WRITE_CALENDAR,
                });
    }

    @Override
    public void onRequestPermissionsResult(
            int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode != REQUEST_CALENDAR_REMINDER_PERMISSIONS) return;
        CallbackContext callbackContext = calendarReminderCalendarsCallback;
        calendarReminderCalendarsCallback = null;
        if (callbackContext == null) return;
        if (hasCalendarReminderPermissions()) {
            sendCalendarReminderCalendars(callbackContext);
        } else {
            callbackContext.error("CALENDAR_PERMISSION_DENIED");
        }
    }

    private int allowedAuthenticators(boolean allowDeviceCredential) {
        int authenticators = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? BiometricManager.Authenticators.BIOMETRIC_STRONG
                : BiometricManager.Authenticators.BIOMETRIC_WEAK;
        if (allowDeviceCredential && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            authenticators |= BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        }
        return authenticators;
    }

    private void isBiometricAvailable(JSONObject options, CallbackContext callbackContext) {
        try {
            boolean allowDeviceCredential =
                    options == null || options.optBoolean("allowDeviceCredential", true);
            int authenticators = allowedAuthenticators(allowDeviceCredential);
            int result = BiometricManager.from(cordova.getActivity())
                    .canAuthenticate(authenticators);
            JSONObject payload = new JSONObject();
            payload.put("available", result == BiometricManager.BIOMETRIC_SUCCESS);
            payload.put("status", result);
            payload.put("authenticators", authenticators);
            callbackContext.success(payload);
        } catch (Exception error) {
            callbackContext.error("isBiometricAvailable failed: " + error.getMessage());
        }
    }

    private JSONObject biometricError(int systemCode, CharSequence message) {
        JSONObject payload = new JSONObject();
        int code;
        if (systemCode == 5 || systemCode == 7 || systemCode == 9
                || systemCode == 10 || systemCode == 13) {
            // Cancel, lockout, or negative button: the app lock must not be
            // silently bypassed, so the JS adapter treats this like a failed
            // authentication.
            code = 3;
        } else if (systemCode == 1 || systemCode == 11 || systemCode == 12
                || systemCode == 14 || systemCode == 15) {
            code = 2;
        } else {
            code = 1;
        }
        try {
            payload.put("code", code);
            payload.put("message", message == null ? "生物识别失败" : message.toString());
            payload.put("systemCode", systemCode);
        } catch (Exception ignored) {
            // JSONObject.put only throws for non-finite numbers; values here are safe.
        }
        return payload;
    }

    private void authenticateWithBiometric(JSONObject options, CallbackContext callbackContext) {
        try {
            FragmentActivity activity = (FragmentActivity) cordova.getActivity();
            boolean allowDeviceCredential =
                    options == null || options.optBoolean("allowDeviceCredential", true);
            int authenticators = allowedAuthenticators(allowDeviceCredential);
            int availability = BiometricManager.from(activity)
                    .canAuthenticate(authenticators);
            if (availability != BiometricManager.BIOMETRIC_SUCCESS) {
                callbackContext.error(biometricError(
                        availability == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED ? 11 : 12,
                        "当前设备没有可用的生物识别"));
                return;
            }

            String title = options == null ? "指纹验证" : options.optString("title", "指纹验证");
            String subtitle = options == null ? "" : options.optString("subtitle", "");
            final boolean useDeviceCredential =
                    (authenticators & BiometricManager.Authenticators.DEVICE_CREDENTIAL) != 0;
            activity.runOnUiThread(() -> {
                try {
                    BiometricPrompt prompt = new BiometricPrompt(
                            activity,
                            ContextCompat.getMainExecutor(activity),
                            new BiometricPrompt.AuthenticationCallback() {
                                @Override
                                public void onAuthenticationError(int errorCode, CharSequence errString) {
                                    callbackContext.error(biometricError(errorCode, errString));
                                }

                                @Override
                                public void onAuthenticationSucceeded(
                                        BiometricPrompt.AuthenticationResult result) {
                                    JSONObject payload = new JSONObject();
                                    try {
                                        payload.put("authenticated", true);
                                    } catch (Exception ignored) {
                                        // The success flag is always a boolean.
                                    }
                                    callbackContext.success(payload);
                                }

                                @Override
                                public void onAuthenticationFailed() {
                                    // The system prompt remains visible and lets the user retry.
                                }
                            });
                    BiometricPrompt.PromptInfo.Builder builder =
                            new BiometricPrompt.PromptInfo.Builder()
                                    .setTitle(title)
                                    .setSubtitle(subtitle)
                                    .setAllowedAuthenticators(authenticators);
                    if (!useDeviceCredential) {
                        builder.setNegativeButtonText("取消");
                    }
                    prompt.authenticate(builder.build());
                } catch (Exception error) {
                    callbackContext.error("biometricAuthenticate failed: " + error.getMessage());
                }
            });
        } catch (Exception error) {
            callbackContext.error("biometricAuthenticate failed: " + error.getMessage());
        }
    }

    private void setSecureDisplay(JSONObject options, CallbackContext callbackContext) {
        boolean enabled = options != null && options.optBoolean("enabled", false);
        cordova.getActivity().runOnUiThread(() -> {
            try {
                if (enabled) {
                    cordova.getActivity().getWindow().addFlags(
                            WindowManager.LayoutParams.FLAG_SECURE);
                } else {
                    cordova.getActivity().getWindow().clearFlags(
                            WindowManager.LayoutParams.FLAG_SECURE);
                }
                JSONObject result = new JSONObject();
                result.put("secure", enabled);
                callbackContext.success(result);
            } catch (Exception error) {
                callbackContext.error(
                        "setSecureDisplay failed: " + error.getMessage());
            }
        });
    }

    private void openCalendarNotificationSettings(CallbackContext callbackContext) {
        try {
            String calendarPackage = null;
            String[] candidates = {
                    "com.android.calendar",
                    "com.google.android.calendar",
                    "com.huawei.calendar",
            };
            for (String candidate : candidates) {
                try {
                    cordova.getActivity().getPackageManager()
                            .getPackageInfo(candidate, 0);
                    calendarPackage = candidate;
                    break;
                } catch (Exception ignored) {
                    // Try the next common calendar package.
                }
            }
            if (calendarPackage == null) {
                callbackContext.error("未找到系统日历应用");
                return;
            }
            Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            intent.putExtra(Settings.EXTRA_APP_PACKAGE, calendarPackage);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            cordova.getActivity().startActivity(intent);
            callbackContext.success();
        } catch (Exception error) {
            callbackContext.error(
                    "openCalendarNotificationSettings failed: " + error.getMessage());
        }
    }

    private ClipboardManager clipboardManager() {
        return (ClipboardManager) cordova.getActivity()
                .getApplicationContext()
                .getSystemService(Context.CLIPBOARD_SERVICE);
    }

    private void copyText(String text, CallbackContext callbackContext) {
        cordova.getActivity().runOnUiThread(() -> {
            try {
                ClipboardManager clipboard = clipboardManager();
                clipboard.setPrimaryClip(ClipData.newPlainText("NoteApp", text));
                callbackContext.success();
            } catch (Exception error) {
                callbackContext.error("copyText failed: " + error.getMessage());
            }
        });
    }

    private void pasteText(CallbackContext callbackContext) {
        cordova.getActivity().runOnUiThread(() -> {
            try {
                ClipboardManager clipboard = clipboardManager();
                String text = "";
                ClipData clip = clipboard.getPrimaryClip();
                if (clip != null && clip.getItemCount() > 0) {
                    CharSequence value = clip.getItemAt(0).coerceToText(cordova.getActivity());
                    text = value == null ? "" : value.toString();
                }
                JSONObject payload = new JSONObject();
                payload.put("text", text);
                callbackContext.success(payload);
            } catch (Exception error) {
                callbackContext.error("pasteText failed: " + error.getMessage());
            }
        });
    }

    private void clearClipboard(CallbackContext callbackContext) {
        cordova.getActivity().runOnUiThread(() -> {
            try {
                ClipboardManager clipboard = clipboardManager();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    clipboard.clearPrimaryClip();
                } else {
                    clipboard.setPrimaryClip(ClipData.newPlainText("NoteApp", ""));
                }
                callbackContext.success();
            } catch (Exception error) {
                callbackContext.error("clearClipboard failed: " + error.getMessage());
            }
        });
    }

    /**
     * Reads a v1 external/content file and returns base64 bytes. This bypasses
     * scoped-storage limitations of the old filechooser/filepath/file plugins.
     * The cap protects the bridge from multi-hundred-megabyte attachments; such
     * files remain placeholders and can be re-imported later.
     */
    private void readFileBase64(String uri, CallbackContext callbackContext) {
        cordova.getThreadPool().execute(() -> {
            try {
                Context context = cordova.getActivity().getApplicationContext();
                Uri parsed = Uri.parse(uri);
                String scheme = parsed.getScheme();
                InputStream input = null;
                String name = null;
                long knownSize = -1;

                if (scheme == null || "file".equalsIgnoreCase(scheme)) {
                    File file = scheme == null ? new File(uri) : new File(parsed.getPath());
                    if (!file.isFile()) {
                        throw new IOException("File not found: " + uri);
                    }
                    knownSize = file.length();
                    name = file.getName();
                    input = new java.io.FileInputStream(file);
                } else if ("content".equalsIgnoreCase(scheme)) {
                    input = context.getContentResolver().openInputStream(parsed);
                    if (input == null) throw new IOException("Unable to open: " + uri);
                    name = parsed.getLastPathSegment();
                } else {
                    throw new IOException("Unsupported file URI: " + uri);
                }

                if (knownSize > MAX_READ_FILE_BYTES) {
                    input.close();
                    throw new IOException("File is too large to migrate");
                }

                ByteArrayOutputStream output = new ByteArrayOutputStream();
                byte[] buffer = new byte[COPY_BUFFER_SIZE];
                long total = 0;
                int read;
                try {
                    while ((read = input.read(buffer)) != -1) {
                        total += read;
                        if (total > MAX_READ_FILE_BYTES) {
                            throw new IOException("File is too large to migrate");
                        }
                        output.write(buffer, 0, read);
                    }
                } finally {
                    input.close();
                }

                byte[] bytes = output.toByteArray();
                MimeTypeMap mimeMap = MimeTypeMap.getSingleton();
                String extension = MimeTypeMap.getFileExtensionFromUrl(name == null ? "" : name);
                String mime = extension == null
                        ? null
                        : mimeMap.getMimeTypeFromExtension(extension.toLowerCase(Locale.ROOT));

                JSONObject result = new JSONObject();
                result.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
                result.put("byteSize", bytes.length);
                result.put("name", name == null ? "" : name);
                if (mime != null) result.put("mime", mime);
                callbackContext.success(result);
            } catch (OutOfMemoryError error) {
                callbackContext.error("readFileBase64 failed: file too large for memory");
            } catch (Exception error) {
                callbackContext.error("readFileBase64 failed: " + error.getMessage());
            }
        });
    }

    /**
     * Imports a legacy file directly into the app-private resource store
     * without passing its bytes through the Cordova bridge. Memory use stays
     * constant, so oversized attachments that previously OOMed in Base64 reads
     * can be preserved.
     */
    private void importLegacyFile(JSONObject options, CallbackContext callbackContext) {
        cordova.getThreadPool().execute(() -> {
            File temp = null;
            try {
                if (options == null) throw new IOException("Missing import options");
                String rawUri = options.optString("uri", "");
                if (rawUri.isEmpty()) throw new IOException("Missing file URI");
                String kind = options.optString("kind", "file");
                if (!"image".equals(kind) && !"file".equals(kind)) {
                    throw new IOException("Invalid resource kind");
                }
                Context context = cordova.getActivity().getApplicationContext();
                Uri parsed = Uri.parse(rawUri);
                String scheme = parsed.getScheme();
                File sourceFile = null;
                Uri contentUri = null;
                String derivedName = null;
                if (scheme == null || "file".equalsIgnoreCase(scheme)) {
                    sourceFile = scheme == null ? new File(rawUri) : new File(parsed.getPath());
                    if (!sourceFile.isFile()) throw new IOException("File not found: " + rawUri);
                    derivedName = sourceFile.getName();
                } else if ("content".equalsIgnoreCase(scheme)) {
                    contentUri = parsed;
                    derivedName = parsed.getLastPathSegment();
                } else {
                    throw new IOException("Unsupported file URI: " + rawUri);
                }
                String name = options.optString("name", "");
                if (name.isEmpty()) name = derivedName == null ? "" : derivedName;
                String mime = options.optString("mime", "");
                String extension = legacyResourceExtension(
                        options.optString("extension", ""), name, mime, "image".equals(kind));

                File filesDir = context.getFilesDir();
                File resourcesRoot = new File(filesDir, "resources");
                File targetDir = new File(resourcesRoot, "image".equals(kind) ? "images" : "files");
                File tempDir = new File(filesDir, ".legacy-import");
                if (!tempDir.isDirectory() && !tempDir.mkdirs()) {
                    throw new IOException("Unable to create import cache");
                }
                if (!targetDir.isDirectory() && !targetDir.mkdirs()) {
                    throw new IOException("Unable to create resource directory");
                }
                temp = File.createTempFile("legacy-", ".tmp", tempDir);
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long total = 0;
                try (InputStream input = sourceFile != null
                        ? new FileInputStream(sourceFile)
                        : context.getContentResolver().openInputStream(contentUri);
                     OutputStream output = new BufferedOutputStream(new FileOutputStream(temp))) {
                    if (input == null) throw new IOException("Unable to open: " + rawUri);
                    byte[] buffer = new byte[COPY_BUFFER_SIZE];
                    int read;
                    while ((read = input.read(buffer)) != -1) {
                        total += read;
                        if (total > MAX_DIRECT_IMPORT_BYTES) {
                            throw new IOException("File is too large to import");
                        }
                        digest.update(buffer, 0, read);
                        output.write(buffer, 0, read);
                    }
                }
                String sha = toHex(digest.digest());
                File target = new File(targetDir, sha + extension);
                if (target.isFile() && target.length() == total) {
                    // A complete content-addressed file can be reused.
                } else {
                    if (target.exists() && !target.delete()) {
                        throw new IOException("Unable to replace resource file");
                    }
                    if (!temp.renameTo(target)) {
                        throw new IOException("Unable to store resource file");
                    }
                }
                temp.delete();
                temp = null;
                JSONObject result = new JSONObject();
                result.put("sha256", sha);
                result.put("byteSize", total);
                result.put("relPath", ("image".equals(kind) ? "images/" : "files/") + sha + extension);
                result.put("name", name);
                result.put("mime", mime);
                callbackContext.success(result);
            } catch (Exception error) {
                callbackContext.error("importLegacyFile failed: " + error.getMessage());
            } finally {
                if (temp != null) temp.delete();
            }
        });
    }

    private static String legacyResourceExtension(
            String requested, String name, String mime, boolean image) {
        String extension = requested == null ? "" : requested.toLowerCase(Locale.ROOT);
        if (extension.matches("\\.[a-z0-9]{1,10}")) return extension;
        if (name != null) {
            int dot = name.lastIndexOf('.');
            if (dot >= 0) {
                String fromName = name.substring(dot).toLowerCase(Locale.ROOT);
                if (fromName.matches("\\.[a-z0-9]{1,10}")) return fromName;
            }
        }
        if (mime != null && !mime.isEmpty()) {
            String fromMime = MimeTypeMap.getSingleton()
                    .getExtensionFromMimeType(mime.toLowerCase(Locale.ROOT));
            if (fromMime != null && fromMime.matches("[a-z0-9]{1,10}")) {
                return "." + fromMime;
            }
        }
        return image ? ".jpg" : ".bin";
    }

    private static String toHex(byte[] bytes) {
        char[] digits = "0123456789abcdef".toCharArray();
        StringBuilder builder = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) {
            int unsigned = value & 0xff;
            builder.append(digits[unsigned >> 4]);
            builder.append(digits[unsigned & 0x0f]);
        }
        return builder.toString();
    }

    private void copyContentUriToCache(JSONObject options, CallbackContext callbackContext) {
        cordova.getThreadPool().execute(() -> {
            File cacheFile = null;
            OperationState operation = null;
            try {
                if (options == null) throw new IOException("缺少文件参数");
                String rawUri = options.optString("uri", "");
                String name = options.optString("name", "");
                if (rawUri.isEmpty()) throw new IOException("缺少文件 URI");
                if (name.isEmpty() || name.contains("/") || name.contains("\\")
                        || name.contains("..")) {
                    throw new IOException("无效的缓存文件名");
                }
                Uri uri = Uri.parse(rawUri);
                ContentResolver resolver = cordova.getActivity().getContentResolver();
                cacheFile = new File(cordova.getActivity().getCacheDir(), name);
                long total = queryOpenableSize(resolver, uri);
                operation = beginOperation("正在读取备份文件", total, true);
                try (InputStream input = resolver.openInputStream(uri);
                     OutputStream output = new FileOutputStream(cacheFile)) {
                    if (input == null) throw new IOException("无法打开所选文件");
                    byte[] buffer = new byte[COPY_BUFFER_SIZE];
                    long copied = 0;
                    int read;
                    while ((read = input.read(buffer)) != -1) {
                        copied += read;
                        checkOperationCancelled(operation);
                        output.write(buffer, 0, read);
                        markOperation(operation, copied);
                    }
                    output.flush();
                }
                JSONObject result = new JSONObject();
                result.put("name", name);
                result.put("size", cacheFile.length());
                result.put("path", Uri.fromFile(cacheFile).toString());
                callbackContext.success(result);
            } catch (Exception error) {
                if (cacheFile != null) cacheFile.delete();
                callbackContext.error(
                        "copyContentUriToCache failed: " + error.getMessage());
            } finally {
                if (operation != null) endOperation(operation);
            }
        });
    }

    private void copyInternalBackupToCache(JSONObject options, CallbackContext callbackContext) {
        cordova.getThreadPool().execute(() -> {
            File target = null;
            OperationState operation = null;
            try {
                if (options == null) throw new IOException("缺少文件参数");
                String name = options.optString("name", "");
                String cacheName = options.optString("cacheName", "");
                if (!name.matches("auto-\\d{8}-\\d{9}\\.zip")) {
                    throw new IOException("无效的自动备份文件名");
                }
                if (cacheName.isEmpty() || cacheName.contains("/") || cacheName.contains("\\")
                        || cacheName.contains("..")) {
                    throw new IOException("无效的缓存文件名");
                }
                File source = new File(
                        new File(cordova.getActivity().getFilesDir(), "backups"), name);
                if (!source.isFile()) throw new IOException("备份文件不存在");
                target = new File(cordova.getActivity().getCacheDir(), cacheName);
                operation = beginOperation("正在读取自动备份", source.length(), true);
                try (InputStream input = new FileInputStream(source);
                     OutputStream output = new FileOutputStream(target)) {
                    byte[] buffer = new byte[COPY_BUFFER_SIZE];
                    long copied = 0;
                    int read;
                    while ((read = input.read(buffer)) != -1) {
                        checkOperationCancelled(operation);
                        output.write(buffer, 0, read);
                        copied += read;
                        markOperation(operation, copied);
                    }
                    output.flush();
                }
                JSONObject result = new JSONObject();
                result.put("name", cacheName);
                result.put("size", target.length());
                result.put("path", Uri.fromFile(target).toString());
                callbackContext.success(result);
            } catch (Exception error) {
                if (target != null) target.delete();
                callbackContext.error(
                        "copyInternalBackupToCache failed: " + error.getMessage());
            } finally {
                if (operation != null) endOperation(operation);
            }
        });
    }

    private static long queryOpenableSize(ContentResolver resolver, Uri uri) {
        try (Cursor cursor = resolver.query(
                uri,
                new String[]{OpenableColumns.SIZE},
                null,
                null,
                null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(OpenableColumns.SIZE);
                if (index >= 0 && !cursor.isNull(index)) {
                    long size = cursor.getLong(index);
                    if (size > 0) return size;
                }
            }
        } catch (Exception ignored) {
            // Progress total is best-effort; copying still works without it.
        }
        return 0;
    }

    private void copyFileToDatabase(JSONObject options, CallbackContext callbackContext) {
        cordova.getThreadPool().execute(() -> {
            try {
                if (options == null) throw new IOException("缺少文件参数");
                String sourcePath = options.optString("sourcePath", "");
                File source = localFileFromPath(sourcePath);
                String name = options.optString("name", "");
                if (!name.startsWith("LegacyImport-") || !name.endsWith(".db")
                        || name.contains("/") || name.contains("\\")
                        || name.contains("..")) {
                    throw new IOException("无效的导入数据库名");
                }
                File target = cordova.getActivity().getDatabasePath(name);
                File parent = target.getParentFile();
                if (parent != null && !parent.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    parent.mkdirs();
                }
                copyFile(source, target);
                JSONObject result = new JSONObject();
                result.put("name", name);
                result.put("size", target.length());
                callbackContext.success(result);
            } catch (Exception error) {
                callbackContext.error(
                        "copyFileToDatabase failed: " + error.getMessage());
            }
        });
    }

    private static final class ExpectedBackupResource {
        final String relPath;
        final String sha256;
        final long byteSize;
        final boolean required;
        boolean extracted;

        ExpectedBackupResource(String relPath, String sha256, long byteSize, boolean required) {
            this.relPath = relPath;
            this.sha256 = sha256;
            this.byteSize = byteSize;
            this.required = required;
        }
    }

    private static boolean isSafeBackupResourcePath(String relPath) {
        if (relPath == null || relPath.isEmpty()) return false;
        if (relPath.startsWith("/") || relPath.contains("\\") || relPath.indexOf('\0') >= 0) {
            return false;
        }
        String[] parts = relPath.split("/", -1);
        if (parts.length < 2) return false;
        if (!"images".equals(parts[0]) && !"files".equals(parts[0])) return false;
        for (String part : parts) {
            if (part.isEmpty() || ".".equals(part) || "..".equals(part)) return false;
        }
        return true;
    }

    private File childFile(File root, String name) throws IOException {
        if (name == null || name.isEmpty() || name.contains("/") || name.contains("\\")
                || name.contains("..")) {
            throw new IOException("Invalid file name");
        }
        File canonicalRoot = root.getCanonicalFile();
        File child = new File(canonicalRoot, name).getCanonicalFile();
        String prefix = canonicalRoot.getAbsolutePath() + File.separator;
        if (!child.getAbsolutePath().startsWith(prefix)) {
            throw new IOException("Invalid file path");
        }
        return child;
    }

    private boolean isUnderDirectory(File file, File root) throws IOException {
        String prefix = root.getCanonicalFile().getAbsolutePath() + File.separator;
        return file.getCanonicalFile().getAbsolutePath().startsWith(prefix);
    }

    private File localBackupSourceFile(String rawPath) throws IOException {
        if (rawPath == null || rawPath.isEmpty()) throw new IOException("Missing backup source");
        Uri parsed = Uri.parse(rawPath);
        String scheme = parsed.getScheme();
        File file;
        if (scheme == null) {
            file = new File(rawPath);
        } else if ("file".equalsIgnoreCase(scheme)) {
            file = new File(parsed.getPath());
        } else {
            throw new IOException("Only local backup files are supported");
        }
        if (!file.isFile()) throw new IOException("Backup file not found");
        File canonical = file.getCanonicalFile();
        File cacheRoot = cordova.getActivity().getCacheDir();
        File backupsRoot = new File(cordova.getActivity().getFilesDir(), "backups");
        if (!isUnderDirectory(canonical, cacheRoot) && !isUnderDirectory(canonical, backupsRoot)) {
            throw new IOException("Backup file is outside the app storage");
        }
        return canonical;
    }

    private File backupResourceFile(String relPath) throws IOException {
        if (!isSafeBackupResourcePath(relPath)) {
            throw new IOException("Invalid backup resource path");
        }
        File resourcesRoot = new File(cordova.getActivity().getFilesDir(), "resources");
        File target = new File(resourcesRoot, relPath).getCanonicalFile();
        if (!isUnderDirectory(target, resourcesRoot)) {
            throw new IOException("Invalid backup resource path");
        }
        return target;
    }

    private void replaceWithTempFile(File temp, File target) throws IOException {
        if (temp.renameTo(target)) return;
        if (target.exists() && target.delete() && temp.renameTo(target)) return;
        throw new IOException("Unable to store backup file");
    }

    private void addBackupFileEntry(
            ZipOutputStream zip,
            String entryName,
            File source,
            boolean store,
            OperationState operation) throws IOException {
        checkOperationCancelled(operation);
        if (!source.isFile()) throw new IOException("Backup source file not found: " + source.getName());
        byte[] buffer = new byte[COPY_BUFFER_SIZE];
        ZipEntry entry = new ZipEntry(entryName);
        entry.setTime(source.lastModified());
        if (store) {
            long size = source.length();
            CRC32 crc = new CRC32();
            try (InputStream input = new BufferedInputStream(new FileInputStream(source))) {
                int read;
                while ((read = input.read(buffer)) != -1) {
                    checkOperationCancelled(operation);
                    crc.update(buffer, 0, read);
                }
            }
            entry.setMethod(ZipEntry.STORED);
            entry.setSize(size);
            entry.setCompressedSize(size);
            entry.setCrc(crc.getValue());
            zip.putNextEntry(entry);
            try (InputStream input = new BufferedInputStream(new FileInputStream(source))) {
                int read;
                while ((read = input.read(buffer)) != -1) {
                    checkOperationCancelled(operation);
                    zip.write(buffer, 0, read);
                }
            }
        } else {
            entry.setMethod(ZipEntry.DEFLATED);
            zip.putNextEntry(entry);
            try (InputStream input = new BufferedInputStream(new FileInputStream(source))) {
                int read;
                while ((read = input.read(buffer)) != -1) {
                    checkOperationCancelled(operation);
                    zip.write(buffer, 0, read);
                }
            }
        }
        zip.closeEntry();
    }

    private void buildBackupArchive(JSONObject options, CallbackContext callbackContext) {
        cordova.getThreadPool().execute(() -> {
            File temp = null;
            OperationState operation = null;
            try {
                if (options == null) throw new IOException("Missing backup options");
                File cacheDir = cordova.getActivity().getCacheDir();
                String manifestName = safeCacheName(options.optString("manifestName", ""));
                String databaseName = safeCacheName(options.optString("databaseName", ""));
                File manifestFile = childFile(cacheDir, manifestName);
                File databaseFile = childFile(cacheDir, databaseName);
                if (!manifestFile.isFile()) throw new IOException("Missing backup manifest");
                if (!databaseFile.isFile()) throw new IOException("Missing backup database");
                JSONArray resourceArray = options.optJSONArray("resources");
                if (resourceArray == null) throw new IOException("Missing backup resource list");
                String targetKind = options.optString("targetKind", "cache");
                if (!"cache".equals(targetKind) && !"backup".equals(targetKind)) {
                    throw new IOException("Invalid backup target kind");
                }
                String targetName = options.optString("targetName", "");
                if ("backup".equals(targetKind)) {
                    if (!targetName.matches("^[A-Za-z0-9][A-Za-z0-9._-]{0,180}\\.zip$")) {
                        throw new IOException("Invalid backup file name");
                    }
                } else {
                    targetName = safeCacheName(targetName);
                }
                File targetDir = "backup".equals(targetKind)
                        ? new File(cordova.getActivity().getFilesDir(), "backups")
                        : cacheDir;
                if (!targetDir.isDirectory() && !targetDir.mkdirs()) {
                    throw new IOException("Unable to create backup directory");
                }
                File target = childFile(targetDir, targetName);
                temp = File.createTempFile("backup-", ".part", targetDir);
                operation = beginOperation(
                        "正在生成备份", resourceArray.length() + 2L, true);
                long completed = 0;
                try (ZipOutputStream zip = new ZipOutputStream(
                        new BufferedOutputStream(new FileOutputStream(temp)))) {
                    addBackupFileEntry(
                            zip, "manifest.json", manifestFile, false, operation);
                    markOperation(operation, ++completed);
                    addBackupFileEntry(
                            zip, "database.json", databaseFile, false, operation);
                    markOperation(operation, ++completed);
                    for (int index = 0; index < resourceArray.length(); index += 1) {
                        checkOperationCancelled(operation);
                        JSONObject item = resourceArray.optJSONObject(index);
                        if (item == null) throw new IOException("Invalid backup resource entry");
                        String relPath = item.optString("relPath", "");
                        File source = backupResourceFile(relPath);
                        if (!source.isFile()) {
                            throw new IOException("Backup resource file not found: " + relPath);
                        }
                        addBackupFileEntry(
                                zip,
                                "resources/" + relPath,
                                source,
                                item.optBoolean("store", false),
                                operation);
                        markOperation(operation, ++completed);
                    }
                }
                checkOperationCancelled(operation);
                replaceWithTempFile(temp, target);
                temp = null;
                JSONObject result = new JSONObject();
                result.put("path", Uri.fromFile(target).toString());
                result.put("name", targetName);
                result.put("targetKind", targetKind);
                result.put("byteSize", target.length());
                result.put("resourceCount", resourceArray.length());
                callbackContext.success(result);
            } catch (Exception error) {
                callbackContext.error("buildBackupArchive failed: " + error.getMessage());
            } finally {
                if (operation != null) endOperation(operation);
                if (temp != null) temp.delete();
            }
        });
    }

    private void extractBackupMetadata(JSONObject options, CallbackContext callbackContext) {
        cordova.getThreadPool().execute(() -> {
            File manifestTarget = null;
            File databaseTarget = null;
            try {
                if (options == null) throw new IOException("Missing backup options");
                File source = localBackupSourceFile(options.optString("sourcePath", ""));
                File cacheDir = cordova.getActivity().getCacheDir();
                String manifestName = safeCacheName(options.optString("manifestName", ""));
                String databaseName = safeCacheName(options.optString("databaseName", ""));
                manifestTarget = childFile(cacheDir, manifestName);
                databaseTarget = childFile(cacheDir, databaseName);
                boolean foundManifest = false;
                boolean foundDatabase = false;
                try (ZipInputStream zip = new ZipInputStream(
                        new BufferedInputStream(new FileInputStream(source)))) {
                    ZipEntry entry;
                    while ((entry = zip.getNextEntry()) != null) {
                        if (entry.isDirectory()) continue;
                        String name = entry.getName();
                        if ("manifest.json".equals(name)) {
                            writeLimitedEntry(zip, manifestTarget, MAX_BACKUP_METADATA_BYTES);
                            foundManifest = true;
                        } else if ("database.json".equals(name)) {
                            writeLimitedEntry(zip, databaseTarget, MAX_BACKUP_METADATA_BYTES);
                            foundDatabase = true;
                        }
                    }
                }
                if (!foundManifest || !foundDatabase) {
                    throw new IOException("Backup metadata or database is missing");
                }
                JSONObject result = new JSONObject();
                result.put("manifestName", manifestName);
                result.put("databaseName", databaseName);
                callbackContext.success(result);
            } catch (Exception error) {
                if (manifestTarget != null) manifestTarget.delete();
                if (databaseTarget != null) databaseTarget.delete();
                callbackContext.error("extractBackupMetadata failed: " + error.getMessage());
            }
        });
    }

    private void writeLimitedEntry(InputStream input, File target, long limit) throws IOException {
        if (target.exists() && !target.delete()) {
            throw new IOException("Unable to replace backup metadata");
        }
        byte[] buffer = new byte[COPY_BUFFER_SIZE];
        long total = 0;
        try (OutputStream output = new BufferedOutputStream(new FileOutputStream(target))) {
            int read;
            while ((read = input.read(buffer)) != -1) {
                total += read;
                if (total > limit) throw new IOException("Backup metadata is too large");
                output.write(buffer, 0, read);
            }
        }
    }

    private void extractBackupResources(JSONObject options, CallbackContext callbackContext) {
        cordova.getThreadPool().execute(() -> {
            File temp = null;
            OperationState operation = null;
            try {
                if (options == null) throw new IOException("Missing backup options");
                File source = localBackupSourceFile(options.optString("sourcePath", ""));
                JSONArray expectedArray = options.optJSONArray("resources");
                if (expectedArray == null) throw new IOException("Missing backup resource list");
                Map<String, ExpectedBackupResource> expected = new HashMap<>();
                for (int index = 0; index < expectedArray.length(); index += 1) {
                    JSONObject item = expectedArray.optJSONObject(index);
                    if (item == null) throw new IOException("Invalid backup resource entry");
                    String relPath = item.optString("relPath", "");
                    if (!isSafeBackupResourcePath(relPath)) {
                        throw new IOException("Invalid backup resource path");
                    }
                    String sha256 = item.optString("sha256", "");
                    if (!sha256.matches("^[0-9a-fA-F]{64}$")) {
                        throw new IOException("Invalid backup resource hash");
                    }
                    long byteSize = item.optLong("byteSize", -1);
                    if (byteSize < 0) throw new IOException("Invalid backup resource size");
                    if (expected.containsKey(relPath)) {
                        throw new IOException("Duplicate backup resource path");
                    }
                    expected.put(
                            relPath,
                            new ExpectedBackupResource(
                                    relPath,
                                    sha256.toLowerCase(Locale.ROOT),
                                    byteSize,
                                    item.optBoolean("required", true)));
                }

                File filesDir = cordova.getActivity().getFilesDir();
                File tempDir = new File(filesDir, ".backup-restore");
                if (!tempDir.isDirectory() && !tempDir.mkdirs()) {
                    throw new IOException("Unable to create restore temp directory");
                }
                operation = beginOperation("正在恢复附件", expected.size(), true);
                int progress = 0;
                Set<String> seenEntries = new HashSet<>();
                try (ZipInputStream zip = new ZipInputStream(
                        new BufferedInputStream(new FileInputStream(source)))) {
                    ZipEntry entry;
                    while ((entry = zip.getNextEntry()) != null) {
                        checkOperationCancelled(operation);
                        if (entry.isDirectory()) continue;
                        String name = entry.getName();
                        if (!name.startsWith("resources/")) continue;
                        String relPath = name.substring("resources/".length());
                        if (!isSafeBackupResourcePath(relPath)) {
                            throw new IOException("Invalid backup resource path");
                        }
                        ExpectedBackupResource resource = expected.get(relPath);
                        if (resource == null) continue;
                        if (!seenEntries.add(relPath)) {
                            throw new IOException("Duplicate backup resource entry");
                        }
                        if (entry.getSize() >= 0 && entry.getSize() != resource.byteSize) {
                            throw new IOException("Backup resource size mismatch: " + relPath);
                        }
                        File target = backupResourceFile(relPath);
                        File parent = target.getParentFile();
                        if (parent != null && !parent.isDirectory() && !parent.mkdirs()) {
                            throw new IOException("Unable to create resource directory");
                        }
                        temp = File.createTempFile("restore-", ".tmp", tempDir);
                        MessageDigest digest = MessageDigest.getInstance("SHA-256");
                        long total = 0;
                        try (OutputStream output = new BufferedOutputStream(
                                new FileOutputStream(temp))) {
                            byte[] buffer = new byte[COPY_BUFFER_SIZE];
                            int read;
                            while ((read = zip.read(buffer)) != -1) {
                                checkOperationCancelled(operation);
                                total += read;
                                if (total > resource.byteSize) {
                                    throw new IOException(
                                            "Backup resource size mismatch: " + relPath);
                                }
                                digest.update(buffer, 0, read);
                                output.write(buffer, 0, read);
                            }
                        }
                        if (total != resource.byteSize) {
                            throw new IOException("Backup resource size mismatch: " + relPath);
                        }
                        String actualSha = toHex(digest.digest());
                        if (!actualSha.equals(resource.sha256)) {
                            throw new IOException("Backup resource checksum mismatch: " + relPath);
                        }
                        replaceWithTempFile(temp, target);
                        temp = null;
                        resource.extracted = true;
                        markOperation(operation, ++progress);
                    }
                }
                checkOperationCancelled(operation);
                int extracted = 0;
                for (ExpectedBackupResource resource : expected.values()) {
                    if (resource.required && !resource.extracted) {
                        throw new IOException(
                                "Backup resource file is missing: " + resource.relPath);
                    }
                    if (resource.extracted) extracted += 1;
                }
                JSONObject result = new JSONObject();
                result.put("extracted", extracted);
                result.put("expected", expected.size());
                callbackContext.success(result);
            } catch (Exception error) {
                if (temp != null) temp.delete();
                callbackContext.error("extractBackupResources failed: " + error.getMessage());
            } finally {
                if (operation != null) endOperation(operation);
                if (temp != null) temp.delete();
            }
        });
    }

    private static final class LegacyZipInfo {
        final String databaseName;
        final ZipEntry databaseEntry;
        final String rootPrefix;
        final Map<String, ZipEntry> files;

        LegacyZipInfo(
                String databaseName,
                ZipEntry databaseEntry,
                String rootPrefix,
                Map<String, ZipEntry> files) {
            this.databaseName = databaseName;
            this.databaseEntry = databaseEntry;
            this.rootPrefix = rootPrefix;
            this.files = files;
        }
    }

    private static String normalizeLegacyZipName(String raw) {
        String name = raw == null ? "" : raw.replace('\\', '/');
        while (name.startsWith("./")) name = name.substring(2);
        return name;
    }

    private static boolean isSafeLegacyZipPath(String path) {
        if (path == null || path.isEmpty()) return false;
        if (path.startsWith("/") || path.contains("\\") || path.indexOf('\0') >= 0) return false;
        String[] parts = path.split("/", -1);
        for (String part : parts) {
            if (part.isEmpty() || ".".equals(part) || "..".equals(part)) return false;
        }
        return true;
    }

    private static boolean isLegacySidecar(String baseName, String databaseBase) {
        String base = baseName == null ? "" : baseName.toLowerCase(Locale.ROOT);
        String db = databaseBase == null ? "" : databaseBase.toLowerCase(Locale.ROOT);
        return base.equals(db + "-wal") || base.equals(db + "-shm");
    }

    private LegacyZipInfo findLegacyZipInfo(ZipFile zip) throws IOException {
        Map<String, ZipEntry> entries = new HashMap<>();
        Enumeration<? extends ZipEntry> enumeration = zip.entries();
        while (enumeration.hasMoreElements()) {
            ZipEntry entry = enumeration.nextElement();
            if (entry.isDirectory()) continue;
            String name = normalizeLegacyZipName(entry.getName());
            if (name.isEmpty() || name.endsWith("/")) continue;
            entries.put(name, entry);
        }
        String databaseName = null;
        int databaseCount = 0;
        for (String name : entries.keySet()) {
            String base = name.substring(name.lastIndexOf('/') + 1);
            if ("notedatabase.db".equals(base.toLowerCase(Locale.ROOT))) {
                databaseCount += 1;
                databaseName = name;
            }
        }
        if (databaseCount == 0) throw new IOException("Legacy NoteDatabase.db not found");
        if (databaseCount > 1) throw new IOException("Multiple legacy NoteDatabase.db files");
        if (databaseName == null || !isSafeLegacyZipPath(databaseName)) {
            throw new IOException("Invalid legacy database path");
        }
        ZipEntry databaseEntry = entries.get(databaseName);
        if (databaseEntry == null) throw new IOException("Legacy database entry not found");
        String rootPrefix = databaseName.substring(0, databaseName.lastIndexOf('/') + 1);
        return new LegacyZipInfo(databaseName, databaseEntry, rootPrefix, entries);
    }

    private void extractLegacyDatabase(JSONObject options, CallbackContext callbackContext) {
        cordova.getThreadPool().execute(() -> {
            File target = null;
            try {
                if (options == null) throw new IOException("Missing legacy import options");
                File source = localBackupSourceFile(options.optString("sourcePath", ""));
                String databaseName = safeCacheName(options.optString("databaseName", ""));
                File cacheDir = cordova.getActivity().getCacheDir();
                target = childFile(cacheDir, databaseName);
                JSONObject result = new JSONObject();
                try (ZipFile zip = new ZipFile(source)) {
                    LegacyZipInfo info = findLegacyZipInfo(zip);
                    if (info.databaseEntry.getSize() == 0) {
                        throw new IOException("Legacy database is empty");
                    }
                    try (InputStream input = zip.getInputStream(info.databaseEntry)) {
                        writeLimitedEntry(input, target, MAX_BACKUP_METADATA_BYTES);
                    }
                    result.put("databaseName", databaseName);
                    result.put("databaseEntry", info.databaseName);
                    result.put("rootPrefix", info.rootPrefix);
                }
                if (!target.isFile() || target.length() == 0) {
                    throw new IOException("Legacy database is empty");
                }
                result.put("databaseSize", target.length());
                callbackContext.success(result);
            } catch (Exception error) {
                if (target != null) target.delete();
                callbackContext.error("extractLegacyDatabase failed: " + error.getMessage());
            }
        });
    }

    private void extractLegacyFiles(JSONObject options, CallbackContext callbackContext) {
        cordova.getThreadPool().execute(() -> {
            File temp = null;
            OperationState operation = null;
            try {
                if (options == null) throw new IOException("Missing legacy import options");
                File source = localBackupSourceFile(options.optString("sourcePath", ""));
                File externalRoot = cordova.getActivity().getExternalFilesDir(null);
                if (externalRoot == null) throw new IOException("External files directory is unavailable");
                File canonicalRoot = externalRoot.getCanonicalFile();
                if (!canonicalRoot.isDirectory() && !canonicalRoot.mkdirs()) {
                    throw new IOException("Unable to create external files directory");
                }
                int fileCount = 0;
                long totalBytes = 0;
                try (ZipFile zip = new ZipFile(source)) {
                    LegacyZipInfo info = findLegacyZipInfo(zip);
                    operation = beginOperation(
                            "正在导入旧版数据", info.files.size(), true);
                    int processed = 0;
                    String databaseBase = info.databaseName.substring(
                            info.databaseName.lastIndexOf('/') + 1);
                    for (Map.Entry<String, ZipEntry> item : info.files.entrySet()) {
                        processed += 1;
                        checkOperationCancelled(operation);
                        markOperation(operation, processed);
                        String name = item.getKey();
                        ZipEntry entry = item.getValue();
                        if (name.equals(info.databaseName)) continue;
                        if (!name.startsWith(info.rootPrefix)) continue;
                        String relPath = name.substring(info.rootPrefix.length());
                        if (relPath.isEmpty()) continue;
                        if (relPath.startsWith("__MACOSX/")) continue;
                        if ("__MACOSX".equals(relPath)) continue;
                        String baseName = relPath.substring(relPath.lastIndexOf('/') + 1);
                        if (".DS_Store".equals(baseName)) continue;
                        if (isLegacySidecar(baseName, databaseBase)) continue;
                        if (!isSafeLegacyZipPath(relPath)) {
                            throw new IOException("Invalid legacy file path");
                        }
                        if (fileCount >= MAX_LEGACY_FOLDER_FILES) {
                            throw new IOException("Legacy backup contains too many files");
                        }
                        File target = new File(canonicalRoot, relPath).getCanonicalFile();
                        if (!isUnderDirectory(target, canonicalRoot)) {
                            throw new IOException("Invalid legacy file path");
                        }
                        File parent = target.getParentFile();
                        if (parent != null && !parent.isDirectory() && !parent.mkdirs()) {
                            throw new IOException("Unable to create legacy directory");
                        }
                        temp = File.createTempFile("legacy-", ".tmp", parent);
                        try (InputStream input = zip.getInputStream(entry);
                             OutputStream output = new BufferedOutputStream(
                                     new FileOutputStream(temp))) {
                            if (input == null) {
                                throw new IOException("Unable to read legacy file: " + relPath);
                            }
                            byte[] buffer = new byte[COPY_BUFFER_SIZE];
                            int read;
                            while ((read = input.read(buffer)) != -1) {
                                checkOperationCancelled(operation);
                                totalBytes += read;
                                if (totalBytes > MAX_LEGACY_EXTRACT_BYTES) {
                                    throw new IOException("Legacy backup is too large");
                                }
                                output.write(buffer, 0, read);
                            }
                        }
                        replaceWithTempFile(temp, target);
                        temp = null;
                        fileCount += 1;
                    }
                }
                checkOperationCancelled(operation);
                JSONObject result = new JSONObject();
                result.put("files", fileCount);
                result.put("bytes", totalBytes);
                callbackContext.success(result);
            } catch (Exception error) {
                if (temp != null) temp.delete();
                callbackContext.error("extractLegacyFiles failed: " + error.getMessage());
            } finally {
                if (operation != null) endOperation(operation);
                if (temp != null) temp.delete();
            }
        });
    }

    private void exportFile(JSONObject options, CallbackContext callbackContext) {
        if (exportFileCallback != null) {
            callbackContext.error("已有文件导出任务正在进行");
            return;
        }
        try {
            if (options == null) throw new IOException("缺少文件参数");
            String rawPath = options.optString("sourcePath", "");
            if (rawPath.isEmpty()) throw new IOException("缺少源文件路径");
            Uri parsed = Uri.parse(rawPath);
            String scheme = parsed.getScheme();
            File source;
            if (scheme == null) {
                source = new File(rawPath);
            } else if ("file".equalsIgnoreCase(scheme)) {
                source = new File(parsed.getPath());
            } else {
                throw new IOException("仅支持本地源文件");
            }
            if (!source.isFile()) throw new IOException("源文件不存在");
            String name = options.optString("name", "NoteApp-backup.zip");
            String mime = options.optString("mime", "application/zip");
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(mime);
            intent.putExtra(Intent.EXTRA_TITLE, name);
            exportSourceFile = source;
            exportFileCallback = callbackContext;
            cordova.startActivityForResult(this, intent, REQUEST_EXPORT_FILE);
        } catch (Exception error) {
            exportFileCallback = null;
            exportSourceFile = null;
            callbackContext.error("exportFile failed: " + error.getMessage());
        }
    }

    private void copyStream(InputStream input, OutputStream output) throws IOException {
        byte[] buffer = new byte[COPY_BUFFER_SIZE];
        int read;
        while ((read = input.read(buffer)) != -1) {
            output.write(buffer, 0, read);
        }
        output.flush();
    }

    private boolean deleteExportedDocument(Uri targetUri) {
        ContentResolver resolver = cordova.getActivity().getContentResolver();
        try {
            if (resolver.delete(targetUri, null, null) > 0) return true;
        } catch (Exception ignored) {
        }
        try {
            return DocumentsContract.deleteDocument(resolver, targetUri);
        } catch (Exception ignored) {
            return false;
        }
    }

    private File localFileFromPath(String rawPath) throws IOException {
        if (rawPath == null || rawPath.isEmpty()) throw new IOException("缺少文件路径");
        Uri parsed = Uri.parse(rawPath);
        String scheme = parsed.getScheme();
        File file;
        if (scheme == null) {
            file = new File(rawPath);
        } else if ("file".equalsIgnoreCase(scheme)) {
            file = new File(parsed.getPath());
        } else {
            throw new IOException("仅支持本地文件");
        }
        if (!file.isFile()) throw new IOException("文件不存在");
        return file;
    }

    private String safeCacheName(String rawName) throws IOException {
        String name = rawName == null ? "" : rawName;
        if (name.isEmpty() || name.contains("/") || name.contains("\\")
                || name.contains("..")) {
            throw new IOException("无效的缓存文件名");
        }
        return name;
    }

    private int[] imageDimensions(File file) throws IOException {
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(file.getAbsolutePath(), options);
        if (options.outWidth <= 0 || options.outHeight <= 0) {
            throw new IOException("无法读取图片：" + file.getName());
        }
        return new int[]{options.outWidth, options.outHeight};
    }

    private void composeLongImage(JSONObject options, CallbackContext callbackContext) {
        cordova.getThreadPool().execute(() -> {
            Bitmap resultBitmap = null;
            try {
                JSONArray segmentArray = options.optJSONArray("segments");
                if (segmentArray == null || segmentArray.length() == 0) {
                    throw new IOException("缺少截图分段");
                }
                String outputName = safeCacheName(
                        options.optString("outputName", "NoteApp-long.jpg"));
                String format = options.optString("format", "jpg").toLowerCase(Locale.ROOT);
                int quality = Math.max(1, Math.min(100, options.optInt("quality", 92)));

                int targetWidth = 0;
                int totalHeight = 0;
                int[] scaledHeights = new int[segmentArray.length()];
                for (int index = 0; index < segmentArray.length(); index += 1) {
                    File segmentFile = localFileFromPath(segmentArray.optString(index));
                    int[] size = imageDimensions(segmentFile);
                    targetWidth = Math.max(targetWidth, size[0]);
                }
                for (int index = 0; index < segmentArray.length(); index += 1) {
                    File segmentFile = localFileFromPath(segmentArray.optString(index));
                    int[] size = imageDimensions(segmentFile);
                    scaledHeights[index] = Math.max(
                            1, (int) Math.round(size[1] * (double) targetWidth / size[0]));
                    totalHeight += scaledHeights[index];
                }
                if ((long) targetWidth * totalHeight > 64_000_000L) {
                    throw new IOException("长截图过大");
                }

                resultBitmap = Bitmap.createBitmap(
                        targetWidth, totalHeight, Bitmap.Config.ARGB_8888);
                Canvas canvas = new Canvas(resultBitmap);
                canvas.drawColor(Color.WHITE);
                Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
                int y = 0;
                for (int index = 0; index < segmentArray.length(); index += 1) {
                    File segmentFile = localFileFromPath(segmentArray.optString(index));
                    Bitmap segment = BitmapFactory.decodeFile(segmentFile.getAbsolutePath());
                    if (segment == null) throw new IOException("无法解码截图片段");
                    Rect destination = new Rect(
                            0, y, targetWidth, y + scaledHeights[index]);
                    canvas.drawBitmap(segment, null, destination, paint);
                    y += scaledHeights[index];
                    segment.recycle();
                }

                File output = new File(cordova.getActivity().getCacheDir(), outputName);
                Bitmap.CompressFormat compressFormat = format.startsWith("png")
                        ? Bitmap.CompressFormat.PNG
                        : Bitmap.CompressFormat.JPEG;
                try (FileOutputStream outputStream = new FileOutputStream(output)) {
                    if (!resultBitmap.compress(compressFormat, quality, outputStream)) {
                        throw new IOException("截图编码失败");
                    }
                }

                JSONObject result = new JSONObject();
                result.put("name", outputName);
                result.put("path", Uri.fromFile(output).toString());
                result.put("width", targetWidth);
                result.put("height", totalHeight);
                result.put("size", output.length());
                callbackContext.success(result);
            } catch (Exception | OutOfMemoryError error) {
                callbackContext.error("composeLongImage failed: " + error.getMessage());
            } finally {
                if (resultBitmap != null) resultBitmap.recycle();
            }
        });
    }

    private void createPdfFromImages(JSONObject options, CallbackContext callbackContext) {
        cordova.getThreadPool().execute(() -> {
            PdfDocument document = new PdfDocument();
            try {
                JSONArray segmentArray = options.optJSONArray("segments");
                if (segmentArray == null || segmentArray.length() == 0) {
                    throw new IOException("缺少截图片段");
                }
                String outputName = safeCacheName(
                        options.optString("outputName", "NoteApp.pdf"));
                int pageWidth = Math.max(72, options.optInt("pageWidth", 595));
                int pageNumber = 1;
                Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
                for (int index = 0; index < segmentArray.length(); index += 1) {
                    File segmentFile = localFileFromPath(segmentArray.optString(index));
                    Bitmap segment = BitmapFactory.decodeFile(segmentFile.getAbsolutePath());
                    if (segment == null) throw new IOException("无法解码截图片段");
                    int pageHeight = Math.max(
                            1,
                            (int) Math.round(pageWidth * (double) segment.getHeight()
                                    / segment.getWidth()));
                    PdfDocument.PageInfo pageInfo =
                            new PdfDocument.PageInfo.Builder(pageWidth, pageHeight, pageNumber)
                                    .create();
                    PdfDocument.Page page = document.startPage(pageInfo);
                    page.getCanvas().drawBitmap(
                            segment,
                            null,
                            new RectF(0, 0, pageWidth, pageHeight),
                            paint);
                    document.finishPage(page);
                    segment.recycle();
                    pageNumber += 1;
                }
                File output = new File(cordova.getActivity().getCacheDir(), outputName);
                try (FileOutputStream outputStream = new FileOutputStream(output)) {
                    document.writeTo(outputStream);
                }
                JSONObject result = new JSONObject();
                result.put("name", outputName);
                result.put("path", Uri.fromFile(output).toString());
                result.put("pages", pageNumber - 1);
                result.put("size", output.length());
                callbackContext.success(result);
            } catch (Exception | OutOfMemoryError error) {
                callbackContext.error("createPdfFromImages failed: " + error.getMessage());
            } finally {
                document.close();
            }
        });
    }

    private void saveFileToMediaStore(JSONObject options, CallbackContext callbackContext) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            callbackContext.error("MEDIASTORE_UNSUPPORTED: Android 10+ required");
            return;
        }
        cordova.getThreadPool().execute(() -> {
            Uri insertedUri = null;
            try {
                String rawPath = options.optString("sourcePath", "");
                File source = localFileFromPath(rawPath);
                String requestedName = options.optString("name", source.getName());
                if (requestedName.contains("/") || requestedName.contains("\\") || requestedName.contains("..")) {
                    throw new IOException("无效的文件名");
                }
                String kind = options.optString("kind", "download");
                String mime = options.optString(
                        "mime", "image".equals(kind) ? "image/jpeg" : "application/octet-stream");
                String relativePath = "image".equals(kind)
                        ? "Pictures/NoteApp"
                        : "Download/NoteApp";
                Uri collection = "image".equals(kind)
                        ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                        : MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                ContentResolver resolver = cordova.getActivity().getContentResolver();
                String savedName = requestedName;
                for (int attempt = 0; attempt < 10; attempt += 1) {
                    savedName = attempt == 0
                            ? requestedName
                            : appendMediaNameSuffix(requestedName, attempt);
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, savedName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, relativePath);
                    values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                    insertedUri = resolver.insert(collection, values);
                    if (insertedUri != null) break;
                }
                if (insertedUri == null) throw new IOException("无法创建媒体文件");
                try (InputStream input = new BufferedInputStream(new FileInputStream(source));
                     OutputStream output = resolver.openOutputStream(insertedUri)) {
                    if (output == null) throw new IOException("无法写入媒体文件");
                    copyStream(input, output);
                }
                ContentValues published = new ContentValues();
                published.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(insertedUri, published, null, null);
                String actualName = savedName;
                try (Cursor cursor = resolver.query(
                        insertedUri,
                        new String[]{MediaStore.MediaColumns.DISPLAY_NAME},
                        null,
                        null,
                        null)) {
                    if (cursor != null && cursor.moveToFirst()) {
                        int nameIndex = cursor.getColumnIndex(
                                MediaStore.MediaColumns.DISPLAY_NAME);
                        if (nameIndex >= 0 && !cursor.isNull(nameIndex)) {
                            String queriedName = cursor.getString(nameIndex);
                            if (queriedName != null && !queriedName.isEmpty()) {
                                actualName = queriedName;
                            }
                        }
                    }
                } catch (Exception ignored) {
                }
                JSONObject result = new JSONObject();
                result.put("uri", insertedUri.toString());
                result.put("name", actualName);
                result.put("relativePath", relativePath);
                callbackContext.success(result);
            } catch (Exception error) {
                if (insertedUri != null) {
                    try {
                        cordova.getActivity().getContentResolver()
                                .delete(insertedUri, null, null);
                    } catch (Exception ignored) {
                    }
                }
                callbackContext.error(
                        "saveFileToMediaStore failed: " + error.getMessage());
            }
        });
    }

    private static String appendMediaNameSuffix(String name, int attempt) {
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name;
        String extension = dot > 0 ? name.substring(dot) : "";
        return base + " (" + attempt + ")" + extension;
    }

    private void pickFiles(JSONObject options, CallbackContext callbackContext) {
        if (pickFilesCallback != null) {
            callbackContext.error("已有文件选择任务正在进行");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            JSONArray requestedTypes = options == null ? null : options.optJSONArray("mimeTypes");
            String[] types = null;
            if (requestedTypes != null && requestedTypes.length() > 0) {
                types = new String[requestedTypes.length()];
                for (int index = 0; index < requestedTypes.length(); index += 1) {
                    types[index] = requestedTypes.optString(index, "*/*");
                }
                intent.putExtra(Intent.EXTRA_MIME_TYPES, types);
                intent.setType(types.length == 1 ? types[0] : "*/*");
            } else {
                intent.setType("*/*");
            }
            if (options != null && options.optBoolean("allowMultiple", false)) {
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }
            pickFilesCallback = callbackContext;
            cordova.startActivityForResult(this, intent, REQUEST_PICK_FILES);
        } catch (Exception error) {
            pickFilesCallback = null;
            callbackContext.error("pickFiles failed: " + error.getMessage());
        }
    }

    private void pickLegacyFolderZip(CallbackContext callbackContext) {
        if (pickLegacyFolderCallback != null) {
            callbackContext.error("已有旧版文件夹读取任务正在进行");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            pickLegacyFolderCallback = callbackContext;
            cordova.startActivityForResult(this, intent, REQUEST_PICK_LEGACY_FOLDER);
        } catch (Exception error) {
            pickLegacyFolderCallback = null;
            callbackContext.error("pickLegacyFolderZip failed: " + error.getMessage());
        }
    }

    private void zipLegacyFolder(Uri treeUri, CallbackContext callbackContext) {
        File output = null;
        OperationState operation = null;
        try {
            String name = "legacy-folder-" + System.currentTimeMillis() + ".zip";
            output = new File(cordova.getActivity().getCacheDir(), name);
            String rootDocumentId = DocumentsContract.getTreeDocumentId(treeUri);
            int[] fileCount = {0};
            long[] totalBytes = {0};
            operation = beginOperation("正在压缩旧版文件夹", 0, true);
            try (ZipOutputStream zip = new ZipOutputStream(
                    new BufferedOutputStream(new FileOutputStream(output)))) {
                zipLegacyFolderChildren(
                        treeUri,
                        rootDocumentId,
                        "",
                        zip,
                        fileCount,
                        totalBytes,
                        0,
                        operation);
            }
            JSONObject result = new JSONObject();
            result.put("cancelled", false);
            result.put("name", name);
            result.put("path", Uri.fromFile(output).toString());
            result.put("size", output.length());
            result.put("files", fileCount[0]);
            callbackContext.success(result);
        } catch (Exception | OutOfMemoryError error) {
            if (output != null) {
                //noinspection ResultOfMethodCallIgnored
                output.delete();
            }
            callbackContext.error("pickLegacyFolderZip failed: " + error.getMessage());
        } finally {
            if (operation != null) endOperation(operation);
        }
    }

    private void zipLegacyFolderChildren(
            Uri treeUri,
            String parentDocumentId,
            String prefix,
            ZipOutputStream zip,
            int[] fileCount,
            long[] totalBytes,
            int depth,
            OperationState operation) throws IOException {
        if (depth > MAX_LEGACY_FOLDER_DEPTH) {
            throw new IOException("旧版文件夹层级过深");
        }
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(
                treeUri, parentDocumentId);
        String[] projection = {
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE,
        };
        ContentResolver resolver = cordova.getActivity().getContentResolver();
        try (Cursor cursor = resolver.query(childrenUri, projection, null, null, null)) {
            if (cursor == null) throw new IOException("无法读取旧版文件夹");
            while (cursor.moveToNext()) {
                checkOperationCancelled(operation);
                String documentId = cursor.getString(0);
                String displayName = cursor.getString(1);
                String mime = cursor.getString(2);
                if (documentId == null) continue;
                if (displayName == null || displayName.isEmpty()
                        || ".".equals(displayName) || "..".equals(displayName)
                        || displayName.contains("/") || displayName.contains("\\")
                        || displayName.contains("\0")) {
                    throw new IOException("旧版文件夹包含不安全的文件名");
                }
                String relativePath = prefix + displayName;
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    zip.putNextEntry(new ZipEntry(relativePath + "/"));
                    zip.closeEntry();
                    zipLegacyFolderChildren(
                            treeUri,
                            documentId,
                            relativePath + "/",
                            zip,
                            fileCount,
                            totalBytes,
                            depth + 1,
                            operation);
                } else {
                    fileCount[0] += 1;
                    if (fileCount[0] > MAX_LEGACY_FOLDER_FILES) {
                        throw new IOException("旧版文件夹包含过多文件");
                    }
                    Uri fileUri = DocumentsContract.buildDocumentUriUsingTree(
                            treeUri, documentId);
                    try (InputStream input = resolver.openInputStream(fileUri)) {
                        if (input == null) {
                            throw new IOException("无法读取旧版文件：" + relativePath);
                        }
                        zip.putNextEntry(new ZipEntry(relativePath));
                        byte[] buffer = new byte[COPY_BUFFER_SIZE];
                        int read;
                        while ((read = input.read(buffer)) != -1) {
                            checkOperationCancelled(operation);
                            totalBytes[0] += read;
                            if (totalBytes[0] > MAX_LEGACY_FOLDER_BYTES) {
                                throw new IOException("旧版文件夹过大");
                            }
                            zip.write(buffer, 0, read);
                            markOperation(operation, totalBytes[0]);
                        }
                        zip.closeEntry();
                    }
                }
            }
        }
    }

    private JSONObject describePickedUri(Uri uri) throws JSONException {
        String name = null;
        long size = -1;
        try (Cursor cursor = cordova.getActivity().getContentResolver().query(
                uri,
                new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE},
                null,
                null,
                null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                int sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE);
                if (nameIndex >= 0) name = cursor.getString(nameIndex);
                if (sizeIndex >= 0 && !cursor.isNull(sizeIndex)) {
                    size = cursor.getLong(sizeIndex);
                }
            }
        } catch (Exception ignored) {
            // URI metadata is best-effort; JS can still read the content URI.
        }
        if (name == null) name = uri.getLastPathSegment();
        String mime = cordova.getActivity().getContentResolver().getType(uri);
        JSONObject payload = new JSONObject();
        payload.put("uri", uri.toString());
        payload.put("name", name == null ? "" : name);
        payload.put("mime", mime == null ? "" : mime);
        payload.put("size", size);
        return payload;
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent intent) {
        if (requestCode == REQUEST_EXPORT_FILE) {
            CallbackContext callback = exportFileCallback;
            File source = exportSourceFile;
            exportFileCallback = null;
            exportSourceFile = null;
            if (callback == null) return;
            if (resultCode != Activity.RESULT_OK || intent == null || intent.getData() == null) {
                try {
                    callback.success(new JSONObject().put("cancelled", true));
                } catch (JSONException error) {
                    callback.success();
                }
                return;
            }
            final Uri targetUri = intent.getData();
            final File sourceFile = source;
            cordova.getThreadPool().execute(() -> {
                OperationState operation = null;
                try {
                    if (sourceFile == null) throw new IOException("源文件不存在");
                    operation = beginOperation("正在写入备份文件", sourceFile.length(), true);
                    try (InputStream input =
                                 new BufferedInputStream(new FileInputStream(sourceFile));
                         OutputStream output = cordova.getActivity()
                                 .getContentResolver()
                                 .openOutputStream(targetUri)) {
                        if (output == null) throw new IOException("无法打开目标文件");
                        byte[] buffer = new byte[COPY_BUFFER_SIZE];
                        long copied = 0;
                        int read;
                        while ((read = input.read(buffer)) != -1) {
                            checkOperationCancelled(operation);
                            copied += read;
                            output.write(buffer, 0, read);
                            markOperation(operation, copied);
                        }
                        output.flush();
                    }
                    JSONObject result = new JSONObject();
                    result.put("cancelled", false);
                    result.put("uri", targetUri.toString());
                    result.put("name", sourceFile.getName());
                    result.put("size", sourceFile.length());
                    callback.success(result);
                } catch (Exception error) {
                    if (operation != null && operation.cancelled) {
                        boolean cleanupFailed = !deleteExportedDocument(targetUri);
                        try {
                            JSONObject result = new JSONObject();
                            result.put("cancelled", true);
                            result.put("cleanupFailed", cleanupFailed);
                            callback.success(result);
                        } catch (JSONException jsonError) {
                            callback.error(
                                    "exportFile result failed: " + jsonError.getMessage());
                        }
                    } else {
                        callback.error("exportFile result failed: " + error.getMessage());
                    }
                } finally {
                    if (operation != null) endOperation(operation);
                }
            });
            return;
        }
        if (requestCode == REQUEST_PICK_LEGACY_FOLDER) {
            CallbackContext callback = pickLegacyFolderCallback;
            pickLegacyFolderCallback = null;
            if (callback == null) return;
            if (resultCode != Activity.RESULT_OK || intent == null
                    || intent.getData() == null) {
                try {
                    callback.success(new JSONObject().put("cancelled", true));
                } catch (JSONException error) {
                    callback.success();
                }
                return;
            }
            final Uri treeUri = intent.getData();
            cordova.getThreadPool().execute(() -> zipLegacyFolder(treeUri, callback));
            return;
        }
        if (requestCode != REQUEST_PICK_FILES) return;
        CallbackContext callback = pickFilesCallback;
        pickFilesCallback = null;
        if (callback == null) return;
        try {
            JSONArray files = new JSONArray();
            if (resultCode == Activity.RESULT_OK && intent != null) {
                ClipData clipData = intent.getClipData();
                if (clipData != null && clipData.getItemCount() > 0) {
                    for (int index = 0; index < clipData.getItemCount(); index += 1) {
                        Uri uri = clipData.getItemAt(index).getUri();
                        if (uri != null) files.put(describePickedUri(uri));
                    }
                } else if (intent.getData() != null) {
                    files.put(describePickedUri(intent.getData()));
                }
            }
            JSONObject payload = new JSONObject();
            payload.put("files", files);
            callback.success(payload);
        } catch (Exception error) {
            callback.error("pickFiles result failed: " + error.getMessage());
        }
    }

    private void downloadFile(String urlString, CallbackContext callbackContext) {
        cordova.getThreadPool().execute(() -> {
            HttpURLConnection connection = null;
            try {
                URL current = new URL(urlString);
                for (int redirect = 0; redirect <= 5; redirect += 1) {
                    if (!"https".equalsIgnoreCase(current.getProtocol())) {
                        throw new IOException("仅支持 HTTPS 下载");
                    }
                    connection = (HttpURLConnection) current.openConnection();
                    connection.setInstanceFollowRedirects(false);
                    connection.setConnectTimeout(20000);
                    connection.setReadTimeout(60000);
                    connection.setRequestProperty("User-Agent", "NoteApp/2.0");
                    int status = connection.getResponseCode();
                    if (status == 301 || status == 302 || status == 303
                            || status == 307 || status == 308) {
                        String location = connection.getHeaderField("Location");
                        connection.disconnect();
                        connection = null;
                        if (location == null || location.isEmpty()) {
                            throw new IOException("下载重定向地址缺失");
                        }
                        current = new URL(current, location);
                        continue;
                    }
                    if (status != HttpURLConnection.HTTP_OK) {
                        throw new IOException("下载失败：HTTP " + status);
                    }
                    if (connection.getContentLengthLong() > MAX_READ_FILE_BYTES) {
                        throw new IOException("文件过大");
                    }

                    String path = current.getPath() == null ? "" : current.getPath();
                    String name = Uri.decode(path.substring(path.lastIndexOf('/') + 1));
                    if (name.isEmpty()) name = "download";
                    String contentType = connection.getContentType();
                    String mime = contentType == null ? "" : contentType;
                    int semicolon = mime.indexOf(';');
                    if (semicolon >= 0) mime = mime.substring(0, semicolon);
                    mime = mime.trim();
                    if (!name.contains(".") && !mime.isEmpty()) {
                        String extension = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime);
                        if (extension != null && !extension.isEmpty()) name += "." + extension;
                    }

                    ByteArrayOutputStream output = new ByteArrayOutputStream();
                    long total = 0;
                    try (InputStream input = connection.getInputStream()) {
                        byte[] buffer = new byte[COPY_BUFFER_SIZE];
                        int read;
                        while ((read = input.read(buffer)) != -1) {
                            total += read;
                            if (total > MAX_READ_FILE_BYTES) {
                                throw new IOException("文件过大");
                            }
                            output.write(buffer, 0, read);
                        }
                    }
                    byte[] bytes = output.toByteArray();
                    JSONObject result = new JSONObject();
                    result.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
                    result.put("byteSize", bytes.length);
                    result.put("name", name);
                    result.put("mime", mime);
                    callbackContext.success(result);
                    return;
                }
                throw new IOException("下载重定向次数过多");
            } catch (OutOfMemoryError error) {
                callbackContext.error("downloadFile failed: file too large for memory");
            } catch (Exception error) {
                callbackContext.error("downloadFile failed: " + error.getMessage());
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    private Uri shareableUri(String rawUri, String displayName) throws IOException {
        Uri parsed = Uri.parse(rawUri);
        String scheme = parsed.getScheme();
        if ("content".equalsIgnoreCase(scheme)) return parsed;
        File file;
        if (scheme == null) {
            file = new File(rawUri);
        } else if ("file".equalsIgnoreCase(scheme)) {
            file = new File(parsed.getPath());
        } else {
            throw new IOException("不支持的文件 URI");
        }
        if (!file.isFile()) throw new IOException("文件不存在");
        File shareFile = prepareShareAlias(file, displayName);
        String authority = cordova.getActivity().getPackageName()
                + ".notenative.fileprovider";
        try {
            return FileProvider.getUriForFile(cordova.getActivity(), authority, shareFile);
        } catch (IllegalArgumentException error) {
            throw new IOException("文件不在可分享目录中");
        }
    }

    private File prepareShareAlias(File source, String rawDisplayName) {
        String displayName = sanitizeShareName(rawDisplayName, source.getName());
        if (displayName.equals(source.getName())) return source;
        File shareRoot = new File(cordova.getActivity().getCacheDir(), "share");
        if (!shareRoot.exists() && !shareRoot.mkdirs()) return source;
        String folderName = Integer.toHexString(source.getAbsolutePath().hashCode())
                + "-" + source.getName();
        File folder = new File(shareRoot, folderName);
        if (!folder.exists() && !folder.mkdirs()) return source;
        File alias = new File(folder, displayName);
        long now = System.currentTimeMillis();
        pruneOldShareAliases(shareRoot, folder, now);
        try {
            if (!alias.isFile() || alias.length() != source.length()) {
                if (alias.exists() && !alias.delete()) return source;
                try {
                    Os.link(source.getAbsolutePath(), alias.getAbsolutePath());
                } catch (Exception linkError) {
                    copyFile(source, alias);
                }
            }
            // Directory timestamps track the last use of this alias, not the
            // resource file itself (a hard link shares the source inode).
            //noinspection ResultOfMethodCallIgnored
            folder.setLastModified(now);
            return alias;
        } catch (Exception error) {
            return source;
        }
    }

    private String sanitizeShareName(String rawName, String fallback) {
        String name = rawName == null ? "" : rawName.trim();
        if (name.isEmpty() || name.contains("/") || name.contains("\\")
                || name.contains("..") || name.indexOf('\0') >= 0) {
            name = fallback;
        }
        if (name.length() > 180) {
            int dot = name.lastIndexOf('.');
            String extension = dot > 0 && name.length() - dot <= 20
                    ? name.substring(dot)
                    : "";
            name = name.substring(0, Math.max(1, 180 - extension.length())) + extension;
        }
        return name;
    }

    private void pruneOldShareAliases(File shareRoot, File currentFolder, long now) {
        File[] folders = shareRoot.listFiles();
        if (folders == null) return;
        long cutoff = now - 24L * 60L * 60L * 1000L;
        for (File folder : folders) {
            if (!folder.isDirectory() || folder.equals(currentFolder)) continue;
            if (folder.lastModified() >= cutoff) continue;
            File[] files = folder.listFiles();
            if (files != null) {
                for (File file : files) {
                    //noinspection ResultOfMethodCallIgnored
                    file.delete();
                }
            }
            //noinspection ResultOfMethodCallIgnored
            folder.delete();
        }
    }

    private String guessMime(String rawUri) {
        String path;
        Uri parsed = Uri.parse(rawUri);
        path = parsed.getPath();
        if (path == null) path = rawUri;
        int dot = path.lastIndexOf('.');
        if (dot >= 0 && dot < path.length() - 1) {
            String extension = path.substring(dot + 1).toLowerCase(Locale.ROOT);
            String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
            if (mime != null) return mime;
        }
        return "*/*";
    }

    private void openOrShareFile(JSONObject options, boolean share,
                                 CallbackContext callbackContext) {
        cordova.getThreadPool().execute(() -> {
            try {
                if (options == null) throw new IOException("缺少文件参数");
                String rawUri = options.optString("uri", "");
                if (rawUri.isEmpty()) throw new IOException("缺少文件 URI");
                Uri uri = shareableUri(rawUri, options.optString("displayName", ""));
                String mime = options.optString("mime", "");
                if (mime.isEmpty() || "*/*".equals(mime)) mime = guessMime(rawUri);
                String title = options.optString("title", share ? "分享文件" : "打开文件");
                final Uri finalUri = uri;
                final String finalMime = mime;
                final String finalTitle = title;
                cordova.getActivity().runOnUiThread(() -> {
                    try {
                        Intent intent = new Intent(
                                share ? Intent.ACTION_SEND : Intent.ACTION_VIEW);
                        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        intent.setClipData(ClipData.newRawUri("", finalUri));
                        if (share) {
                            intent.setType(finalMime);
                            intent.putExtra(Intent.EXTRA_STREAM, finalUri);
                        } else {
                            intent.setDataAndType(finalUri, finalMime);
                        }
                        grantUriToResolvers(intent, finalUri);
                        Intent alternate = new Intent(
                                share ? Intent.ACTION_VIEW : Intent.ACTION_SEND);
                        if (share) {
                            alternate.setDataAndType(finalUri, finalMime);
                        } else {
                            alternate.setType(finalMime);
                            alternate.putExtra(Intent.EXTRA_STREAM, finalUri);
                        }
                        alternate.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        alternate.setClipData(ClipData.newRawUri("", finalUri));
                        grantUriToResolvers(alternate, finalUri);
                        Intent chooser = Intent.createChooser(intent, finalTitle);
                        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        chooser.setClipData(ClipData.newRawUri("", finalUri));
                        cordova.getActivity().startActivity(chooser);
                        callbackContext.success();
                    } catch (Exception error) {
                        callbackContext.error("openFile failed: " + error.getMessage());
                    }
                });
            } catch (Exception error) {
                callbackContext.error("openFile failed: " + error.getMessage());
            }
        });
    }

    private void grantUriToResolvers(Intent intent, Uri uri) {
        PackageManager packageManager = cordova.getActivity().getPackageManager();
        List<ResolveInfo> handlers = packageManager.queryIntentActivities(
                intent, PackageManager.MATCH_DEFAULT_ONLY);
        for (ResolveInfo handler : handlers) {
            if (handler.activityInfo == null) continue;
            try {
                cordova.getActivity().grantUriPermission(
                        handler.activityInfo.packageName,
                        uri,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (Exception ignored) {
            }
        }
    }

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    private void readLegacyOriginStorage(CallbackContext callbackContext) {
        Activity activity = cordova.getActivity();
        activity.runOnUiThread(() -> {
            WebView webView = null;
            try {
                final WebView bridge = new WebView(activity);
                webView = bridge;
                final boolean[] finished = {false};
                final Handler handler = new Handler(Looper.getMainLooper());
                final Runnable cleanup = () -> {
                    try {
                        bridge.stopLoading();
                    } catch (Exception ignored) {
                    }
                    ViewParent parent = bridge.getParent();
                    if (parent instanceof ViewGroup) {
                        ((ViewGroup) parent).removeView(bridge);
                    }
                    try {
                        bridge.destroy();
                    } catch (Exception ignored) {
                    }
                };
                final Runnable timeout = () -> {
                    if (finished[0]) return;
                    finished[0] = true;
                    cleanup.run();
                    callbackContext.error("readLegacyOriginStorage timed out");
                };

                bridge.getSettings().setJavaScriptEnabled(true);
                bridge.getSettings().setDomStorageEnabled(true);
                bridge.getSettings().setAllowFileAccess(true);
                bridge.getSettings().setBlockNetworkLoads(true);
                bridge.setVisibility(View.INVISIBLE);
                bridge.setAlpha(0f);
                bridge.addJavascriptInterface(new Object() {
                    @JavascriptInterface
                    public void report(final String data) {
                        activity.runOnUiThread(() -> {
                            if (finished[0]) return;
                            finished[0] = true;
                            handler.removeCallbacks(timeout);
                            cleanup.run();
                            try {
                                JSONObject values = new JSONObject(data);
                                if (values.has("__error")) {
                                    callbackContext.error(
                                            "readLegacyOriginStorage failed: "
                                                    + values.optString("__error"));
                                } else {
                                    callbackContext.success(values);
                                }
                            } catch (JSONException error) {
                                callbackContext.error(
                                        "readLegacyOriginStorage parse failed");
                            }
                        });
                    }
                }, "LegacyOriginStorageBridge");

                ViewGroup root = activity.findViewById(android.R.id.content);
                if (root != null) {
                    root.addView(bridge, new ViewGroup.LayoutParams(1, 1));
                }
                handler.postDelayed(timeout, 10000);
                bridge.loadUrl(
                        "file:///android_asset/www/legacy-origin-storage.html");
            } catch (Exception error) {
                if (webView != null) {
                    try {
                        webView.destroy();
                    } catch (Exception ignored) {
                    }
                }
                callbackContext.error(
                        "readLegacyOriginStorage failed: " + error.getMessage());
            }
        });
    }

    /**
     * The v1 app kept its database in getExternalFilesDir(). The v2
     * sqlite-storage plugin opens getDatabasePath(). Copy the old file before
     * the new database is opened. The legacy file is intentionally kept so the
     * old data remains available for rollback and diagnostics.
     */
    private void prepareLegacyDatabase(CallbackContext callbackContext) {
        cordova.getThreadPool().execute(() -> {
            try {
                Context context = cordova.getActivity().getApplicationContext();
                File externalFiles = context.getExternalFilesDir(null);
                File legacyFile = externalFiles == null
                        ? null
                        : new File(externalFiles, "NoteDatabase.db");
                File targetFile = context.getDatabasePath("NoteDatabase.db");
                boolean legacyExists = legacyFile != null && legacyFile.isFile();
                boolean targetExists = targetFile.exists();
                boolean migrated = false;

                if (legacyExists && legacyFile.length() > 0 && !targetExists) {
                    File parent = targetFile.getParentFile();
                    if (parent != null && !parent.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        parent.mkdirs();
                    }
                    copyFile(legacyFile, targetFile);
                    copySidecarIfPresent(legacyFile, targetFile, "-wal");
                    copySidecarIfPresent(legacyFile, targetFile, "-shm");
                    migrated = true;
                }

                JSONObject result = new JSONObject();
                result.put("migrated", migrated);
                result.put("legacyExists", legacyExists);
                result.put("targetExists", targetExists);
                callbackContext.success(result);
            } catch (Exception error) {
                callbackContext.error(
                        "prepareLegacyDatabase failed: " + error.getMessage());
            }
        });
    }

    private void copySidecarIfPresent(File sourceMain, File targetMain, String suffix)
            throws IOException {
        File source = new File(sourceMain.getAbsolutePath() + suffix);
        if (!source.isFile()) return;
        File target = new File(targetMain.getAbsolutePath() + suffix);
        copyFile(source, target);
    }

    private void copyFile(File source, File target) throws IOException {
        try (BufferedInputStream input =
                     new BufferedInputStream(new FileInputStream(source));
             BufferedOutputStream output =
                     new BufferedOutputStream(new FileOutputStream(target))) {
            byte[] buffer = new byte[COPY_BUFFER_SIZE];
            int read;
            while ((read = input.read(buffer)) != -1) {
                output.write(buffer, 0, read);
            }
            output.flush();
        }
    }
}
