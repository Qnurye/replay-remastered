import { expect, test as base, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { reportScreens, type Control } from '../../src/lib/interaction-fields';
import { LENS_CONTEXT } from '../../src/lib/ui/glass-surface';

export { expect, reportScreens };

export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route(/^https?:\/\//, route => {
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

export async function workerWebGL(page: Page) {
  await page.route('**/assets/worker-gl-probe.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: `
      self.onmessage = ({ data }) => {
        const canvas = new OffscreenCanvas(1, 1);
        const gl = canvas.getContext('webgl2', data) || canvas.getContext('webgl', data);
        self.postMessage(Boolean(gl));
      };
    `,
  }), { times: 1 });
  return page.evaluate(async options => {
    if (typeof OffscreenCanvas === 'undefined' || !HTMLCanvasElement.prototype.transferControlToOffscreen) return false;
    const probe = new Worker('/assets/worker-gl-probe.js', { type: 'module' });
    try {
      return await new Promise<boolean>((resolve, reject) => {
        probe.onmessage = event => resolve(event.data);
        probe.onerror = event => reject(new Error(event.message));
        probe.postMessage(options);
      });
    } finally {
      probe.terminate();
    }
  }, LENS_CONTEXT);
}

export async function continueFromNotice(page: Page) {
  const button = action(page, 'entry-continue');
  await page.getByRole('alertdialog').evaluate(async sheet => {
    await document.fonts.ready;
    await Promise.allSettled(sheet.getAnimations().map(animation => animation.finished));
  }, undefined, { timeout: 15_000 });
  await expect(button).toBeInViewport({ ratio: 0.98 });
  await button.click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
}

export async function enter(page: Page, demo: 'crate' | 'classical' = 'crate') {
  await page.goto('/?demo=' + demo);
  await continueFromNotice(page);
  await expect(page.locator('.stage [role="progressbar"][aria-valuemax]')).toHaveAttribute('aria-valuemax', String(reportScreens.length));
  await page.evaluate(async () => { await document.fonts.ready; });
  await frames(page);
}

export async function turn(page: Page, screen: typeof reportScreens[number] | number) {
  const progress = page.locator('.stage [role="progressbar"][aria-valuemax]');
  const current = Number(await progress.getAttribute('aria-valuenow'));
  const target = typeof screen === 'number' ? screen : reportScreens.indexOf(screen) + 1;
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  const step = Math.sign(target - current);
  for (let index = current; index !== target; index += step) {
    await page.keyboard.press(step > 0 ? 'ArrowRight' : 'ArrowLeft');
    await page.waitForFunction(target => {
      const meter = document.querySelector('.stage [role="progressbar"][aria-valuemax]');
      return meter?.getAttribute('aria-valuenow') === target && document.querySelectorAll('.slide-frame').length === 1;
    }, String(index + step), { timeout: 5000 });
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
