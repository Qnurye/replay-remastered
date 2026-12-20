export function searchStorefront(locale: string, timeZone: string) {
  if (timeZone === 'Asia/Shanghai' || timeZone === 'Asia/Urumqi') return 'cn';
  const region = new Intl.Locale(locale).maximize().region;
  return region && /^[A-Z]{2}$/.test(region) ? region.toLowerCase() : 'us';
}

const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions();
const storefront = searchStorefront(locale, timeZone);

export function appleSearchUrl(query: string) {
  return `https://music.apple.com/${storefront}/search?term=${encodeURIComponent(query)}`;
}
