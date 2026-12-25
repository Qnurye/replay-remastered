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

test('data saver leaves sheets and the report on demand', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
  });
  const deferred: string[] = [];
  page.on('request', request => {
    if (/\/assets\/(StoryShell|NativeSheet|PrivacyNotice|TierBModal|EdgeStateView)-/.test(request.url())) {
      deferred.push(request.url());
    }
  });
  await page.goto('/');
  await expect(action(page, 'connect')).toBeEnabled();
  expect(deferred).toEqual([]);
  await action(page, 'privacy-open').click();
  await expect(page.locator('.sheet[data-screen="privacy"]')).toBeVisible();
  expect(deferred.length).toBeGreaterThan(0);
});
