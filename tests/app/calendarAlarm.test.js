import { describe, expect, it } from 'vitest';
import {
  alarmDateKey,
  alarmDayHeading,
  combineAlarmDateTime,
  formatAlarmDate,
  formatAlarmTime,
  groupAlarmsByDate,
  nextAlarmDefaults,
  validateCalendarAlarm,
} from '../../src/app/calendarAlarm.js';

describe('calendar alarm validation and formatting', () => {
  it('combines local date/time values and rejects invalid or past times', () => {
    const now = new Date(2026, 11, 23, 10, 0, 0, 0).getTime();
    const triggerAt = new Date(2026, 11, 23, 10, 30, 0, 0).getTime();

    expect(combineAlarmDateTime('2026-12-23', '10:30')).toBe(triggerAt);
    expect(combineAlarmDateTime('2026-02-30', '10:30')).toBeNull();
    expect(combineAlarmDateTime('', '10:30')).toBeNull();
    expect(validateCalendarAlarm({
      date: '2026-12-23',
      time: '10:30',
      content: '',
      now,
    })).toEqual({ ok: true, triggerAt, content: '日历提醒' });
    expect(validateCalendarAlarm({
      date: '2026-12-23',
      time: '10:00',
      now,
    })).toMatchObject({ ok: false });
    expect(validateCalendarAlarm({
      date: '2026-12-23',
      time: '10:30',
      content: 'a'.repeat(100),
      now,
    }).content).toHaveLength(60);
  });

  it('computes next-round defaults and formats the display values', () => {
    const now = new Date(2026, 11, 23, 23, 58, 30, 0).getTime();
    expect(nextAlarmDefaults(now)).toEqual({
      date: '2026-12-24',
      time: '00:03',
    });
    const timestamp = new Date(2026, 11, 23, 10, 5, 0, 0).getTime();
    expect(formatAlarmDate(timestamp)).toBe('2026年12月23日 周三');
    expect(formatAlarmTime(timestamp)).toBe('10:05');
    expect(formatAlarmDate('bad')).toBe('');
  });

  it('groups future alarms by local date in time order', () => {
    const now = new Date(2026, 11, 23, 12, 0, 0, 0).getTime();
    const tomorrow = new Date(2026, 11, 24, 9, 30, 0, 0).getTime();
    const afterTomorrow = new Date(2026, 11, 25, 18, 0, 0, 0).getTime();
    const laterTomorrow = new Date(2026, 11, 24, 20, 0, 0, 0).getTime();
    const groups = groupAlarmsByDate([
      { id: 'after', triggerAt: afterTomorrow },
      { id: 'later', triggerAt: laterTomorrow },
      { id: 'missed', triggerAt: now - 1 },
      { id: 'tomorrow', triggerAt: tomorrow },
    ], now);

    expect(alarmDateKey(tomorrow)).toBe('2026-12-24');
    expect(groups.get('2026-12-24').map((alarm) => alarm.id)).toEqual(['tomorrow', 'later']);
    expect(groups.get('2026-12-25').map((alarm) => alarm.id)).toEqual(['after']);
    expect(groups.has('2026-12-23')).toBe(false);
  });

  it('labels an alarm group with the selected date', () => {
    const now = new Date(2026, 11, 23, 15, 0, 0, 0);
    expect(alarmDayHeading(2026, 12, 23, now)).toBe('当天闹钟');
    expect(alarmDayHeading(2026, 12, 24, now)).toBe('12月24日闹钟');
    expect(alarmDayHeading(2027, 1, 1, now)).toBe('2027年1月1日闹钟');
  });
});
