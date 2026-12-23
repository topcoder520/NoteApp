package com.github.topcoder520.notenative;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.UUID;

/**
 * Persists one-shot calendar reminders and schedules them through AlarmManager.
 * Broadcast receivers remain usable after the WebView process is gone, and
 * restore pending alarms after boot because AlarmManager does not persist them.
 */
final class NoteNativeCalendarAlarms {
    static final String ACTION_FIRE =
            "com.github.topcoder520.notenative.action.CALENDAR_ALARM";
    static final String EXTRA_ALARM_ID = "alarmId";

    private static final String PREFS_NAME = "note_native_calendar_alarms";
    private static final String KEY_ALARMS = "alarms";
    private static final String CHANNEL_ID = "note_native_calendar_alarms";
    private static final String DEFAULT_CONTENT = "日历提醒";
    private static final int MAX_CONTENT_LENGTH = 80;
    private static final long RESTORE_GRACE_MS = 60000L;

    private NoteNativeCalendarAlarms() {}

    private static SharedPreferences preferences(Context context) {
        return context.getApplicationContext()
                .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private static JSONArray readAlarms(Context context) {
        String raw = preferences(context).getString(KEY_ALARMS, "[]");
        try {
            return new JSONArray(raw);
        } catch (JSONException error) {
            return new JSONArray();
        }
    }

    private static void writeAlarms(Context context, JSONArray alarms) {
        preferences(context).edit()
                .putString(KEY_ALARMS, alarms.toString())
                .apply();
    }

    private static int requestCode(String id) {
        return id.hashCode();
    }

    private static int notificationId(String id) {
        return 2000 + ((id.hashCode() & 0x7fffffff) % 1000000);
    }

    private static Intent alarmIntent(Context context, String id) {
        Intent intent = new Intent(context, NoteNativeAlarmReceiver.class);
        intent.setAction(ACTION_FIRE);
        intent.putExtra(EXTRA_ALARM_ID, id);
        return intent;
    }

    private static PendingIntent alarmPendingIntent(Context context, String id) {
        return PendingIntent.getBroadcast(
                context,
                requestCode(id),
                alarmIntent(context, id),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void cancelPendingIntent(Context context, String id) {
        AlarmManager manager = (AlarmManager) context.getApplicationContext()
                .getSystemService(Context.ALARM_SERVICE);
        if (manager != null) {
            manager.cancel(alarmPendingIntent(context, id));
        }
        PendingIntent pending = alarmPendingIntent(context, id);
        pending.cancel();
    }

    /**
     * Returns true when the exact alarm was accepted. On Android 12+ the special
     * exact-alarm access may be denied; an inexact idle-aware alarm is used then
     * rather than dropping the reminder.
     */
    private static boolean schedule(Context context, JSONObject alarm)
            throws JSONException {
        AlarmManager manager = (AlarmManager) context.getApplicationContext()
                .getSystemService(Context.ALARM_SERVICE);
        if (manager == null) throw new IllegalStateException("系统闹钟服务不可用");

        String id = alarm.getString("id");
        long triggerAt = alarm.getLong("triggerAt");
        PendingIntent pending = alarmPendingIntent(context, id);
        boolean canUseExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                || manager.canScheduleExactAlarms();
        if (canUseExact) {
            try {
                manager.setExactAndAllowWhileIdle(
                        AlarmManager.RTC_WAKEUP, triggerAt, pending);
                return true;
            } catch (SecurityException ignored) {
                // Fall through to the inexact idle-aware alarm.
            }
        }
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending);
        return false;
    }

    static synchronized JSONObject setAlarm(Context context, JSONObject options)
            throws Exception {
        JSONObject input = options == null ? new JSONObject() : options;
        long triggerAt = input.optLong("triggerAt", 0L);
        if (triggerAt <= System.currentTimeMillis() + 500L) {
            throw new IllegalArgumentException("提醒时间必须晚于当前时间");
        }

        String content = input.optString("content", "").trim();
        if (content.isEmpty()) content = DEFAULT_CONTENT;
        if (content.length() > MAX_CONTENT_LENGTH) {
            content = content.substring(0, MAX_CONTENT_LENGTH);
        }
        String id = input.optString("id", "").trim();
        if (id.isEmpty()) id = "alarm-" + UUID.randomUUID().toString();

        long calendarId = input.optLong("calendarId", 0L);
        long calendarEventId = 0L;
        if (calendarId > 0L) {
            JSONObject created = NoteNativeSystemCalendar.createReminder(
                    context, calendarId, content, triggerAt);
            calendarEventId = created.optLong("eventId", 0L);
        }

        JSONObject alarm = new JSONObject();
        alarm.put("id", id);
        alarm.put("content", content);
        alarm.put("triggerAt", triggerAt);
        alarm.put("createdAt", System.currentTimeMillis());
        if (calendarEventId > 0L) {
            alarm.put("calendarId", calendarId);
            alarm.put("calendarEventId", calendarEventId);
        }

        JSONArray alarms = readAlarms(context);
        JSONArray next = new JSONArray();
        boolean replaced = false;
        for (int index = 0; index < alarms.length(); index += 1) {
            JSONObject item = alarms.optJSONObject(index);
            if (item == null) continue;
            if (id.equals(item.optString("id"))) {
                long previousEventId = item.optLong("calendarEventId", 0L);
                if (previousEventId > 0L && previousEventId != calendarEventId) {
                    NoteNativeSystemCalendar.deleteReminder(context, previousEventId);
                }
                next.put(alarm);
                replaced = true;
            } else {
                next.put(item);
            }
        }
        if (!replaced) next.put(alarm);

        cancelPendingIntent(context, id);
        boolean exact;
        try {
            exact = schedule(context, alarm);
            writeAlarms(context, next);
        } catch (Exception error) {
            if (calendarEventId > 0L) {
                NoteNativeSystemCalendar.deleteReminder(context, calendarEventId);
            }
            throw error;
        }
        syncKeeper(context);

        JSONObject result = new JSONObject(alarm.toString());
        result.put("exact", exact);
        return result;
    }

    static synchronized JSONArray listAlarms(Context context) throws JSONException {
        JSONArray all = readAlarms(context);
        long now = System.currentTimeMillis();
        ArrayList<JSONObject> upcoming = new ArrayList<>();
        for (int index = 0; index < all.length(); index += 1) {
            JSONObject item = all.optJSONObject(index);
            if (item != null && item.optLong("triggerAt", 0L) > now) {
                upcoming.add(item);
            }
        }
        Collections.sort(upcoming, new Comparator<JSONObject>() {
            @Override
            public int compare(JSONObject left, JSONObject right) {
                return Long.compare(
                        left.optLong("triggerAt", 0L),
                        right.optLong("triggerAt", 0L));
            }
        });
        JSONArray result = new JSONArray();
        for (JSONObject alarm : upcoming) result.put(alarm);
        return result;
    }

    static synchronized JSONObject cancelAlarm(Context context, String id)
            throws JSONException {
        JSONArray alarms = readAlarms(context);
        JSONArray next = new JSONArray();
        boolean cancelled = false;
        long calendarEventId = 0L;
        for (int index = 0; index < alarms.length(); index += 1) {
            JSONObject item = alarms.optJSONObject(index);
            if (item == null) continue;
            if (id.equals(item.optString("id"))) {
                cancelled = true;
                calendarEventId = item.optLong("calendarEventId", 0L);
            } else {
                next.put(item);
            }
        }
        boolean calendarDeleted = true;
        if (cancelled) {
            writeAlarms(context, next);
            cancelPendingIntent(context, id);
            if (calendarEventId > 0L) {
                calendarDeleted = NoteNativeSystemCalendar.deleteReminder(
                        context, calendarEventId);
            }
            NotificationManager manager = (NotificationManager) context
                    .getApplicationContext()
                    .getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) manager.cancel(notificationId(id));
            syncKeeper(context);
        }
        JSONObject result = new JSONObject();
        result.put("cancelled", cancelled);
        result.put("calendarDeleted", calendarDeleted);
        return result;
    }

    static JSONObject getStatus(Context context) throws JSONException {
        JSONObject result = new JSONObject();
        boolean notificationsGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                || context.checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                == PackageManager.PERMISSION_GRANTED;
        AlarmManager manager = (AlarmManager) context.getApplicationContext()
                .getSystemService(Context.ALARM_SERVICE);
        boolean exactAlarmAllowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                || (manager != null && manager.canScheduleExactAlarms());
        result.put("notificationsGranted", notificationsGranted);
        result.put("exactAlarmAllowed", exactAlarmAllowed);
        result.put("sdk", Build.VERSION.SDK_INT);
        return result;
    }

    static synchronized void restoreAll(Context context) {
        JSONArray alarms = readAlarms(context);
        JSONArray kept = new JSONArray();
        long now = System.currentTimeMillis();
        for (int index = 0; index < alarms.length(); index += 1) {
            JSONObject alarm = alarms.optJSONObject(index);
            if (alarm == null) continue;
            long triggerAt = alarm.optLong("triggerAt", 0L);
            // Do not drop an alarm that is due while the app is starting or
            // resuming. A small grace window lets AlarmManager deliver it now,
            // instead of racing with the receiver and losing the reminder.
            if (triggerAt <= now - RESTORE_GRACE_MS) continue;
            try {
                schedule(context, alarm);
                kept.put(alarm);
            } catch (Exception ignored) {
                // Keep the alarm so a later boot/update can retry it.
                if (triggerAt > now) kept.put(alarm);
            }
        }
        writeAlarms(context, kept);
        syncKeeper(context);
    }

    static synchronized int countUpcoming(Context context) {
        JSONArray alarms = readAlarms(context);
        long now = System.currentTimeMillis();
        int count = 0;
        for (int index = 0; index < alarms.length(); index += 1) {
            JSONObject alarm = alarms.optJSONObject(index);
            if (alarm != null && alarm.optLong("triggerAt", 0L) > now) count += 1;
        }
        return count;
    }

    /**
     * Keeps a low-importance foreground service alive while there are pending
     * alarms. Some OEM launchers treat swiping a task from Recents as a
     * force-stop, which cancels AlarmManager entries. A non-sticky-to-task
     * foreground service keeps the app process alive across that gesture.
     */
    private static void syncKeeper(Context context) {
        Intent intent = new Intent(context.getApplicationContext(),
                NoteNativeAlarmService.class);
        try {
            if (countUpcoming(context) > 0) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.getApplicationContext().startForegroundService(intent);
                } else {
                    context.getApplicationContext().startService(intent);
                }
            } else {
                context.getApplicationContext().stopService(intent);
            }
        } catch (RuntimeException ignored) {
            // Alarms remain scheduled even if a keeper start is restricted.
        }
    }

    static synchronized void deliver(Context context, Intent intent) {
        if (intent == null) return;
        String id = intent.getStringExtra(EXTRA_ALARM_ID);
        if (id == null || id.isEmpty()) return;

        JSONArray alarms = readAlarms(context);
        JSONArray remaining = new JSONArray();
        JSONObject delivered = null;
        for (int index = 0; index < alarms.length(); index += 1) {
            JSONObject item = alarms.optJSONObject(index);
            if (item == null) continue;
            if (id.equals(item.optString("id"))) {
                delivered = item;
            } else {
                remaining.put(item);
            }
        }
        if (delivered == null) return;
        if (delivered.optLong("triggerAt", 0L) > System.currentTimeMillis() + 5000L) {
            return;
        }
        writeAlarms(context, remaining);
        long calendarEventId = delivered.optLong("calendarEventId", 0L);
        if (!NoteNativeSystemCalendar.reminderExists(context, calendarEventId)) {
            showNotification(
                    context,
                    id,
                    delivered.optString("content", DEFAULT_CONTENT));
        }
        syncKeeper(context);
    }

    private static void ensureNotificationChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) context
                .getApplicationContext()
                .getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return;

        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "日历闹钟",
                NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("日历中设置的提醒");
        channel.enableVibration(true);
        Uri sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (sound == null) {
            sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        }
        if (sound != null) {
            AudioAttributes attributes = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
            channel.setSound(sound, attributes);
        }
        manager.createNotificationChannel(channel);
    }

    private static void showNotification(
            Context context, String id, String content) {
        Context appContext = context.getApplicationContext();
        ensureNotificationChannel(appContext);
        NotificationManager manager = (NotificationManager) appContext
                .getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        Intent launchIntent = appContext.getPackageManager()
                .getLaunchIntentForPackage(appContext.getPackageName());
        PendingIntent contentIntent = null;
        if (launchIntent != null) {
            launchIntent.addFlags(
                    Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            contentIntent = PendingIntent.getActivity(
                    appContext,
                    notificationId(id),
                    launchIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        }

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(appContext, CHANNEL_ID)
                : new Notification.Builder(appContext);
        builder.setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("日历闹钟")
                .setContentText(content)
                .setStyle(new Notification.BigTextStyle().bigText(content))
                .setCategory(Notification.CATEGORY_ALARM)
                .setPriority(Notification.PRIORITY_HIGH)
                .setDefaults(Notification.DEFAULT_ALL)
                .setAutoCancel(true)
                .setWhen(System.currentTimeMillis())
                .setShowWhen(true)
                .setVisibility(Notification.VISIBILITY_PUBLIC);
        if (contentIntent != null) builder.setContentIntent(contentIntent);
        manager.notify(notificationId(id), builder.build());
    }
}
