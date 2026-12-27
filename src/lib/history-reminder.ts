import type { HistoryReminderCopy } from './i18n/history-reminder';
import { SITE_ORIGIN } from './season';

export const APPLE_PRIVACY_URL = 'https://privacy.apple.com';
const SITE_URL = `${SITE_ORIGIN}/`;
const REMINDER_DAYS = 7;
const REMINDER_HOUR = 10;
const LINE_OCTETS = 75;
const DOWNLOAD_GRACE_MS = 60_000;

const encoder = new TextEncoder();

export function reminderTime(now: Date) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + REMINDER_DAYS, REMINDER_HOUR);
}

function calendarDay(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(part => String(part).padStart(2, '0'))
    .join('');
}

function escapeText(text: string) {
  return text.replace(/[\\;,]/g, '\\$&').replace(/\r\n|\r|\n/g, '\\n');
}

function foldLine(line: string) {
  let folded = '';
  let octets = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (octets + size > LINE_OCTETS) {
      folded += '\r\n ';
      octets = 1;
    }
    folded += character;
    octets += size;
  }
  return folded + '\r\n';
}

export function reminderCalendar(now: Date, copy: HistoryReminderCopy) {
  const day = calendarDay(reminderTime(now));
  const title = escapeText(copy.eventTitle);
  const notes = [copy.checkApple, APPLE_PRIVACY_URL, '', copy.returnToReplay, SITE_URL].join('\n');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Replay Remastered//History Reminder//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:history-reminder-${day}@${new URL(SITE_URL).host}`,
    `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART:${day}T${REMINDER_HOUR}0000`,
    `DTEND:${day}T${REMINDER_HOUR}1500`,
    `SUMMARY:${title}`,
    `DESCRIPTION:${escapeText(notes)}`,
    `URL:${SITE_URL}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${title}`,
    'TRIGGER:PT0S',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].map(foldLine).join('');
}

export function downloadReminder(calendar: string) {
  const url = URL.createObjectURL(new Blob([calendar], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'apple-data-reminder.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_GRACE_MS);
}
