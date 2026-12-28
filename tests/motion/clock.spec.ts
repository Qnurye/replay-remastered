import type { Locator, Page } from '@playwright/test';
import { enter, expect, frames, test, turn } from './report';

const RING = 50 / 260;

const clock = (page: Page) => {
  const slide = page.locator('.slide-frame:not([inert])');
  return {
    slide,
    dial: slide.locator('.dial'),
    start: slide.getByRole('slider', { name: '开始时间' }),
    end: slide.getByRole('slider', { name: '结束时间' }),
    range: slide.locator('.readout strong'),
    chosen: slide.locator('.spoke.chosen'),
  };
};

async function point(target: Locator, x: number, y: number) {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width * x, y: box.y + box.height * y };
}

function edge(dial: Locator, hour: number, radius = RING) {
  const angle = (hour - 0.5) * Math.PI / 12;
  return point(dial, 0.5 + radius * Math.sin(angle), 0.5 - radius * Math.cos(angle));
}

async function grab(dial: Locator, hour: number) {
  const { x, y } = await edge(dial, hour);
  await dial.page().mouse.move(x, y);
  await dial.page().mouse.down();
}

async function glide(dial: Locator, from: number, to: number) {
  for (const hour of hoursBetween(from, to).slice(1)) {
    const { x, y } = await edge(dial, hour);
    await dial.page().mouse.move(x, y);
  }
}

const hoursBetween = (from: number, to: number) =>
  Array.from({ length: Math.abs(to - from) + 1 }, (_, index) => from + index * Math.sign(to - from));

async function touch(page: Page, points: { x: number; y: number }[], finish: 'touchEnd' | 'touchCancel' = 'touchEnd') {
  const session = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | typeof finish, touchPoints: typeof points) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints });
  await send('touchStart', [points[0]]);
  for (const next of points.slice(1)) await send('touchMove', [next]);
  await send(finish, []);
  await session.detach();
}

async function open(page: Page, reducedMotion: 'reduce' | 'no-preference' = 'reduce') {
  await page.emulateMedia({ reducedMotion });
  await enter(page);
  await turn(page, 'listening-clock');
  const parts = clock(page);
  await expect(parts.range).toHaveText('下午 2 至 3 点');
  return parts;
}

test('long works leave room for the artist before the next clock row', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page, 'classical');
  await page.keyboard.press('End');
  await expect(page.locator('.slide-frame[data-slide="share-poster"]')).toBeVisible();
  await turn(page, 'listening-clock');
  const { slide, dial, end } = clock(page);
  const rows = slide.locator('.tracks li');
  await expect(rows).toHaveCount(3);
  const gap = await rows.evaluateAll(items => Math.min(...items.slice(1).map((item, index) => {
    const artist = items[index].querySelector('div > span')!.getBoundingClientRect();
    return item.querySelector('strong')!.getBoundingClientRect().top - artist.bottom;
  })));
  expect(gap).toBeGreaterThanOrEqual(5);
  const before = await dial.boundingBox();
  await end.press('ArrowRight');
  await frames(page);
  expect(await dial.boundingBox()).toEqual(before);
});

test('dragging the ends on the dial builds one range across midnight', async ({ page }) => {
  const { slide, dial, start, end, range, chosen } = await open(page);
  const headline = await slide.locator('h1').textContent();
  const list = slide.getByRole('list', { name: '该时段最常听' });
  await expect(slide.getByRole('heading', { name: '该时段最常听' })).toBeVisible();
  await expect(slide.locator('select')).toHaveCount(0);
  const peakSongs = await list.textContent();

  await grab(dial, 15);
  await glide(dial, 15, 26);
  await page.mouse.up();
  await expect(range).toHaveText('下午2点至凌晨2点');
  await expect(start).toHaveAttribute('aria-valuetext', '下午2点');
  await expect(end).toHaveAttribute('aria-valuetext', '凌晨2点');

  await grab(dial, 14);
  await glide(dial, 14, 20);
  await page.mouse.up();
  await expect(range).toHaveText('晚上8点至凌晨2点');
  await expect(start).toHaveAttribute('aria-valuenow', '20');
  await expect(end).toHaveAttribute('aria-valuenow', '2');
  await expect(chosen).toHaveCount(6);
  await expect(dial.locator('.arc')).toHaveCount(1);
  await expect(dial.locator('.arc')).toHaveAttribute('stroke-dasharray', '6 24');
  await expect(dial.locator('.arc')).toHaveAttribute('transform', 'rotate(202.5 120 120)');
  expect(await list.textContent()).not.toBe(peakSongs);
  await expect(slide.locator('h1')).toHaveText(headline!);
});

test('an end stops at a full day, comes back out and carries one hour past the other end', async ({ page }) => {
  const { dial, start, end, range, chosen } = await open(page);
  await grab(dial, 15);
  await glide(dial, 15, 40);
  await expect(range).toHaveText('全天');
  await glide(dial, 40, 38);
  await page.mouse.up();
  await expect(range).toHaveText('全天');
  await expect(chosen).toHaveCount(24);
  await expect(end).toHaveAttribute('aria-valuetext', '全天');
  await expect(start).toHaveAttribute('aria-valuetext', '下午2点');

  await grab(dial, 13.7);
  await glide(dial, 14, 2);
  await page.mouse.up();
  await expect(range).toHaveText('下午2点至凌晨2点');

  await grab(dial, 14);
  await glide(dial, 14, 29);
  await expect(range).toHaveText('凌晨5点至早上6点');
  await glide(dial, 29, 20);
  await expect(range).toHaveText('晚上8点至凌晨2点');
  await glide(dial, 20, 26);
  await page.mouse.up();
  await expect(range).toHaveText('凌晨 2 至 3 点');
  await expect(chosen).toHaveCount(1);
});

test('taps on the dial or its ends never change the hours or turn the page', async ({ page }) => {
  const { slide, dial, range } = await open(page);
  const spots = [await edge(dial, 14), await edge(dial, 15), ...await Promise.all(
    [[0.5, 0.85], [0.03, 0.5], [0.97, 0.5], [0.5, 0.5]].map(([x, y]) => point(dial, x, y)),
  )];
  for (const { x, y } of spots) {
    await page.touchscreen.tap(x, y);
    await frames(page);
    await expect(range).toHaveText('下午 2 至 3 点');
    await expect(slide).toHaveAttribute('data-slide', 'listening-clock');
  }
});

test('swipes that start off the ends turn the page, touch drags on an end only change the hours', async ({ page, browserName }) => {
  const { slide, dial, range } = await open(page, 'no-preference');
  const back = async () => {
    await expect(page.locator('.slide-frame')).toHaveCount(1);
    await expect(slide).toHaveAttribute('data-slide', 'identity');
    await turn(page, 'listening-clock');
  };
  const from = await point(dial, 0.7, 0.5);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 60, from.y, { steps: 4 });
  await expect(range).toHaveText('下午 2 至 3 点');
  await page.mouse.move(from.x - 180, from.y, { steps: 6 });
  await page.mouse.up();
  await back();

  if (browserName !== 'chromium') return;
  for (const [x, y] of [[0.8, 0.5], [0.72, 0.8], [0.55, 0.5]] as const) {
    const first = await point(dial, x, y);
    await touch(page, Array.from({ length: 9 }, (_, step) => ({ x: first.x - step * 19, y: first.y })));
    await back();
  }

  await touch(page, await Promise.all(hoursBetween(15, 20).map(hour => edge(dial, hour))));
  await expect(range).toHaveText('下午2点至晚上8点');
  await expect(slide).toHaveAttribute('data-slide', 'listening-clock');
  await expect(page.locator('.slide-frame')).toHaveCount(1);
  await touch(page, await Promise.all(hoursBetween(20, 25).map(hour => edge(dial, hour))), 'touchCancel');
  await expect(range).toHaveText('下午2点至晚上8点');
});

test('an interrupted drag restores the hours from before it began', async ({ page }) => {
  const { dial, end, range } = await open(page);
  await end.press('ArrowRight');
  await expect(range).toHaveText('下午 2 至 4 点');
  for (const interrupt of [
    () => page.evaluate(() => window.dispatchEvent(new Event('blur'))),
    () => page.keyboard.press('Escape'),
  ]) {
    await grab(dial, 16);
    await glide(dial, 16, 22);
    await expect(range).toHaveText('下午2点至晚上10点');
    await interrupt();
    await expect(range).toHaveText('下午 2 至 4 点');
    await glide(dial, 22, 23);
    await page.mouse.up();
    await expect(range).toHaveText('下午 2 至 4 点');
  }
});

test('both ends work from the keyboard without turning the page', async ({ page }) => {
  const { slide, start, end, range } = await open(page);
  await start.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(range).toHaveText('下午 1 至 3 点');
  await page.keyboard.press('End');
  await expect(range).toHaveText('晚上11点至下午3点');
  await page.keyboard.press('Tab');
  await expect(end).toBeFocused();
  expect(await end.evaluate(node => getComputedStyle(node, '::before').outlineStyle)).toBe('solid');
  await page.keyboard.press('Home');
  await expect(range).toHaveText('晚上11点至午夜');
  await page.keyboard.press('ArrowUp');
  await expect(range).toHaveText('晚上11点至凌晨1点');
  await expect(end).toHaveAttribute('aria-valuenow', '1');
  await page.keyboard.press('Escape');
  await expect(range).toHaveText('下午 2 至 3 点');
  await expect(slide).toHaveAttribute('data-slide', 'listening-clock');
});

test('both ends keep a 48px target of their own even when they meet', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const { dial, start, end } = await open(page);
  const owners = () => dial.evaluate(node => {
    const box = node.getBoundingClientRect();
    const handles = [...node.querySelectorAll<HTMLElement>('[role=slider]')];
    const [from, to] = handles.map(handle => Number(handle.getAttribute('aria-valuenow')));
    const full = handles[1].getAttribute('aria-valuetext') === '全天';
    const hit = (hour: number) => {
      const angle = (hour - 0.5) * Math.PI / 12;
      const target = document.elementFromPoint(
        box.x + box.width * (0.5 + 50 / 260 * Math.sin(angle)), box.y + box.height * (0.5 - 50 / 260 * Math.cos(angle)));
      return handles.indexOf(target as HTMLElement);
    };
    const away = full ? 0.3 : -0.3;
    return { hits: [hit(from + away), hit(to - away)], sizes: handles.map(handle => [handle.offsetWidth, handle.offsetHeight]) };
  });
  const separate = { hits: [0, 1], sizes: [[48, 48], [48, 48]] };
  await dial.scrollIntoViewIfNeeded();
  expect(await owners()).toEqual(separate);
  await end.press('ArrowRight');
  expect(await owners()).toEqual(separate);
  await start.press('Home');
  await end.press('Home');
  await expect(end).toHaveAttribute('aria-valuetext', '全天');
  expect(await owners()).toEqual(separate);
  await end.press('ArrowLeft');
  expect(await owners()).toEqual(separate);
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
