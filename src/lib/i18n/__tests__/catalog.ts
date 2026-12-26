import { loadReportMessages } from '../index';
import { LOCALE_LIST, STARTUP_MESSAGES, type Locale, type MessageKey } from '../messages';

export const MESSAGES = Object.fromEntries(await Promise.all(LOCALE_LIST.map(async ({ value }) => [
  value, { ...STARTUP_MESSAGES[value], ...await loadReportMessages(value) },
]))) as Record<Locale, Record<MessageKey, string>>;
