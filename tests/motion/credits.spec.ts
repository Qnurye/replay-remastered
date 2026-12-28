import type { Page } from '@playwright/test';
import { REPORT_YEAR } from '../../src/lib/season';
import { importOfflineHistory } from './apple';
import { action, continueFromNotice, enter, expect, test, turn } from './report';

const performerCount = 7;
const trackCount = 130;
const albumCount = 12;

async function openCredits(page: Page) {
  const slide = page.locator('.slide-frame');
  for (let screen = 2; await slide.getAttribute('data-slide') !== 'composers'; screen++) await turn(page, screen);
  await expect(page.locator('.switch button[value=credit]')).toHaveAttribute('aria-pressed', 'true');
}

const countIn = async (page: Page, control: 'credit-tracks' | 'credit-performers') =>
  Number((await action(page, control).textContent())!.match(/\d+/)![0]);

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('the selected composer is named on the card while its row keeps the albums and a way to close them', async ({ page }) => {
  await enter(page, 'classical');
  await openCredits(page);
  const card = page.locator('.credit-label');
  const rows = action(page, 'credit-select');
  const names = await rows.locator('.name').allTextContents();
  for (const index of [0, 2]) {
    if (index) await rows.nth(index).click();
    await expect(card).toHaveText(names[index]);
    await expect(rows.nth(index)).toHaveAttribute('aria-expanded', 'true');
    await expect(rows.nth(index)).toHaveAccessibleName(new RegExp(names[index]));
    await expect(rows.nth(index).locator('.name')).toHaveCSS('opacity', '0');
    await expect(rows.nth(index).locator('.count')).toHaveCSS('opacity', '0');
    await expect(rows.nth(index ? 0 : 2).locator('.name')).toHaveCSS('opacity', '1');
    const albums = page.locator('.roster .glass-row').nth(index).locator('.albums li');
    await expect(albums.first()).toBeInViewport();
    const caret = (await rows.nth(index).locator('.stat-caret').boundingBox())!;
    const cover = (await albums.first().locator('img').boundingBox())!;
    expect(cover.x + cover.width).toBeLessThan(caret.x);
    expect(Math.abs(cover.y + cover.height / 2 - caret.y - caret.height / 2)).toBeLessThan(4);
  }
  await rows.nth(2).click();
  await expect(rows.nth(2)).toHaveAttribute('aria-expanded', 'false');
  await expect(rows.nth(2).locator('.name')).toHaveCSS('opacity', '1');
  await expect(card).toHaveText(names[2]);
  await rows.nth(2).click();
  await page.locator('.switch button[value=performers]').click();
  await expect(rows.nth(2)).toHaveAttribute('aria-expanded', 'true');
  await expect(rows.nth(2).locator('.name')).toHaveCSS('opacity', '1');
  await expect(rows.nth(2).locator('.count')).toHaveCSS('opacity', '1');
});

test('expanding performers and works keeps both labels at their original contrast', async ({ page }) => {
  await enter(page, 'classical');
  await openCredits(page);
  for (const name of ['credit-performers', 'credit-tracks'] as const) {
    const control = action(page, name);
    const color = await control.evaluate(node => getComputedStyle(node).color);
    await control.click();
    await expect(control).toHaveAttribute('aria-expanded', 'true');
    await expect(control).toHaveCSS('color', color);
    await control.click();
    await expect(control).toHaveAttribute('aria-expanded', 'false');
    await expect(control).toHaveCSS('color', color);
  }
});

test('tracks continue the card above the tabs and follow the chosen composer', async ({ page }) => {
  await enter(page, 'classical');
  await openCredits(page);
  await action(page, 'credit-tracks').click();
  const plate = page.locator('.plate');
  const drawer = plate.locator('.detail-drawer');
  const tracks = drawer.locator('.glass-row');
  for (const index of [0, 1]) {
    if (index) await action(page, 'credit-select').nth(index).click();
    await expect(tracks).toHaveCount(await countIn(page, 'credit-tracks'));
    for (const rank of await drawer.locator('.rank').allTextContents()) expect(rank).toMatch(/^第 [1-9]\d* 名$/);
  }
  await expect(drawer).not.toContainText(/曲目|#/);
  await expect(drawer.locator('.external')).toHaveCount(0);
  const [face, list, whole, tabs] = await Promise.all(
    [plate.locator('.liner'), drawer, plate, page.locator('.switch')].map(async part => (await part.boundingBox())!),
  );
  expect(Math.abs(list.y - face.y - face.height)).toBeLessThan(1);
  expect(Math.abs(list.y + list.height - whole.y - whole.height)).toBeLessThan(1);
  expect(tabs.y).toBeGreaterThan(whole.y + whole.height);
});

test('a multi-year import lists every track, performer and album without inventing a rank', async ({ page }) => {
  await page.goto('/');
  await importOfflineHistory(page, [
    'Date Played,Track Identifier,Track Description,Composer,Album Name,Play Count,Track Duration Milliseconds',
    ...Array.from({ length: trackCount }, (_, index) => [
      `${index < 105 ? REPORT_YEAR : REPORT_YEAR - 1}0101`, 1000 + index, `Performer ${index % performerCount} - Piece ${index}`, 'Prolific Writer',
      `Album ${index % albumCount}`, 200 - index, 180000,
    ].join(',')),
    ...['Second', 'Third', 'Fourth'].map((name, index) =>
      `${REPORT_YEAR}0201,${2000 + index},Guest - ${name} Song,${name} Writer,${name} Album,1,180000`),
    `${REPORT_YEAR - 1}0201,2099,Guest - Unknown,,B Side,1,180000`,
  ].join('\n'));
  await continueFromNotice(page);
  await openCredits(page);
  await expect(page.locator('.credit-line')).toHaveText(/由\s*7 组演奏者\s*演绎的\s*130 首作品/);

  const drawer = page.locator('.detail-drawer');
  await action(page, 'credit-tracks').click();
  await expect(drawer.locator('.glass-row')).toHaveCount(trackCount);
  await expect(drawer.locator('.name').last()).toHaveText('Piece 129');
  expect(new Set(await drawer.locator('.name').allTextContents()).size).toBe(trackCount);
  expect(new Set(await drawer.locator('.rank').allTextContents())).toEqual(new Set(['']));
  await drawer.locator('.glass-row').last().scrollIntoViewIfNeeded();
  await expect(drawer.locator('.glass-row').last()).toBeInViewport();

  await action(page, 'credit-performers').click();
  const performers = drawer.locator('[data-action="artist-select"]');
  await expect(performers).toHaveCount(performerCount);
  const second = performers.nth(1);
  const total = Number((await second.locator('.count').textContent())!.match(/\d+/)![0]);
  await second.click();
  await expect(second).toHaveAttribute('aria-expanded', 'true');
  const pieces = drawer.locator('.below .list-expansion:not([inert]) .glass-row');
  await expect(pieces).toHaveCount(total);
  await expect(drawer.locator('.below .list-expansion[inert] .glass-row')).toHaveCount(0);
  await second.click();
  await expect(second).toHaveAttribute('aria-expanded', 'false');

  const albums = page.locator('.roster .albums').first();
  await expect(albums.locator('li')).toHaveCount(new Set(
    Array.from({ length: trackCount }, (_, index) => `${index % albumCount} ${index % performerCount}`)).size);
  await albums.scrollIntoViewIfNeeded();
  await expect(albums.locator('li').last()).not.toBeInViewport();
  await albums.focus();
  await page.keyboard.press('End');
  await expect(albums).toBeFocused();
  await expect(albums.locator('li').last()).toBeInViewport();

  await action(page, 'credit-select').nth(1).click();
  await expect(page.locator('.credit-line')).toHaveText(/由\s*1 组演奏者\s*演绎的\s*1 首作品/);
  await expect(performers).toHaveCount(1);
  await expect(performers).toHaveAttribute('aria-expanded', 'false');
  await action(page, 'menu-open').click();
  await page.locator('[data-screen="menu"] [data-action="facts-open"]').click();
  await expect(page.locator('[data-screen="facts"] .summary')).toContainText(/134\s首.*133\s首有作曲署名/);
});

test('arrow keys stay in the open track list and titles carry the Apple Music link', async ({ page }) => {
  await enter(page, 'classical');
  await openCredits(page);
  await action(page, 'credit-performers').click();
  const performer = action(page, 'artist-select').first();
  await performer.click();
  const links = page.locator('.detail-drawer .below [data-action="song-link"]');
  expect(await links.count()).toBeGreaterThan(2);
  for (const link of await links.all()) await expect(link).toHaveAttribute('href', /^https:\/\/music\.apple\.com\//);
  await expect(page.locator('.detail-drawer :is(a, button) :is(a, button)')).toHaveCount(0);
  await links.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(links.nth(1)).toBeFocused();
  await page.keyboard.press('End');
  await expect(links.last()).toBeFocused();
});
