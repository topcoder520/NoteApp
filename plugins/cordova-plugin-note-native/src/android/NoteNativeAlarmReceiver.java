package com.github.topcoder520.notenative;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class NoteNativeAlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null
                || !NoteNativeCalendarAlarms.ACTION_FIRE.equals(intent.getAction())) {
            return;
        }
        NoteNativeCalendarAlarms.deliver(context, intent);
    }
}
