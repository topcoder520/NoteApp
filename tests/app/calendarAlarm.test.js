import { describe, expect, it } from 'vitest';
import {
  combineAlarmDateTime,
  formatAlarmDate,
  formatAlarmTime,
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
});
