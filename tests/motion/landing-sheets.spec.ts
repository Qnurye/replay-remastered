import type { CDPSession, Page } from '@playwright/test';
import { sessionKey } from '../../src/lib/api/saved-apple-session';
import { action, enter, expect, frames, test, turn } from './report';

const openSheet = (page: Page, screen: string) => page.locator(`.sheet[data-screen="${screen}"][data-state="open"]`);

async function settle(page: Page, screen: string) {
  await openSheet(page, screen).evaluate(async sheet => {
    await Promise.allSettled(sheet.getAnimations().map(animation => animation.finished));
  });
}

async function expectReleased(page: Page) {
  await expect(page.locator('.sheet')).toHaveCount(0);
  await expect(page.locator('.sheet-backdrop')).toHaveCount(0);
  expect(await page.evaluate(() => ({
    overflow: document.body.style.overflow,
    pointer: document.body.style.pointerEvents,
    hidden: document.querySelector('.landing')!.getAttribute('aria-hidden'),
  }))).toEqual({ overflow: '', pointer: '', hidden: null });
}

for (const width of [390, 1100]) {
  test('every way out of a landing sheet restores its trigger and the page at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await page.goto('/');
    for (const screen of ['menu', 'privacy'] as const) {
      const trigger = action(page, `${screen}-open`);
      for (const leave of ['button', 'escape', 'backdrop']) {
        await trigger.click();
        await expect(openSheet(page, screen)).toHaveAttribute('aria-modal', 'true');
        await expect(trigger).toHaveAttribute('aria-expanded', 'true');
        await expect(action(page, 'sheet-close')).toBeFocused();
        await expect(page.locator('.landing')).toHaveAttribute('aria-hidden', 'true');
        await expect(page.locator('body')).toHaveCSS('overflow-y', 'hidden');
        if (leave === 'button') await action(page, 'sheet-close').click();
        if (leave === 'escape') await page.keyboard.press('Escape');
        if (leave === 'backdrop') await page.mouse.click(8, 8);
        await expectReleased(page);
        await expect(trigger).toBeFocused();
        await expect(trigger).toHaveAttribute('aria-expanded', 'false');
      }
    }
  });
}

test('the landing menu hands over to play history and gives focus back once', async ({ page }) => {
  await page.goto('/');
  await action(page, 'menu-open').click();
  await openSheet(page, 'menu').locator('[data-action="history-open"]').click();
  await expect(openSheet(page, 'import-guide').locator('[data-action="sheet-close"]')).toBeFocused();
  await expect(page.locator('.sheet')).toHaveCount(1);
  await expect(page.locator('.landing')).toHaveAttribute('aria-hidden', 'true');
  await action(page, 'import-upload').click();
  await openSheet(page, 'import-upload').locator('input[type=file]').evaluate(input => {
    input.dispatchEvent(new Event('cancel', { bubbles: true }));
  });
  await frames(page, 3);
  await expect(openSheet(page, 'import-upload')).toBeVisible();
  await page.keyboard.press('Escape');
  await expectReleased(page);
  await expect(action(page, 'menu-open')).toBeFocused();
});

test('Tab cycles through the open menu and skips the collapsed languages', async ({ page }) => {
  await page.goto('/');
  await action(page, 'menu-open').click();
  await settle(page, 'menu');
  const focused = () => page.evaluate(() => {
    const node = document.activeElement as HTMLElement;
    return node.closest('.sheet') ? node.dataset.action : 'outside';
  });
  await page.keyboard.press('Shift+Tab');
  expect(await focused()).toBe('history-open');
  await page.keyboard.press('Tab');
  expect(await focused()).toBe('sheet-close');
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('Tab');
  expect(await focused()).toBe('sheet-close');
});

test('signing out from the landing menu closes it and clears the session', async ({ page }) => {
  await page.route('**/token', route => route.fulfill({ json: { token: 'demo', expiresIn: 120 } }));
  await page.addInitScript(key => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem(key, JSON.stringify({ musicUserToken: 'synthetic', storefront: 'us', savedAt: Date.now() }));
  }, sessionKey);
  await page.goto('/');
  await expect(action(page, 'reconnect')).toBeVisible();
  await action(page, 'menu-open').click();
  await openSheet(page, 'menu').locator('[data-action="sign-out"]').click();
  await expect(action(page, 'connect')).toBeVisible();
  await expectReleased(page);
  expect(await page.evaluate(key => localStorage.getItem(key), sessionKey)).toBeNull();
});

test('reopening a closing sheet turns it around without a jump', async ({ page }) => {
  await page.goto('/');
  await action(page, 'menu-open').click();
  await settle(page, 'menu');
  const trace = await page.evaluate(async () => {
    const sheet = document.querySelector<HTMLElement>('.sheet')!;
    const rest = sheet.getBoundingClientRect().top;
    const offset = () => sheet.getBoundingClientRect().top - rest;
    document.querySelector<HTMLElement>('[data-action="sheet-close"]')!.click();
    await new Promise(requestAnimationFrame);
    for (const animation of sheet.getAnimations()) {
      animation.pause();
      animation.currentTime = 110;
    }
    const held = offset();
    document.querySelector<HTMLElement>('[data-action="menu-open"]')!.click();
    const path: number[] = [];
    for (const start = performance.now(); performance.now() - start < 700;) {
      await new Promise(requestAnimationFrame);
      path.push(offset());
    }
    return { held, path, height: sheet.offsetHeight, kept: document.querySelector('.sheet') === sheet };
  });
  expect(trace.kept).toBe(true);
  expect(trace.held).toBeGreaterThan(20);
  expect(trace.held).toBeLessThan(trace.height);
  for (const [index, y] of trace.path.entries()) expect(y).toBeLessThanOrEqual((trace.path[index - 1] ?? trace.held) + 0.5);
  expect(Math.abs(trace.path.at(-1)!)).toBeLessThan(1);
  await expect(openSheet(page, 'menu')).toBeVisible();
  await expect(action(page, 'sheet-close')).toBeFocused();
});

test('dragging a menu option with the mouse moves the sheet without choosing it', async ({ page }) => {
  await page.goto('/');
  await action(page, 'menu-open').click();
  await settle(page, 'menu');
  const option = openSheet(page, 'menu').locator('[data-action="history-open"]');
  const box = (await option.boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 50, { steps: 6 });
  expect((await option.boundingBox())!.y - box.y).toBeGreaterThan(20);
  await frames(page, 10);
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await option.boundingBox())!.y - box.y)).toBeLessThan(1);
  await expect(openSheet(page, 'menu')).toBeVisible();
  await expect(page.locator('.sheet')).toHaveCount(1);
  await option.click();
  await expect(openSheet(page, 'import-guide')).toBeVisible();
});

test('opening the menu keeps a scrolled report and its dock in place', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await enter(page);
  await turn(page, 'top-songs');
  await page.evaluate(() => window.scrollTo({ top: 160, behavior: 'instant' }));
  await frames(page, 2);
  const trigger = action(page, 'menu-open');
  await expect(trigger).toBeInViewport({ ratio: 0.98 });
  const box = (await trigger.boundingBox())!;
  const place = () => page.evaluate(() => ({
    scroll: window.scrollY,
    dock: document.querySelector('[data-action="menu-open"]')!.getBoundingClientRect().top,
  }));
  const before = await place();
  expect(before.scroll).toBeGreaterThan(20);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await settle(page, 'menu');
  expect(await place()).toEqual(before);
  if (browserName === 'chromium') {
    await page.mouse.move(195, 40);
    await page.mouse.wheel(0, 300);
  }
  await frames(page, 4);
  expect(await place()).toEqual(before);
  await page.keyboard.press('Escape');
  await expect(page.locator('.sheet')).toHaveCount(0);
  expect(await place()).toEqual(before);
});

test.describe('report scrolling', () => {
  test.use({ isMobile: false, hasTouch: false, viewport: { width: 390, height: 600 } });

  test.beforeEach(async ({ page }) => {
    await enter(page);
    await turn(page, 'top-songs');
    await frames(page);
  });

  test('opening the menu stops a page scroll already in progress', async ({ page }) => {
    const trigger = action(page, 'menu-open');
    await trigger.evaluate((button: HTMLButtonElement) => {
      window.addEventListener('scroll', () => {
        button.dataset.scrollAtOpen = String(window.scrollY);
        button.click();
      }, { once: true });
    });
    await page.keyboard.press('PageDown');
    await settle(page, 'menu');
    const atOpen = Number(await trigger.getAttribute('data-scroll-at-open'));
    expect(atOpen).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(atOpen);
    await page.keyboard.press('Escape');
    await expect(page.locator('.sheet')).toHaveCount(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(atOpen);
  });

  test('a late scroll update cannot shift the report under the menu', async ({ page }) => {
    await page.evaluate(() => window.scrollTo({ top: 160, behavior: 'instant' }));
    await frames(page);
    const position = await action(page, 'menu-open').evaluate(async (button: HTMLButtonElement) => {
      button.click();
      await new Promise(requestAnimationFrame);
      window.scrollBy({ top: 3, behavior: 'instant' });
      await new Promise(requestAnimationFrame);
      return window.scrollY;
    });
    expect(position).toBe(160);
    await settle(page, 'menu');
    await page.keyboard.press('Escape');
    await expect(page.locator('.sheet')).toHaveCount(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(160);
  });

  test('wheel input reaches the report only after the menu finishes closing', async ({ page }) => {
    await page.evaluate(() => window.scrollTo({ top: 160, behavior: 'instant' }));
    await frames(page);
    await action(page, 'menu-open').evaluate((button: HTMLButtonElement) => button.click());
    await settle(page, 'menu');
    const sheet = openSheet(page, 'menu');
    const before = await sheet.evaluate(async panel => {
      const y = window.scrollY;
      panel.querySelector<HTMLElement>('[data-action="sheet-close"]')!.click();
      await new Promise(requestAnimationFrame);
      for (const animation of panel.getAnimations()) {
        animation.pause();
        animation.currentTime = Number(animation.effect!.getComputedTiming().endTime) / 2;
      }
      return y;
    });
    expect(before).toBe(160);
    const closing = page.locator('.sheet[data-state="closed"]');
    await expect(closing).toBeVisible();
    await page.mouse.move(195, 40);
    await page.mouse.wheel(0, 60);
    await frames(page, 5);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    await closing.evaluate(panel => panel.getAnimations().forEach(animation => animation.play()));
    await expect(page.locator('.sheet')).toHaveCount(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    await page.mouse.wheel(0, 60);
    await frames(page, 5);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
  });
});

test.describe('touch', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Real touch input needs the Chromium protocol');

  async function swipe(client: CDPSession, page: Page, x: number, from: number, to: number, { steps = 10, hold = 0 } = {}) {
    const points = (y: number) => [{ x, y, id: 1 }];
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(from) });
    for (let step = 1; step <= steps; step++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(from + (to - from) * step / steps) });
      await frames(page, 1);
    }
    if (hold) await frames(page, hold);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  test('a long sheet scrolls first and closes only on a pull from its top', async ({ page }) => {
    await page.goto('/');
    await action(page, 'privacy-open').tap();
    await settle(page, 'privacy');
    const client = await page.context().newCDPSession(page);
    const sheet = openSheet(page, 'privacy');
    const body = sheet.locator('.sheet-body');
    const scrolled = () => body.evaluate(node => node.scrollTop);
    const top = (await sheet.boundingBox())!.y;

    await swipe(client, page, 195, 640, 340, { hold: 10 });
    await expect.poll(scrolled).toBeGreaterThan(150);
    expect(Math.abs((await sheet.boundingBox())!.y - top)).toBeLessThan(1);

    await swipe(client, page, 195, 340, 740, { hold: 10 });
    await expect.poll(scrolled).toBeLessThan(1);
    await expect(sheet).toBeVisible();
    await expect.poll(async () => Math.abs((await sheet.boundingBox())!.y - top)).toBeLessThan(1);

    await swipe(client, page, 195, 340, 420, { hold: 10 });
    await expect(sheet).toBeVisible();
    await expect.poll(async () => Math.abs((await sheet.boundingBox())!.y - top)).toBeLessThan(1);

    await swipe(client, page, 195, 300, 780);
    await expectReleased(page);
    await action(page, 'privacy-open').tap();
    await expect(sheet).toBeVisible();
  });

  test('a quick flick closes the menu and a tap still chooses an option', async ({ page }) => {
    await page.goto('/');
    await action(page, 'menu-open').tap();
    await settle(page, 'menu');
    const client = await page.context().newCDPSession(page);
    const box = (await openSheet(page, 'menu').locator('.sheet-title').boundingBox())!;
    await swipe(client, page, 120, box.y + 8, box.y + 88, { hold: 10 });
    await expect(openSheet(page, 'menu')).toBeVisible();
    await settle(page, 'menu');
    await swipe(client, page, 120, box.y + 8, box.y + 108, { steps: 3 });
    await expectReleased(page);
    await action(page, 'menu-open').tap();
    await settle(page, 'menu');
    await openSheet(page, 'menu').locator('[data-action="history-open"]').tap();
    await expect(openSheet(page, 'import-guide')).toBeVisible();
  });
});
