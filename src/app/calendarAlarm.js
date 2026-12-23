export const DEFAULT_CALENDAR_ALARM_CONTENT = '日历提醒';
export const MAX_CALENDAR_ALARM_CONTENT_LENGTH = 60;

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function pad2(value) {
  return String(value).padStart(2, '0');
}

export function toDateInputValue(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
}

export function toTimeInputValue(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  return `${pad2(value.getHours())}:${pad2(value.getMinutes())}`;
}

export function nextAlarmDefaults(now = Date.now(), minutesAhead = 5) {
  const date = new Date(Number(now) + minutesAhead * 60 * 1000);
  date.setSeconds(0, 0);
  return {
    date: toDateInputValue(date),
    time: toTimeInputValue(date),
  };
}

export function combineAlarmDateTime(dateValue, timeValue) {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateValue || ''));
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(String(timeValue || ''));
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const date = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    date.getFullYear() !== year
    || date.getMonth() !== month - 1
    || date.getDate() !== day
    || date.getHours() !== hour
    || date.getMinutes() !== minute
  ) {
    return null;
  }
  return date.getTime();
}

export function validateCalendarAlarm({
  date,
  time,
  content = '',
  now = Date.now(),
} = {}) {
  const triggerAt = combineAlarmDateTime(date, time);
  if (triggerAt == null) return { ok: false, error: '请选择有效的日期和时间' };
  if (triggerAt <= now + 500) return { ok: false, error: '请选择晚于当前时间的日期和时间' };

  let text = String(content || '').trim();
  if (!text) text = DEFAULT_CALENDAR_ALARM_CONTENT;
  if (text.length > MAX_CALENDAR_ALARM_CONTENT_LENGTH) {
    text = text.slice(0, MAX_CALENDAR_ALARM_CONTENT_LENGTH);
  }
  return { ok: true, triggerAt, content: text };
}

export function formatAlarmDate(timestamp) {
  const date = new Date(Number(timestamp));
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${WEEKDAYS[date.getDay()]}`;
}

export function formatAlarmTime(timestamp) {
  const date = new Date(Number(timestamp));
  if (Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function alarmDateKey(timestamp) {
  const date = new Date(Number(timestamp));
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export function groupAlarmsByDate(alarms, now = Date.now()) {
  const groups = new Map();
  for (const alarm of Array.isArray(alarms) ? alarms : []) {
    const triggerAt = Number(alarm?.triggerAt);
    if (!Number.isFinite(triggerAt) || triggerAt <= now) continue;
    const key = alarmDateKey(triggerAt);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(alarm);
  }
  for (const items of groups.values()) {
    items.sort((left, right) => Number(left.triggerAt) - Number(right.triggerAt));
  }
  return groups;
}

export function alarmDayHeading(year, month, day, now = new Date()) {
  const today = now instanceof Date ? now : new Date(now);
  if (
    year === today.getFullYear()
    && month === today.getMonth() + 1
    && day === today.getDate()
  ) {
    return '当天闹钟';
  }
  if (year === today.getFullYear()) return `${month}月${day}日闹钟`;
  return `${year}年${month}月${day}日闹钟`;
}
