package com.github.topcoder520.notenative;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;

/**
 * A minimal, low-importance foreground keeper while calendar alarms are
 * pending. It does not do any work itself; it only keeps the process alive so
 * OEM task-swipe gestures cannot clear the scheduled AlarmManager entries.
 */
public final class NoteNativeAlarmService extends Service {
    private static final String CHANNEL_ID = "note_native_calendar_alarm_keeper";
    private static final int NOTIFICATION_ID = 9000;

    @Override
    public void onCreate() {
        super.onCreate();
        ensureChannel(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        int count = NoteNativeCalendarAlarms.countUpcoming(this);
        try {
            startForeground(NOTIFICATION_ID, buildNotification(this, count));
        } catch (RuntimeException ignored) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (count == 0) {
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        stopForeground(true);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) context
                .getApplicationContext()
                .getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null
                || manager.getNotificationChannel(CHANNEL_ID) != null) return;

        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "日历闹钟后台服务",
                NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("有日历闹钟等待提醒时保持调度");
        channel.setSound(null, null);
        channel.enableVibration(false);
        manager.createNotificationChannel(channel);
    }

    private static Notification buildNotification(Context context, int count) {
        Intent launchIntent = context.getPackageManager()
                .getLaunchIntentForPackage(context.getPackageName());
        PendingIntent contentIntent = null;
        if (launchIntent != null) {
            launchIntent.addFlags(
                    Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            contentIntent = PendingIntent.getActivity(
                    context,
                    NOTIFICATION_ID,
                    launchIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        }

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(context, CHANNEL_ID)
                : new Notification.Builder(context);
        builder.setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("日历闹钟")
                .setContentText(count > 0
                        ? "有 " + count + " 个闹钟待提醒"
                        : "正在关闭后台提醒")
                .setOngoing(true)
                .setShowWhen(false)
                .setCategory(Notification.CATEGORY_SERVICE)
                .setPriority(Notification.PRIORITY_LOW)
                .setVisibility(Notification.VISIBILITY_PUBLIC);
        if (contentIntent != null) builder.setContentIntent(contentIntent);
        return builder.build();
    }
}
