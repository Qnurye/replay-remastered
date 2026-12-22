import { i18n } from './store.svelte';
import type { MessageKey } from './index';

export function countLabel(key: MessageKey, params: Record<string, number>): string {
  const text = i18n.t(key, params);
  const value = Object.values(params)[0];
  return i18n.locale === 'en' && value === 1 ? text.replace(/(\w+)s\b/, '$1') : text;
}
