import { expect, test as base, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { reportScreens, type Control } from '../../src/lib/interaction-fields';

export { expect, reportScreens };

export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      const asset = url.origin === new URL(baseURL!).origin && request.method() === 'GET' &&
        (url.pathname.startsWith('/assets/') || !['xhr', 'fetch', 'ping'].includes(request.resourceType()));
      return asset ? route.continue() : route.abort();
    });
    await use(page);
    expect(errors).toEqual([]);
  },
});

export const action = (page: Page, control: Control) => page.locator(`[data-action="${control}"]`);

export function saveFrames(name: string, trace: unknown) {
  return writeFile(test.info().outputPath(name + '.json'), JSON.stringify(trace));
}

export async function enter(page: Page, demo: 'crate' | 'classical' = 'crate') {
  await page.goto('/?demo=' + demo);
  await action(page, 'entry-continue').click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.locator('.stage [role="progressbar"][aria-valuemax]')).toHaveAttribute('aria-valuemax', String(reportScreens.length));
  await page.evaluate(async () => { await document.fonts.ready; });
  await frames(page);
}

export async function turn(page: Page, screen: typeof reportScreens[number]) {
  const progress = page.locator('.stage [role="progressbar"][aria-valuemax]');
  const current = Number(await progress.getAttribute('aria-valuenow'));
  const target = reportScreens.indexOf(screen) + 1;
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  const step = Math.sign(target - current);
  for (let index = current; index !== target; index += step) {
    await page.keyboard.press(step > 0 ? 'ArrowRight' : 'ArrowLeft');
    await expect(progress).toHaveAttribute('aria-valuenow', String(index + step));
    await expect(page.locator('.slide-frame')).toHaveCount(1);
  }
  await page.locator('.slide-frame').evaluate(async node => {
    await Promise.allSettled(node.getAnimations().map(effect => effect.finished));
    await document.fonts.ready;
  });
}

export async function frames(page: Page, count = 2) {
  await page.evaluate(async n => {
    for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
  }, count);
}
