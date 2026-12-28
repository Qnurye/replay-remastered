import type { Page } from '@playwright/test';
import { contrastFromLum, luminanceRgb } from '../../src/lib/color';
import { MESSAGES } from '../../src/lib/i18n/__tests__/catalog';
import { reportEntry } from '../../src/lib/i18n/report-entry';
import { openLogin } from './apple';
import { action, continueFromNotice, enter, expect, frames, test } from './report';

const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const notice = (page: Page) => page.getByRole('alertdialog');
const menu = (page: Page) => page.locator('.sheet[data-screen="menu"][data-state="open"]');
const cornerMusic = (page: Page) => page.locator('.chrome [data-action="preview-toggle"]');

async function settle(page: Page) {
  await page.locator('.sheet[data-state="open"]').evaluate(async sheet => {
    await document.fonts.ready;
    await Promise.allSettled(sheet.getAnimations().map(animation => animation.finished));
  });
}

async function openNotice(page: Page, demo: 'crate' | 'classical' = 'crate') {
  await page.goto('/?demo=' + demo);
  await expect(notice(page)).toBeVisible({ timeout: 15_000 });
  await settle(page);
}

for (const width of [320, 390, 1100]) {
  test('the notice and report leave out music controls when there is no preview at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 720 ? 700 : 780 });
    await page.addInitScript(userAgent => {
      Object.defineProperty(navigator, 'userAgent', { value: userAgent });
    }, iPhone);
    await openNotice(page);
    const sheet = notice(page);
    await expect(sheet.locator('.sheet-close')).toHaveCount(0);
    if (width < 720) await expect(sheet.locator('.sheet-handle')).toHaveAccessibleName('关闭');
    else await expect(sheet.locator('[data-action="sheet-close"], .grabber')).toHaveCount(0);
    await expect(sheet.getByRole('button')).toHaveText(width < 720 ? ['', '开始观看'] : ['开始观看']);
    await expect(sheet.locator('.entry-hint')).toHaveText('为获得更好的观看体验，可在 Safari 中隐藏工具栏，或将本页添加到主屏幕。');
    await expect(sheet).not.toContainText('Apple Music');
    await expect(sheet.locator('.entry-listen')).toHaveCount(0);
    await expect(cornerMusic(page)).toBeHidden();
    await expect(action(page, 'entry-continue')).toBeFocused();
    await expect(action(page, 'entry-continue')).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.keyboard.press('Enter');
    await expect(sheet).toHaveCount(0);
    await expect(cornerMusic(page)).toHaveCount(0);
  });
}

test('full screen stays a separate choice from starting', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Linux; Android 15) Chrome/140.0 Mobile Safari/537.36' });
    Object.defineProperty(document, 'fullscreenEnabled', { value: true });
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      value: async () => {
        Object.defineProperty(document, 'fullscreenElement', { value: document.documentElement, configurable: true });
      },
    });
    Object.defineProperty(document, 'exitFullscreen', {
      value: async () => {
        Object.defineProperty(document, 'fullscreenElement', { value: null });
      },
    });
  });
  await openNotice(page);
  await expect(notice(page).getByRole('button')).toHaveText(['', '开始观看']);
  await action(page, 'entry-continue').click();
  await expect(notice(page)).toHaveCount(0);
  expect(await page.evaluate(() => !!document.fullscreenElement)).toBe(false);
  for (const [label, active] of [['全屏观看', true], ['退出全屏', false]] as const) {
    await action(page, 'menu-open').click();
    await expect(action(page, 'entry-fullscreen')).toHaveText(label);
    await action(page, 'entry-fullscreen').click();
    await expect(menu(page)).toHaveCount(0);
    expect(await page.evaluate(() => !!document.fullscreenElement)).toBe(active);
  }
});

for (const leave of ['escape', 'backdrop', 'handle', 'pull'] as const) {
  test('leaving the notice by ' + leave + ' still opens the report', async ({ page }) => {
    await openNotice(page);
    if (leave === 'escape') await page.keyboard.press('Escape');
    if (leave === 'backdrop') await page.mouse.click(195, 40);
    if (leave === 'handle') await action(page, 'sheet-close').click();
    if (leave === 'pull') {
      const title = (await notice(page).locator('.sheet-title').boundingBox())!;
      await page.mouse.move(120, title.y + 8);
      await page.mouse.down();
      await page.mouse.move(120, title.y + 400, { steps: 8 });
      await page.mouse.up();
    }
    await expect(notice(page)).toHaveCount(0);
    await expect(page.locator('.sheet-backdrop')).toHaveCount(0);
    await expect(cornerMusic(page)).toHaveCount(0);
    await expect(action(page, 'menu-open')).toBeEnabled();
  });
}

test('Tab stays inside the notice', async ({ page }) => {
  await openLogin(page, 'previews');
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await expect(notice(page)).toBeVisible({ timeout: 15_000 });
  await settle(page);
  const focused = () => page.evaluate(() => {
    const node = document.activeElement as HTMLElement;
    return node.closest('.sheet') ? node.dataset.action ?? 'sheet' : 'outside';
  });
  await expect(cornerMusic(page)).toBeHidden();
  const music = (await notice(page).locator('.entry-listen').boundingBox())!;
  const start = (await action(page, 'entry-continue').boundingBox())!;
  expect(music.y + music.height).toBeLessThanOrEqual(start.y);
  const order = await notice(page).locator('button:enabled').evaluateAll(nodes => nodes.map(node => (node as HTMLElement).dataset.action!));
  expect(order).toEqual(['sheet-close', 'preview-toggle', 'entry-continue']);
  await notice(page).evaluate(sheet => (sheet as HTMLElement).focus());
  expect(await focused()).toBe('sheet');
  await page.keyboard.press('Shift+Tab');
  expect(await focused()).toBe(order.at(-1));
  await page.keyboard.press('Tab');
  expect(await focused()).toBe(order[0]);
  await page.keyboard.press('Shift+Tab');
  expect(await focused()).toBe(order.at(-1));
});

test('the report menu closes from its handle and gives every row an icon', async ({ page }) => {
  await enter(page);
  await action(page, 'menu-open').click();
  await settle(page);
  const sheet = menu(page);
  await expect(sheet.locator('.sheet-handle')).toBeFocused();
  await expect(sheet.locator('[data-action="facts-open"]')).toHaveText('了解更多');
  await expect(sheet.locator('[data-action="home"]')).toHaveText('回到网站首页');
  const rows = await sheet.locator('.lang-trigger, .option').evaluateAll(nodes => nodes.map(node => {
    const icon = node.querySelector('svg')!.getBoundingClientRect();
    const label = node.querySelector('.lang-title, .option-title')!.getBoundingClientRect();
    return { first: node.firstElementChild!.localName, width: icon.width, icon: icon.left, label: label.left };
  }));
  expect(rows).toHaveLength(4 + await sheet.locator('[data-action="entry-fullscreen"]').count());
  for (const row of rows) expect(row).toEqual({ first: 'svg', width: 20, icon: rows[0].icon, label: rows[0].label });
  await action(page, 'sheet-close').click();
  await expect(page.locator('.sheet')).toHaveCount(0);
  await expect(action(page, 'menu-open')).toBeFocused();
});

for (const demo of ['crate', 'classical'] as const) {
  test('the current language reads clearly and its whole row opens the list in the ' + demo + ' report', async ({ page }) => {
    await enter(page, demo);
    await action(page, 'menu-open').click();
    await settle(page);
    const contrast = await menu(page).evaluate(sheet => {
      const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      const face = getComputedStyle(sheet).getPropertyValue('--glass-face').trim();
      return ['.lang-current', '.lang-chevron', '.option-chevron'].map(selector => {
        const layers = [face, getComputedStyle(sheet.querySelector('.group')!).backgroundColor];
        paint.clearRect(0, 0, 1, 1);
        for (const color of layers) {
          paint.fillStyle = color;
          paint.fillRect(0, 0, 1, 1);
        }
        const back = [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3);
        paint.fillStyle = getComputedStyle(sheet.querySelector(selector)!).color;
        paint.fillRect(0, 0, 1, 1);
        return { selector, back, ink: [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3) };
      });
    });
    const ratio = Object.fromEntries(contrast.map(({ selector, back, ink }) => [
      selector, contrastFromLum(luminanceRgb(...ink as [number, number, number]), luminanceRgb(...back as [number, number, number])),
    ]));
    expect(ratio['.lang-current']).toBeGreaterThanOrEqual(7);
    expect(ratio['.lang-chevron']).toBeGreaterThanOrEqual(4.5);
    expect(ratio['.option-chevron']).toBeGreaterThanOrEqual(4.5);
    const trigger = action(page, 'language-open');
    const row = (await trigger.boundingBox())!;
    const group = (await menu(page).locator('.group').first().boundingBox())!;
    expect(group.width - row.width).toBeLessThanOrEqual(8);
    for (const [x, expanded] of [[4, 'true'], [row.width - 4, 'false'], [row.width / 2, 'true']] as const) {
      await trigger.click({ position: { x, y: row.height / 2 } });
      await expect(trigger).toHaveAttribute('aria-expanded', expanded);
    }
    await expect(trigger.locator('.lang-current')).toHaveText('简体中文');
    await expect(trigger.locator('.lang-current')).toBeInViewport({ ratio: 1 });
  });
}

const languages = [['zh-CN', 'zh'], ['zh-TW', 'zh-TW'], ['en-US', 'en'], ['ja-JP', 'ja'], ['ko-KR', 'ko'], ['fr-FR', 'fr'], ['es-ES', 'es']] as const;
for (const [browser, locale] of languages) {
  test.describe(locale, () => {
    test.use({ locale: browser, viewport: { width: 320, height: 640 } });

    test('the notice and menu fit a narrow phone in ' + locale, async ({ page }) => {
      await page.addInitScript(userAgent => {
        Object.defineProperty(navigator, 'userAgent', { value: userAgent });
      }, iPhone);
      await openNotice(page);
      const entry = reportEntry[locale];
      await expect(notice(page).locator('.entry-hint')).toHaveText(entry.iosTip);
      await expect(notice(page).getByRole('button')).toHaveText(['', entry.start]);
      await expect(notice(page)).not.toContainText(entry.listen);
      await expect(action(page, 'entry-continue')).toBeInViewport({ ratio: 1 });
      await continueFromNotice(page);
      await action(page, 'menu-open').click();
      await settle(page);
      await expect(action(page, 'entry-fullscreen')).toHaveCount(0);
      await expect(menu(page).locator('[data-action="facts-open"]')).toHaveText(MESSAGES[locale]['common.howItWorks']);
      await expect(menu(page).locator('[data-action="home"]')).toHaveText(MESSAGES[locale]['common.home']);
      await frames(page);
      expect(await menu(page).locator('.lang-trigger, .option').evaluateAll(rows =>
        rows.filter(row => row.scrollWidth > row.clientWidth || row.getBoundingClientRect().height < 44).length)).toBe(0);
    });
  });
}
