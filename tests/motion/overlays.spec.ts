import type { Locator } from '@playwright/test';
import { contrastFromLum, luminanceRgb } from '../../src/lib/color';
import { importOfflineHistory, openLogin, prepareLogin } from './apple';
import { action, continueFromNotice, enter, expect, frames, saveFrames, test, turn } from './report';

for (const width of [390, 1100]) {
  test('menu, facts and import hand off focus and release the page at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await enter(page);
    const trigger = action(page, 'menu-open');
    const sheet = page.locator('.sheet[data-screen][data-state="open"]');
    for (const next of ['facts-open', 'history-open'] as const) {
      await trigger.click();
      await expect(sheet).toHaveAttribute('data-screen', 'menu');
      const menuInk = await sheet.locator('.sheet-title').evaluate(node => getComputedStyle(node).color);
      await expect(sheet.locator(width < 720 ? '.sheet-handle' : '.sheet-close')).toBeFocused();
      await sheet.locator('[data-action="' + next + '"]').click();
      await expect(sheet).toHaveAttribute('data-screen', next === 'facts-open' ? 'facts' : 'import-guide');
      await expect(sheet.locator('.sheet-title')).toHaveCSS('color', menuInk);
      await expect(page.locator('.sheet[data-screen]')).toHaveCount(1);
      if (next === 'history-open') {
        await action(page, 'import-upload').click();
        await frames(page, 3);
        await action(page, 'import-guide').click();
        await expect(sheet).toHaveAttribute('data-screen', 'import-guide');
        await expect(sheet.locator('.tier-b-step')).toHaveCount(1);
        await expect(action(page, 'import-upload')).toBeInViewport();
      }
      await page.keyboard.press('Escape');
      await expect(page.locator('.sheet-backdrop')).toHaveCount(0);
      await expect(page.locator('.sheet[data-screen]')).toHaveCount(0);
      await expect(trigger).toBeFocused();
    }
  });
}

test.describe('poster history sheet', () => {
  test.use({ locale: 'en-US' });

  test('keeps the import title and instructions readable on both poster palettes', async ({ page }) => {
    await enter(page, 'classical');
    await turn(page, 'share-poster');
    const guide = page.locator('.sheet[data-screen="import-guide"]');
    for (const [cover, tone] of [['a-front', 'light'], ['b-front', 'dark']] as const) {
      if (cover === 'b-front') await page.locator('.poster button[value="b-front"]').click();
      await expect(page.locator('.stage')).toHaveAttribute('data-surface', tone);
      await page.locator('.poster [data-action="history-open"]').click();
      await expect(guide.locator('.sheet-title')).toHaveText('Import Play History');
      const colors = await guide.evaluate(node => {
        const paint = document.createElement('canvas').getContext('2d')!;
        function rgb(css: string): [number, number, number] {
          paint.fillStyle = css;
          paint.fillRect(0, 0, 1, 1);
          const [r, g, b] = paint.getImageData(0, 0, 1, 1).data;
          return [r, g, b];
        }
        const face = getComputedStyle(node).getPropertyValue('--glass-face').trim();
        return {
          tone: node.closest<HTMLElement>('[data-surface]')?.dataset.surface,
          face: rgb(face),
          text: ['.sheet-title', '.lead', '.privacy'].map(selector => rgb(getComputedStyle(node.querySelector(selector)!).color)),
        };
      });
      expect(colors.tone).toBe(tone);
      for (const ink of colors.text) {
        expect(contrastFromLum(luminanceRgb(...ink), luminanceRgb(...colors.face))).toBeGreaterThanOrEqual(4.5);
      }
      await action(page, 'import-upload').click();
      const upload = page.locator('.sheet[data-screen="import-upload"]');
      await expect(upload.locator('.sheet-title')).toHaveCSS('color', 'rgb(' + colors.text[0].join(', ') + ')');
      await action(page, 'sheet-close').click();
      await expect(upload).toHaveCount(0);
    }
  });
});

for (const width of [390, 1100]) {
  test('each overlay offers the right dismissal for its layout at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const sheet = page.locator('.sheet[data-state="open"]');
    async function dismiss(screen: string, trigger?: Locator) {
      await expect(sheet).toHaveAttribute('data-screen', screen);
      await sheet.evaluate(node => Promise.allSettled(node.getAnimations().map(animation => animation.finished)));
      const startOnly = width >= 720 && screen === 'entry-notice';
      const close = sheet.locator('[data-action="sheet-close"]');
      await expect(close).toHaveCount(startOnly ? 0 : 1);
      if (!startOnly) await expect(close).toHaveAccessibleName('关闭');
      if (width < 720) {
        await expect(sheet.locator('.sheet-close')).toHaveCount(0);
        const handle = sheet.locator('.sheet-handle');
        const box = await handle.evaluate(node => {
          const frame = node.closest('.sheet')!.getBoundingClientRect();
          const hit = node.getBoundingClientRect();
          return {
            width: hit.width,
            height: hit.height,
            offset: hit.left + hit.width / 2 - frame.left - frame.width / 2,
            top: node.querySelector('.grabber')!.getBoundingClientRect().top - frame.top,
          };
        });
        expect(box.width, screen).toBeGreaterThanOrEqual(88);
        expect(box.height, screen).toBeGreaterThanOrEqual(36);
        expect(Math.abs(box.offset), screen).toBeLessThan(1);
        expect(box.top, screen).toBeCloseTo(10, 0);
      } else {
        await expect(sheet.locator('.sheet-handle, .grabber')).toHaveCount(0);
        if (!startOnly) {
          await expect(close.locator('svg')).toBeVisible();
          const panel = (await sheet.boundingBox())!;
          const hit = (await close.boundingBox())!;
          expect(hit.width).toBeGreaterThanOrEqual(44);
          expect(hit.height).toBeGreaterThanOrEqual(44);
          expect(panel.x + panel.width - hit.x - hit.width).toBeLessThan(24);
          expect(hit.y - panel.y).toBeLessThan(24);
          const preview = sheet.locator('.viewport');
          if (screen === 'poster-preview') expect((await preview.boundingBox())!.y).toBeGreaterThanOrEqual(hit.y + hit.height);
        }
      }
      await (startOnly ? action(page, 'entry-continue') : close).click();
      await expect(page.locator('.sheet')).toHaveCount(0);
      if (trigger) await expect(trigger).toBeFocused();
    }

    await page.goto('/');
    for (const screen of ['menu', 'privacy'] as const) {
      const trigger = action(page, `${screen}-open`);
      await trigger.click();
      await dismiss(screen, trigger);
    }
    await action(page, 'history-open').click();
    await dismiss('import-guide', action(page, 'history-open'));
    await action(page, 'history-open').click();
    await action(page, 'import-upload').click();
    await dismiss('import-upload', action(page, 'history-open'));

    await page.goto('/?demo=crate');
    await dismiss('entry-notice');
    const menu = action(page, 'menu-open');
    await menu.click();
    await dismiss('menu', menu);
    await menu.click();
    await sheet.locator('[data-action="facts-open"]').click();
    await dismiss('facts', menu);
    await action(page, 'poster-save').click();
    await dismiss('poster-preview', action(page, 'poster-save'));
  });
}

test('after holding still, a short pull returns the drawer and a long pull dismisses it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const holdBeforeReleaseMs = 150;
  await page.goto('/');
  await action(page, 'privacy-open').click();
  const handle = page.locator('.sheet-handle');
  await expect(handle).toBeInViewport();
  await handle.evaluate(async node => {
    await Promise.allSettled(node.closest('.sheet')!.getAnimations().map(animation => animation.finished));
  });
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  for (const distance of [30, 640]) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + distance, { steps: 10 });
    const pulled = (await handle.boundingBox())!;
    expect(pulled.y - box.y).toBeGreaterThan(8);
    await new Promise(resolve => setTimeout(resolve, holdBeforeReleaseMs));
    await page.mouse.up();
    if (distance === 30) await expect.poll(async () => Math.abs((await handle.boundingBox())!.y - box.y)).toBeLessThan(1);
  }
  await expect(page.locator('.sheet-backdrop')).toHaveCount(0);
  await expect(action(page, 'privacy-open')).toBeEnabled();
});

test('the notice and menu adapt when crossing the bottom drawer breakpoint', async ({ page }) => {
  const resize = (width: number) => page.setViewportSize({ width, height: 780 });
  await resize(719);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?demo=crate');
  const handle = page.locator('.sheet-handle');
  const cross = page.locator('.sheet-close');
  const start = action(page, 'entry-continue');
  await expect(handle).toBeVisible();
  await handle.focus();
  await resize(720);
  await expect(handle).toHaveCount(0);
  await expect(cross).toHaveCount(0);
  await expect(start).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(start).toBeFocused();
  await start.click();
  const trigger = action(page, 'menu-open');
  await trigger.click();
  await expect(cross).toBeFocused();
  const panel = page.locator('.sheet[data-screen="menu"]');
  const before = await panel.boundingBox();
  const title = (await panel.locator('.sheet-title').boundingBox())!;
  await page.mouse.move(title.x + 10, title.y + 8);
  await page.mouse.down();
  await page.mouse.move(title.x + 10, title.y + 250, { steps: 8 });
  expect(await panel.boundingBox()).toEqual(before);
  await page.mouse.up();
  await page.keyboard.press('Tab');
  await expect(cross).toBeFocused();
  await resize(719);
  await expect(cross).toHaveCount(0);
  await expect(handle).toBeFocused();
  await resize(720);
  await expect(handle).toHaveCount(0);
  await expect(cross).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(trigger).toBeFocused();
});

test('an aborted launch leaves a usable landing or error screen', async ({ page }) => {
  await openLogin(page);
  await page.evaluate(() => window.dispatchEvent(new Event('cancel-login')));
  await expect(page.locator('.launch')).toHaveCount(0);
  await expect(page.locator('.landing [data-action="connect"]:enabled, [data-action="try-demo"]').first()).toBeVisible();
  await expect(page.locator('.landing[aria-busy=true]')).toHaveCount(0);
});

test('WeChat offers the browser menu and a selectable clean homepage before opening MusicKit', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: navigator.userAgent + ' MicroMessenger/8.0' });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('denied'); } } });
  });
  await prepareLogin(page, 'annual', '/?ref=wechat&code=private#private');
  await action(page, 'connect').first().click();
  const guide = page.locator('dialog[data-screen="browser-guide"]');
  await expect(guide).toBeInViewport();
  await expect(guide).toContainText('右上角');
  await expect(action(page, 'connect-here')).toBeInViewport();
  await action(page, 'copy-link').click();
  await expect(guide.locator('input[readonly]')).toHaveValue(new URL(page.url()).origin + '/');
  await expect(page.locator('html')).not.toHaveAttribute('data-authorizing', 'true');
  await guide.locator('[data-action="sheet-close"]').click();
  await expect(guide).toHaveCount(0);
  await expect(action(page, 'connect').first()).toBeEnabled();
});

test('browser handoff preserves a short link with or without clipboard access', async ({ page }) => {
  await page.addInitScript(() => {
    if (!location.search) return;
    Object.defineProperty(navigator, 'userAgent', { value: navigator.userAgent + ' MicroMessenger/8.0' });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (url: string) => {
      const { dataset } = document.documentElement;
      if (dataset.copied) throw new Error('denied');
      dataset.copied = url;
    } } });
  });
  await prepareLogin(page, 'annual', '/am/?ref=wechat&code=private#private');
  expect(new URL(page.url()).pathname).toBe('/am/');
  await action(page, 'connect').first().click();
  const clean = new URL(page.url()).origin + '/am';
  await action(page, 'copy-link').click();
  await expect(page.locator('html')).toHaveAttribute('data-copied', clean);
  await action(page, 'copy-link').click();
  const manual = page.locator('dialog[data-screen="browser-guide"] input[readonly]');
  await expect(manual).toHaveValue(clean);
  await page.goto(await manual.inputValue());
  await expect(page).toHaveURL(clean);
  await action(page, 'connect').first().click();
  await expect(page.locator('html')).toHaveAttribute('data-authorizing', 'true');
});

test('the browser guide releases the menu and restores an imported report without starting a login', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: navigator.userAgent + ' MicroMessenger/8.0' });
  });
  await prepareLogin(page);
  await importOfflineHistory(page);
  await continueFromNotice(page);
  const guide = page.locator('dialog[data-screen="browser-guide"]');
  const sheet = page.locator('.sheet[data-state="open"]');
  await action(page, 'menu-open').click();
  await sheet.locator('[data-action="connect"]').click();
  await expect(guide).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await guide.locator('[data-action="sheet-close"]').click();
  await action(page, 'menu-open').click();
  await sheet.locator('[data-action="history-open"]').click();
  const connect = page.locator('.chart-summary [data-action="connect"]');
  await connect.click();
  await expect(guide).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await guide.locator('[data-action="sheet-close"]').click();
  await expect(connect).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-authorizing', 'true');
});

test('a stalled in-app login offers a browser link and a retry without reloading', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: navigator.userAgent + ' XiaoHongShu/9' });
  });
  await prepareLogin(page);
  await expect(page.locator('.browser-hint')).toContainText('Safari');
  await action(page, 'connect').first().click();
  await expect(action(page, 'copy-link')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-authorizing', 'true');
  await action(page, 'connect-here').click();
  await expect(page.locator('html')).toHaveAttribute('data-authorizing', 'true');
  const cancel = action(page, 'connect-cancel');
  await expect(cancel).toHaveCount(0);
  await page.clock.fastForward(16_000);
  await expect(cancel).toHaveAccessibleName('取消本次连接');
  await cancel.click();
  await expect(page.locator('.launch')).toHaveCount(0);
  await expect(action(page, 'copy-link')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('cancel-login')));
  await action(page, 'retry').click();
  await expect(page.locator('html')).toHaveAttribute('data-authorizing', 'true');
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await expect(page.locator('.launch')).toHaveCount(0);
  await continueFromNotice(page);
  await expect(page.locator('main.canvas .slide-frame')).toHaveAttribute('data-slide', 'color-ribbon');
  await expect(cancel).toHaveCount(0);
});

test('Safari keeps the direct path and can reopen a stalled login with a single tap', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'iPhone AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1' });
  });
  await openLogin(page);
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-login-count', '1');
  await expect(page.locator('[data-screen="browser-guide"]')).toHaveCount(0);
  await page.clock.fastForward(4_100);
  await action(page, 'connect-continue').click();
  await expect(root).toHaveAttribute('data-login-count', '2');
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await expect(page.locator('.launch')).toHaveCount(0);
  await continueFromNotice(page);
  await expect(page.locator('main.canvas .slide-frame')).toHaveAttribute('data-slide', 'color-ribbon');
});

test('returning without Apple confirmation waits for a manual retry', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize({ width: 320, height: 568 });
  await openLogin(page);
  const root = page.locator('html');
  const exitApple = async () => {
    await page.evaluate(() => {
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new CustomEvent('cancel-login', { detail: new Error('Unauthorized') }));
    });
    await page.clock.fastForward(2_100);
  };

  await exitApple();
  await expect(page.locator('.launch')).toHaveCount(0);
  await expect(root).toHaveAttribute('data-login-count', '1');
  await expect(page.locator('.edge [role="status"]')).toContainText('未收到 Apple 的授权确认');
  await expect(action(page, 'copy-link')).toHaveCount(0);
  await expect(action(page, 'retry')).toBeInViewport({ ratio: 1 });
  await expect(action(page, 'home')).toHaveAccessibleName('回到首页');
  await action(page, 'retry').click();
  await expect(root).toHaveAttribute('data-login-count', '2');
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await continueFromNotice(page);
  await expect(page.locator('main.canvas .slide-frame')).toHaveAttribute('data-slide', 'color-ribbon');
});

test('annual chart failures keep a valid login and offer the appropriate retry', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openLogin(page);
  const responses = [
    [429, '请求过多，请稍后再试'],
    [503, '暂时无法读取年度榜单，请稍后再试'],
    [200, '无法读取年度榜单'],
    [403, '无法访问 Apple Music 数据'],
  ] as const;
  let status = 429;
  await page.route('https://api.music.apple.com/**', route => route.fulfill({
    status, json: { errors: [{ detail: 'private server message' }] }, headers: { 'Access-Control-Allow-Origin': '*' },
  }));
  for (const [next, message] of responses) {
    status = next;
    if (next === 429) await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
    else await action(page, 'retry').click();
    await expect(page.locator('.edge h1')).toHaveText(message);
    await expect(page.locator('.edge .help')).toHaveCount(0);
    await expect(action(page, 'retry')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('html')).toHaveAttribute('data-login-count', '1');
  }
  await action(page, 'retry').click();
  await expect(page.locator('html')).toHaveAttribute('data-login-count', '2');
});

test('only a reported popup block shows the popup hint on a manual login retry', async ({ page }) => {
  await openLogin(page);
  const fail = (code: string) => page.evaluate(errorCode => {
    window.dispatchEvent(new CustomEvent('cancel-login', { detail: { errorCode } }));
  }, code);
  await fail('ACCESS_DENIED');
  const feedback = page.locator('.edge [role="status"]');
  await expect(feedback).toContainText('无法访问 Apple Music 数据');
  await expect(feedback).not.toContainText('允许弹窗');
  await expect(action(page, 'copy-link')).toHaveCount(0);
  await action(page, 'retry').click();
  await expect(page.locator('html')).toHaveAttribute('data-authorizing', 'true');
  await fail('POPUP_BLOCKED');
  await expect(feedback).toContainText('允许弹窗');
  await expect(action(page, 'copy-link')).toBeVisible();
});

test('launch holds input until the first report is ready', async ({ page }) => {
  await openLogin(page);
  await expect(page.locator('.launch .veil')).toHaveCSS('opacity', '1');
  const samples = await page.evaluate(async () => {
    const stage = document.querySelector('.launch')!;
    const start = performance.now();
    const samples = [];
    window.dispatchEvent(new Event('accept-login'));
    while (stage.isConnected && performance.now() - start < 6000) {
      const opacity = Number(getComputedStyle(stage).opacity);
      const hit = document.elementFromPoint(innerWidth / 2, innerHeight * 0.8);
      samples.push({ ms: performance.now() - start, opacity, held: stage.contains(hit), ready: !!document.querySelector('main.canvas .slide-frame') });
      await new Promise(requestAnimationFrame);
    }
    return samples;
  });
  await saveFrames('launch', samples);
  expect(samples.some(f => f.ready && f.opacity > 0)).toBe(true);
  expect(samples.some(f => f.opacity > 0 && f.opacity < 1)).toBe(true);
  expect(samples.filter(f => f.opacity > 0.7 && !f.held)).toEqual([]);
  await expect(page.locator('.launch')).toHaveCount(0);
  await continueFromNotice(page);
  await expect(page.locator('main.canvas .slide-frame')).toHaveAttribute('data-slide', 'color-ribbon');
});

test('the privacy button stays on screen in a short desktop window', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 600 });
  await page.goto('/');
  const privacy = action(page, 'privacy-open');
  await expect(privacy).toHaveAccessibleName('你的隐私已被保护');
  await page.evaluate(async () => { await document.fonts.ready; });
  await expect(privacy).toBeInViewport({ ratio: 0.99 });
  await privacy.click();
  await expect(page.locator('.sheet[data-screen="privacy"]')).toBeVisible();
});
