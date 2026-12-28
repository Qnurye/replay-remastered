import type { Locator, Page } from '@playwright/test';
import { enter, expect, frames, test, turn } from './report';

const clock = (page: Page) => {
  const slide = page.locator('.slide-frame:not([inert])');
  return {
    slide,
    dial: slide.locator('.dial'),
    start: slide.getByRole('combobox', { name: '从' }),
    end: slide.getByRole('combobox', { name: '到' }),
    range: slide.locator('.readout strong'),
    chosen: slide.locator('.spoke.chosen'),
  };
};

async function point(target: Locator, x: number, y: number) {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width * x, y: box.y + box.height * y };
}

async function touchSwipe(page: Page, target: Locator, from: [number, number], dx: number) {
  const { x, y } = await point(target, ...from);
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let step = 1; step <= 8; step++) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * step / 8, y }] });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await session.detach();
}

test('start and end pickers build ranges across midnight without disturbing the other end', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  await turn(page, 'listening-clock');
  const { slide, start, end, range, chosen, dial } = clock(page);
  const headline = await slide.locator('h1').textContent();
  const list = slide.getByRole('list', { name: '该时段最常听' });
  await expect(slide.getByRole('heading', { name: '该时段最常听' })).toBeVisible();
  await expect(chosen).toHaveCount(1);
  await expect(dial.locator('.arc')).toHaveCount(1);
  const peakSongs = await list.textContent();

  await start.selectOption({ label: '晚上8点' });
  await expect(range).toHaveText('晚上 8 至 9 点');
  await expect(chosen).toHaveCount(1);
  await end.selectOption({ label: '凌晨2点' });
  await expect(range).toHaveText('晚上8点至凌晨2点');
  await expect(chosen).toHaveCount(6);
  await expect(dial.locator('.arc')).toHaveAttribute('stroke-dasharray', '6 24');
  await expect(dial.locator('.arc')).toHaveAttribute('transform', 'rotate(202.5 120 120)');
  expect(await list.textContent()).not.toBe(peakSongs);
  await expect(slide.locator('h1')).toHaveText(headline!);

  await expect(start.locator('option', { hasText: /^凌晨2点$/ })).toBeDisabled();
  await start.selectOption({ label: '晚上11点' });
  await expect(range).toHaveText('晚上11点至凌晨2点');
  await end.selectOption({ label: '午夜' });
  await expect(range).toHaveText('晚上11点至午夜');
  await expect(chosen).toHaveCount(1);
  await end.selectOption({ label: '全天' });
  await expect(page.locator('.hours .hour').last()).toHaveText('全天');
  await expect(range).toHaveText('全天');
  await expect(chosen).toHaveCount(24);
});

test('tapping the dial never changes the hours or turns the page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  await turn(page, 'listening-clock');
  const { slide, start, end, range, dial } = clock(page);
  await start.selectOption('20');
  await end.selectOption('6');
  for (const [x, y] of [[0.5, 0.85], [0.03, 0.5], [0.97, 0.5], [0.5, 0.5]] as const) {
    const target = await point(dial, x, y);
    await page.touchscreen.tap(target.x, target.y);
    await frames(page);
    await expect(range).toHaveText('晚上8点至凌晨2点');
    await expect(slide).toHaveAttribute('data-slide', 'listening-clock');
  }
});

test('horizontal swipes over the dial and the pickers turn the page without touching the range', async ({ page, browserName }) => {
  await enter(page);
  await turn(page, 'listening-clock');
  const { slide, start, end, range, dial } = clock(page);
  await start.selectOption('20');
  await end.selectOption('6');
  const back = async () => {
    await expect(page.locator('.slide-frame')).toHaveCount(1);
    await expect(slide).toHaveAttribute('data-slide', 'identity');
    await turn(page, 'listening-clock');
  };

  const from = await point(dial, 0.7, 0.5);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 60, from.y, { steps: 4 });
  await expect(range).toHaveText('晚上8点至凌晨2点');
  await page.mouse.move(from.x, from.y, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('.slide-frame')).toHaveCount(1);
  await expect(slide).toHaveAttribute('data-slide', 'listening-clock');
  await expect(range).toHaveText('晚上8点至凌晨2点');

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 180, from.y, { steps: 6 });
  await page.mouse.up();
  await back();

  if (browserName !== 'chromium') return;
  for (const target of [dial, start]) {
    await touchSwipe(page, target, [0.8, 0.5], -150);
    await back();
  }
});

test('the pickers work from the keyboard without turning the page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  await turn(page, 'listening-clock');
  const { slide, start, end } = clock(page);
  await start.focus();
  await page.keyboard.press('Tab');
  await expect(end).toBeFocused();
  await expect(slide.locator('.hour-select').nth(1)).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('ArrowRight');
  await expect(slide).toHaveAttribute('data-slide', 'listening-clock');
  for (const box of await slide.locator('.hour-select').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height))) {
    expect(box).toBeGreaterThanOrEqual(44);
  }
});

test('song titles in the selected hours open Apple Music without extra controls', async ({ page }) => {
  await enter(page);
  await turn(page, 'listening-clock');
  const { slide } = clock(page);
  const links = slide.locator('.tracks a');
  await expect(links).toHaveCount(3);
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute('href', /^https:\/\/music\.apple\.com\//);
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect((await link.textContent())!.trim()).toBe(await link.locator('xpath=..').getAttribute('title'));
  }
});
