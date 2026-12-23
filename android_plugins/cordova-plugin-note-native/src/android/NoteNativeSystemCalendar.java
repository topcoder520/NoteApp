package com.github.topcoder520.notenative;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.TimeZone;

/**
 * Mirrors calendar alarms into the system calendar provider. The calendar
 * owns the reminder, so it still fires after NoteApp is swiped away or
 * force-stopped.
 */
final class NoteNativeSystemCalendar {
    private static final long EVENT_DURATION_MS = 5L * 60L * 1000L;

    private NoteNativeSystemCalendar() {}

    static boolean hasPermissions(Context context) {
        return context.checkSelfPermission(Manifest.permission.READ_CALENDAR)
                == PackageManager.PERMISSION_GRANTED
                && context.checkSelfPermission(Manifest.permission.WRITE_CALENDAR)
                == PackageManager.PERMISSION_GRANTED;
    }

    static JSONArray listWritableCalendars(Context context) throws JSONException {
        if (!hasPermissions(context)) {
            throw new SecurityException("CALENDAR_PERMISSION_REQUIRED");
        }
        JSONArray result = new JSONArray();
        ContentResolver resolver = context.getContentResolver();
        String[] projection = new String[] {
                CalendarContract.Calendars._ID,
                CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
                CalendarContract.Calendars.ACCOUNT_NAME,
                CalendarContract.Calendars.ACCOUNT_TYPE,
                CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL,
                CalendarContract.Calendars.CALENDAR_COLOR,
        };
        String selection = CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL
                + " >= " + CalendarContract.Calendars.CAL_ACCESS_EDITOR;
        try (Cursor cursor = resolver.query(
                CalendarContract.Calendars.CONTENT_URI,
                projection,
                selection,
                null,
                CalendarContract.Calendars._ID + " ASC")) {
            if (cursor == null) return result;
            String displayIndex = CalendarContract.Calendars.CALENDAR_DISPLAY_NAME;
            String accountNameIndex = CalendarContract.Calendars.ACCOUNT_NAME;
            String accountTypeIndex = CalendarContract.Calendars.ACCOUNT_TYPE;
            String colorIndex = CalendarContract.Calendars.CALENDAR_COLOR;
            while (cursor.moveToNext()) {
                JSONObject item = new JSONObject();
                item.put("id", cursor.getLong(0));
                item.put("displayName", cursor.getString(cursor.getColumnIndexOrThrow(displayIndex)));
                item.put("accountName", cursor.getString(cursor.getColumnIndexOrThrow(accountNameIndex)));
                item.put("accountType", cursor.getString(cursor.getColumnIndexOrThrow(accountTypeIndex)));
                item.put("color", cursor.getInt(cursor.getColumnIndexOrThrow(colorIndex)));
                result.put(item);
            }
        }
        return result;
    }

    static JSONObject createReminder(
            Context context, long calendarId, String title, long triggerAt) throws Exception {
        if (!hasPermissions(context)) {
            throw new SecurityException("CALENDAR_PERMISSION_REQUIRED");
        }
        ContentResolver resolver = context.getContentResolver();
        ContentValues event = new ContentValues();
        event.put(CalendarContract.Events.CALENDAR_ID, calendarId);
        event.put(CalendarContract.Events.TITLE, title);
        event.put(CalendarContract.Events.DESCRIPTION, "NoteApp 日历闹钟");
        event.put(CalendarContract.Events.DTSTART, triggerAt);
        event.put(CalendarContract.Events.DTEND, triggerAt + EVENT_DURATION_MS);
        event.put(CalendarContract.Events.EVENT_TIMEZONE, TimeZone.getDefault().getID());
        event.put(CalendarContract.Events.EVENT_END_TIMEZONE, TimeZone.getDefault().getID());
        event.put(CalendarContract.Events.HAS_ALARM, 1);

        Uri eventUri = resolver.insert(CalendarContract.Events.CONTENT_URI, event);
        if (eventUri == null) throw new IOException("无法写入系统日历");
        long eventId = ContentUris.parseId(eventUri);
        try {
            ContentValues reminder = new ContentValues();
            reminder.put(CalendarContract.Reminders.EVENT_ID, eventId);
            reminder.put(CalendarContract.Reminders.MINUTES, 0);
            reminder.put(CalendarContract.Reminders.METHOD,
                    CalendarContract.Reminders.METHOD_ALERT);
            Uri reminderUri = resolver.insert(
                    CalendarContract.Reminders.CONTENT_URI, reminder);
            if (reminderUri == null) throw new IOException("无法写入系统日历提醒");
            JSONObject result = new JSONObject();
            result.put("eventId", eventId);
            result.put("calendarId", calendarId);
            return result;
        } catch (Exception error) {
            try {
                resolver.delete(eventUri, null, null);
            } catch (Exception ignored) {
                // The original failure is the useful one.
            }
            throw error;
        }
    }

    /**
     * Returns true when the reminder is still owned by the system calendar.
     * False means NoteApp's own notification should be used as a fallback.
     */
    static boolean reminderExists(Context context, long eventId) {
        if (eventId <= 0 || !hasPermissions(context)) return false;
        try (Cursor cursor = context.getContentResolver().query(
                CalendarContract.Reminders.CONTENT_URI,
                new String[] {CalendarContract.Reminders._ID},
                CalendarContract.Reminders.EVENT_ID + "=?",
                new String[] {String.valueOf(eventId)},
                null)) {
            return cursor != null && cursor.moveToFirst();
        } catch (Exception error) {
            return false;
        }
    }

    /**
     * Returns false only when the provider rejected the delete (for example,
     * calendar permission was revoked). A missing event counts as deleted.
     */
    static boolean deleteReminder(Context context, long eventId) {
        if (eventId <= 0) return true;
        try {
            context.getContentResolver().delete(
                    ContentUris.withAppendedId(
                            CalendarContract.Events.CONTENT_URI, eventId),
                    null,
                    null);
            return true;
        } catch (Exception error) {
            return false;
        }
    }
}
