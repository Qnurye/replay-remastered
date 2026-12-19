import { t, type Locale } from './i18n';
import { SITE_ORIGIN } from './season';

const escapeText = (text: string) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

function fold(line: string) {
  const encoder = new TextEncoder();
  let bytes = 0;
  let result = '';
  for (const char of line) {
    const n = encoder.encode(char).length;
    if (bytes + n > 75) {
      result += '\r\n ';
      bytes = 1;
    }
    result += char;
    bytes += n;
  }
  return result;
}

export function calendarReminder(locale: Locale, now = new Date()) {
  const title = escapeText(t('reminder.title', undefined, locale));
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Replay Rewritten//Annual Reminder//EN',
    'BEGIN:VEVENT',
    'UID:replay-2027@replay.qnury.es',
    `DTSTAMP:${stamp}`,
    'DTSTART:20271201T090000',
    'DTEND:20271201T091500',
    `SUMMARY:${title}`,
    `DESCRIPTION:${SITE_ORIGIN}/`,
    `URL:${SITE_ORIGIN}/`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'TRIGGER:PT0S',
    'ACTION:DISPLAY',
    `DESCRIPTION:${title}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].map(fold).join('\r\n');
}
