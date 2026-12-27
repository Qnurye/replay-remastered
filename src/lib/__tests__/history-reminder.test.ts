import { afterEach, expect, it, vi } from 'vitest';
import { downloadReminder, reminderCalendar, reminderTime } from '../history-reminder';
import { LOCALE_LIST } from '../i18n';
import { historyReminder } from '../i18n/history-reminder';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const octets = (text: string) => new TextEncoder().encode(text).length;

function parse(calendar: string) {
  const lines = calendar.replace(/\r\n /g, '').split('\r\n');
  expect(lines.pop()).toBe('');
  const open: string[] = [];
  const fields = new Map<string, string>();
  for (const line of lines) {
    const at = line.indexOf(':');
    const name = line.slice(0, at);
    const value = line.slice(at + 1);
    if (name === 'BEGIN') open.push(value);
    else if (name === 'END') expect(open.pop()).toBe(value);
    else {
      const path = [...open, name].join('.');
      expect(fields.has(path), path).toBe(false);
      fields.set(path, value);
    }
  }
  expect(open).toEqual([]);
  return (path: string) => fields.get('VCALENDAR.' + path);
}

const unescape = (text = '') => text.replace(/\\([\\;,n])/g, (_, mark: string) => mark === 'n' ? '\n' : mark);

it.each([
  ['a new year', 'Asia/Shanghai', '2026-12-25T00:30:00+08:00', '20270101', '20261224T163000Z', 0],
  ['spring forward', 'America/New_York', '2026-03-03T23:30:00-05:00', '20260310', '20260304T043000Z', -60],
  ['fall back', 'America/New_York', '2026-10-28T00:15:00-04:00', '20261104', '20261028T041500Z', 60],
  ['a leap day', 'Europe/Paris', '2028-02-22T12:00:00+01:00', '20280229', '20280222T110000Z', 0],
  ['a southern clock change', 'Australia/Sydney', '2026-09-30T23:59:59+10:00', '20261007', '20260930T135959Z', -60],
])('reminds at 10:00 local time seven calendar days later across %s', (_, zone, start, day, stamp, shift) => {
  vi.stubEnv('TZ', zone);
  const now = new Date(start);
  const reminder = reminderTime(now);
  expect(reminder.getTimezoneOffset() - now.getTimezoneOffset()).toBe(shift);
  expect([reminder.getHours(), reminder.getMinutes(), reminder.getSeconds()]).toEqual([10, 0, 0]);
  const field = parse(reminderCalendar(now, historyReminder.en));
  expect(field('VEVENT.DTSTART')).toBe(day + 'T100000');
  expect(field('VEVENT.DTEND')).toBe(day + 'T101500');
  expect(field('VEVENT.DTSTAMP')).toBe(stamp);
});

it.each(LOCALE_LIST)('writes a complete, folded event with one alarm in $value', ({ value: locale }) => {
  const copy = historyReminder[locale];
  const calendar = reminderCalendar(new Date(2026, 11, 25, 9), copy);
  expect(calendar).not.toMatch(/(?<!\r)\n|\r(?!\n)/);
  for (const line of calendar.split('\r\n')) expect(octets(line), line).toBeLessThanOrEqual(75);
  const field = parse(calendar);
  expect(field('VERSION')).toBe('2.0');
  expect(field('PRODID')).toBeTruthy();
  expect(unescape(field('VEVENT.SUMMARY'))).toBe(copy.eventTitle);
  expect(field('VEVENT.URL')).toBe('https://replay.qnury.es/');
  expect(unescape(field('VEVENT.DESCRIPTION')).split('\n')).toEqual([
    copy.checkApple, 'https://privacy.apple.com', '', copy.returnToReplay, 'https://replay.qnury.es/',
  ]);
  expect(field('VEVENT.VALARM.ACTION')).toBe('DISPLAY');
  expect(field('VEVENT.VALARM.TRIGGER')).toBe('PT0S');
  expect(unescape(field('VEVENT.VALARM.DESCRIPTION'))).toBe(copy.eventTitle);
  for (const [url] of calendar.replace(/\r\n /g, '').matchAll(/https?:[^\s\\]+/g)) expect(url).not.toMatch(/[?#]/);
});

it('escapes reserved characters and folds long Unicode without splitting a character', () => {
  const eventTitle = 'a\\b;c,d\r\ne ' + '音楽🎧é'.repeat(30);
  const calendar = reminderCalendar(new Date(2026, 11, 25), { ...historyReminder.zh, eventTitle });
  expect(calendar).toContain('SUMMARY:a\\\\b\\;c\\,d\\ne ');
  const lines = calendar.split('\r\n');
  for (const line of lines) {
    expect(octets(line)).toBeLessThanOrEqual(75);
    expect(line).not.toMatch(/\p{Surrogate}/u);
  }
  expect(unescape(parse(calendar)('VEVENT.SUMMARY'))).toBe(eventTitle.replace('\r\n', '\n'));
});

it('keeps one identity per reminder day in every language', () => {
  const uid = (now: Date, locale: keyof typeof historyReminder) =>
    parse(reminderCalendar(now, historyReminder[locale]))('VEVENT.UID');
  const first = uid(new Date(2026, 11, 25, 0, 1), 'zh');
  expect(first).toBe('history-reminder-20270101@replay.qnury.es');
  expect(uid(new Date(2026, 11, 25, 23, 59), 'fr')).toBe(first);
  expect(uid(new Date(2026, 11, 26), 'zh')).not.toBe(first);
});

it('hands the calendar file to the browser and keeps it available while the download is confirmed', async () => {
  vi.useFakeTimers();
  const link = { href: '', download: '', click: vi.fn() };
  const createObjectURL = vi.fn((_: Blob) => 'blob:reminder');
  const revokeObjectURL = vi.fn();
  vi.stubGlobal('document', { createElement: () => link });
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
  downloadReminder('BEGIN:VCALENDAR\r\n');
  const [file] = createObjectURL.mock.calls[0];
  expect(file.type).toBe('text/calendar;charset=utf-8');
  expect(await file.text()).toBe('BEGIN:VCALENDAR\r\n');
  expect(link).toMatchObject({ href: 'blob:reminder', download: 'apple-data-reminder.ics' });
  expect(link.click).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(30_000);
  expect(revokeObjectURL).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:reminder');
});
