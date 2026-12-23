function callNative(method, options) {
  return new Promise((resolve, reject) => {
    const native = window.NoteNative;
    if (!native?.[method]) {
      reject(new Error('当前环境不支持日历闹钟'));
      return;
    }
    native[method](options || {}, resolve, (error) => {
      reject(new Error(error?.message || error || '日历闹钟操作失败'));
    });
  });
}

function callNativeWithoutOptions(method) {
  return new Promise((resolve, reject) => {
    const native = window.NoteNative;
    if (!native?.[method]) {
      reject(new Error('当前环境不支持日历闹钟'));
      return;
    }
    native[method](resolve, (error) => {
      reject(new Error(error?.message || error || '日历闹钟操作失败'));
    });
  });
}

export function calendarAlarmSupported() {
  return Boolean(
    window.NoteNative?.setCalendarAlarm
    && window.NoteNative?.listCalendarAlarms
    && window.NoteNative?.cancelCalendarAlarm,
  );
}

export function setCalendarAlarm(options) {
  return callNative('setCalendarAlarm', options);
}

export function listCalendarAlarms() {
  return callNativeWithoutOptions('listCalendarAlarms');
}

export function cancelCalendarAlarm(id) {
  return callNative('cancelCalendarAlarm', { id });
}

export function getCalendarAlarmStatus() {
  return callNativeWithoutOptions('getCalendarAlarmStatus');
}

export function restoreCalendarAlarms() {
  return callNativeWithoutOptions('restoreCalendarAlarms');
}

export function getCalendarReminderCalendars() {
  return callNativeWithoutOptions('getCalendarReminderCalendars');
}

export function openCalendarNotificationSettings() {
  return callNativeWithoutOptions('openCalendarNotificationSettings');
}
