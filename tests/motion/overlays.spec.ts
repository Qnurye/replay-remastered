import { openLogin } from './apple';
import { action, continueFromNotice, enter, expect, frames, saveFrames, test } from './report';

for (const width of [390, 1100]) {
  test('menu, facts and import hand off focus and release the page at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await enter(page);
    const trigger = action(page, 'menu-open');
    const sheet = page.locator('.sheet[data-screen][data-state="open"]');
    for (const next of ['facts-open', 'history-open'] as const) {
      await trigger.click();
      await expect(sheet).toHaveAttribute('data-screen', 'menu');
      await expect(sheet.locator('.sheet-handle')).toHaveCount(width < 720 ? 1 : 0);
      await sheet.locator('[data-action="' + next + '"]').click();
      await expect(sheet).toHaveAttribute('data-screen', next === 'facts-open' ? 'facts' : 'import-guide');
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

test('a short pull returns the mobile sheet and a long pull dismisses it', async ({ page }) => {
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
    await frames(page, 6);
    await page.mouse.up();
    if (distance === 30) await expect.poll(async () => Math.abs((await handle.boundingBox())!.y - box.y)).toBeLessThan(1);
  }
  await expect(page.locator('.sheet-backdrop')).toHaveCount(0);
  await expect(action(page, 'privacy-open')).toBeEnabled();
});

test('an aborted launch leaves a usable landing or error screen', async ({ page }) => {
  await openLogin(page);
  await page.evaluate(() => window.dispatchEvent(new Event('cancel-login')));
  await expect(page.locator('.launch')).toHaveCount(0);
  await expect(page.locator('.landing [data-action="connect"]:enabled, [data-action="try-demo"]').first()).toBeVisible();
  await expect(page.locator('.landing[aria-busy=true]')).toHaveCount(0);
});

test('only a reported popup block shows the popup hint on a manual login retry', async ({ page }) => {
  await openLogin(page);
  const fail = (code: string) => page.evaluate(errorCode => {
    window.dispatchEvent(new CustomEvent('cancel-login', { detail: { errorCode } }));
  }, code);
  await fail('ACCESS_DENIED');
  const feedback = page.locator('.edge [role="status"]');
  await expect(feedback).toContainText('允许访问');
  await expect(feedback).not.toContainText('允许弹窗');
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
