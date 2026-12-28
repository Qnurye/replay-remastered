import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { APP_EDITION, APP_NAME, APP_TITLE, isChristmasSeason, SITE_ORIGIN } from '../season';

const page = readFileSync('index.html', 'utf8');

it('renders the current season before the app bundle loads', () => {
  expect(page).toContain(`<strong>${APP_NAME}</strong> <span>${APP_EDITION}</span>`);
});

it('offers the Christmas toggle from December 20 through December 31 in local time', () => {
  expect(isChristmasSeason(new Date(2026, 11, 19, 23, 59), '')).toBe(false);
  expect(isChristmasSeason(new Date(2026, 11, 20), '')).toBe(true);
  expect(isChristmasSeason(new Date(2026, 11, 31, 23, 59), '')).toBe(true);
  expect(isChristmasSeason(new Date(2027, 0, 1), '')).toBe(false);
  expect(isChristmasSeason(new Date(2027, 10, 25), '')).toBe(false);
  expect(isChristmasSeason(new Date(2027, 11, 25), '')).toBe(true);
});

it('allows a Christmas preview outside December only for the requested theme', () => {
  const date = new Date(2027, 0, 1);
  expect(isChristmasSeason(date, '?theme=christmas')).toBe(true);
  expect(isChristmasSeason(date, '?utm_source=christmas')).toBe(false);
});

function dimensions(path: string) {
  const data = readFileSync('public' + path);
  expect(data.subarray(1, 4).toString()).toBe('PNG');
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}

it('points both social cards to the real, full-size production image', () => {
  const version = createHash('sha256').update(readFileSync('public/og.png')).digest('hex').slice(0, 8);
  const url = SITE_ORIGIN + '/og.png?v=' + version;
  expect(page).toContain(`property="og:title" content="${APP_TITLE}"`);
  expect(page).toContain(`name="twitter:title" content="${APP_TITLE}"`);
  const [width, height] = dimensions('/og.png');
  expect([width, height]).toEqual([1200, 630]);
  expect(page).toContain(`property="og:image" content="${url}"`);
  expect(page).toContain(`property="og:image:width" content="${width}"`);
  expect(page).toContain(`property="og:image:height" content="${height}"`);
  expect(page).toContain(`name="twitter:image" content="${url}"`);
  expect(page).toContain('name="twitter:card" content="summary_large_image"');
});

it('ships installable icons at the sizes the browser requests', () => {
  const { icons } = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
  expect(icons).toHaveLength(2);
  for (const icon of icons) {
    expect(icon.type).toBe('image/png');
    expect(dimensions(icon.src).join('x')).toBe(icon.sizes);
  }
  expect(dimensions('/apple-touch-icon.png')).toEqual([180, 180]);
  expect(dimensions('/favicon.png')).toEqual([32, 32]);
});
