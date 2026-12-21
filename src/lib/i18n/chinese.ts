export function chineseLocale(language: string) {
  const tag = language.replaceAll('_', '-');
  if (!/^(zh|yue)(-|$)/i.test(tag)) return;
  try {
    return new Intl.Locale(tag).maximize().script === 'Hant' ? 'zh-TW' : 'zh';
  } catch {
    return /^(zh-(hant|tw|hk|mo)|yue)(-|$)/i.test(tag) ? 'zh-TW' : 'zh';
  }
}
