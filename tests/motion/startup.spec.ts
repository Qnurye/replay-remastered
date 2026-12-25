import { APP_TITLE } from '../../src/lib/season';
import { action, expect, test } from './report';

const script = /\/assets\/index-[\w-]+\.js$/;
const styles = /\/assets\/ui-[\w-]+\.css$/;

for (const [name, asset] of [['script', script], ['stylesheet', styles]] as const) {
  test('the wordmark paints while the ' + name + ' is in flight', async ({ page }) => {
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const requests: string[] = [];
    page.on('request', request => {
      if (styles.test(request.url())) requests.push(request.url());
    });
    await page.route(asset, async route => {
      await pending;
      await route.continue();
    });
    try {
      const requested = page.waitForRequest(asset);
      await page.goto('/', { waitUntil: 'commit' });
      await requested;
      if (asset === styles) await page.waitForLoadState('domcontentloaded');
      const mark = page.locator('#startup [role="status"]');
      await expect(mark).toHaveText(APP_TITLE);
      await expect(mark).toBeInViewport();
      await page.evaluate(async () => {
        if (!PerformanceObserver.supportedEntryTypes.includes('paint')) return;
        await new Promise<void>(resolve => {
          new PerformanceObserver((entries, observer) => {
            if (!entries.getEntriesByName('first-contentful-paint').length) return;
            observer.disconnect();
            resolve();
          }).observe({ type: 'paint', buffered: true });
        });
      });
      await expect(page.locator('#startup button')).toBeHidden();
      await expect(action(page, 'connect')).toHaveCount(0);
    } finally {
      release();
    }
    await expect(action(page, 'connect')).toBeInViewport();
    await expect(page.locator('.landing')).toHaveCSS('position', 'relative');
    await expect(page.locator('#startup')).toHaveCount(0);
    expect(requests).toHaveLength(1);
  });

  test('a failed ' + name + ' offers a manual retry on the original URL', async ({ page }) => {
    const url = '/?utm_source=rednote';
    await page.route(asset, route => route.abort());
    await page.goto(url, { waitUntil: 'commit' });
    const retry = page.getByRole('button', { name: '刷新页面' });
    await expect(retry).toBeVisible();
    await expect(action(page, 'connect')).toHaveCount(0);
    await page.unroute(asset);
    await retry.click();
    await expect(action(page, 'connect')).toBeEnabled();
    await expect(page).toHaveURL(url);
    await expect(page.locator('#startup')).toHaveCount(0);
  });
}

test('a stale stylesheet URL serving the HTML fallback keeps the page recoverable', async ({ page }) => {
  await page.route(styles, route => route.fulfill({ path: 'dist/index.html', contentType: 'text/html' }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: '刷新页面' })).toBeVisible();
  await expect(page.locator('.landing')).toHaveCount(0);
  await page.unroute(styles);
  await page.locator('#startup button').click();
  await expect(page.locator('.landing')).toHaveCSS('position', 'relative');
});

test('a slow first visit can finish after the retry option appears', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.clock.install();
  await page.route(script, async route => { await pending; await route.continue(); });
  await page.route(styles, async route => { await pending; await route.continue(); });
  try {
    const requests = Promise.all([page.waitForRequest(script), page.waitForRequest(styles)]);
    await page.goto('/', { waitUntil: 'commit' });
    await requests;
    await expect(page.locator('#startup [role="status"]')).toBeInViewport();
    await expect(page.locator('#startup button')).toBeHidden();
    await page.clock.fastForward(8100);
    await expect(page.locator('#startup button')).toBeVisible();
  } finally {
    release();
  }
  await expect(action(page, 'connect')).toBeEnabled();
  await expect(page.locator('#startup')).toHaveCount(0);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the first document identifies the site and explains what is needed', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#startup [role="status"]')).toHaveText(APP_TITLE);
    await expect(page.locator('noscript')).toBeVisible();
    await expect(page.locator('#startup button')).toBeHidden();
  });
});

test('data saver keeps report and parser downloads out of landing interactions', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
  });
  const deferred: string[] = [];
  page.on('request', request => {
    if (/\/assets\/(StoryShell|analytics|tier-b|reading-measure)-/.test(request.url())) {
      deferred.push(request.url());
    }
  });
  await page.goto('/');
  await expect(action(page, 'connect')).toBeEnabled();
  expect(deferred).toEqual([]);
  await action(page, 'history-open').focus();
  await action(page, 'history-open').click();
  await expect(page.locator('.sheet[data-screen="import-guide"]')).toBeVisible();
  expect(deferred.filter(url => !url.includes('reading-measure-'))).toEqual([]);
});

test.describe('desktop after a slow first visit', () => {
  test.use({ viewport: { width: 1366, height: 820 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

  test('the landing controls still work if every subsequent script stalls', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { effectiveType: '3g' } });
    });
    await page.goto('/');
    await expect(action(page, 'connect')).toBeEnabled();
    let release!: () => void;
    const paused = new Promise<void>(resolve => { release = resolve; });
    await page.route(/\/assets\/.*\.js$/, async route => {
      await paused;
      await route.abort();
    });
    try {
      await action(page, 'menu-open').click();
      const menu = page.locator('.sheet[data-screen="menu"]');
      await expect(menu).toBeVisible();
      await action(page, 'language-open').click();
      await expect(action(page, 'language-open')).toHaveAttribute('aria-expanded', 'true');
      await menu.locator('[data-action="history-open"]').click();
      const guide = page.locator('.sheet[data-screen="import-guide"]');
      await expect(guide).toBeVisible();
      await expect(menu).toHaveCount(0);
      await action(page, 'sheet-close').click();
      await expect(guide).toHaveCount(0);
      await action(page, 'privacy-open').click();
      await expect(page.locator('.sheet[data-screen="privacy"]')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('.sheet')).toHaveCount(0);
      await action(page, 'history-open').click();
      await expect(guide).toBeVisible();
      await action(page, 'import-upload').click();
      await expect(page.locator('.sheet[data-screen="import-upload"] input[type=file]')).toBeAttached();
      await action(page, 'sheet-close').click();
      await expect(page.locator('.sheet')).toHaveCount(0);
      await expect(page.locator('dialog.reload')).not.toBeVisible();
    } finally {
      release();
    }
  });

  test('a stalled import download releases the file picker without losing the current step', async ({ page }) => {
    const parser = /\/assets\/tier-b-[\w-]+\.js$/;
    let release!: () => void;
    const paused = new Promise<void>(resolve => { release = resolve; });
    await page.clock.install();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route(parser, async route => {
      await paused;
      await route.continue();
    });
    try {
      await page.goto('/');
      await action(page, 'history-open').click();
      await action(page, 'import-upload').click();
      const file = page.locator('.sheet input[type=file]');
      const request = page.waitForRequest(parser, { timeout: 5000 });
      await file.setInputFiles({ name: 'plays.csv', mimeType: 'text/csv', buffer: Buffer.from('example') });
      await request;
      await expect(file).toBeDisabled();
      await page.clock.fastForward(15_100);
      await expect(page.locator('dialog.reload')).toBeVisible();
      await action(page, 'reload-cancel').click();
      await expect(page.locator('dialog.reload')).toBeHidden();
      await expect(file).toBeEnabled();
      const picker = page.waitForEvent('filechooser');
      await action(page, 'import-pick').click();
      await picker;
    } finally {
      release();
    }
  });
});
