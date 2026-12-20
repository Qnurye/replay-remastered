import { expect, it } from 'vitest';
import { searchStorefront } from '../api/apple-search';

it.each([
  ['en-US', 'Asia/Shanghai', 'cn'],
  ['en-US', 'Asia/Urumqi', 'cn'],
  ['zh-CN', 'UTC', 'cn'],
  ['zh-Hant', 'Asia/Taipei', 'tw'],
  ['zh-HK', 'Asia/Hong_Kong', 'hk'],
  ['en-GB', 'Europe/London', 'gb'],
  ['ja', 'Asia/Tokyo', 'jp'],
  ['es-419', 'UTC', 'us'],
])('chooses a two-letter Apple Music search path for %s in %s', (locale, zone, expected) => {
  expect(searchStorefront(locale, zone)).toBe(expected);
});
