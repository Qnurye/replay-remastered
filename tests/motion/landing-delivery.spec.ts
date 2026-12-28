import type { Locator, Page } from '@playwright/test';
import { LOCALE_LIST, STARTUP_MESSAGES } from '../../src/lib/i18n/messages';
import { action, enter, expect, frames, test, turn } from './report';

const reportLocale = /\/assets\/(zh-TW|zh|en|ja|ko|fr|es)-[\w-]{8}\.js$/;
const privacyModule = /\/assets\/PrivacyNotice-[\w-]{8}\.js$/;

test.use({ reducedMotion: 'reduce' });

test('all landing languages work without the report, parser or privacy downloads', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { effectiveType: '4g', saveData: false } });
  });
  const deferred: string[] = [];
  page.on('request', request => {
    const url = request.url();
    if (reportLocale.test(url) || privacyModule.test(url) || /\/assets\/(StoryShell|tier-b)-/.test(url)) deferred.push(url);
  });
  await page.goto('/');
  await action(page, 'menu-open').click();
  for (const { value, htmlLang } of LOCALE_LIST) {
    await action(page, 'language-open').click();
    await page.locator(`[data-action="language-select"][lang="${htmlLang}"]`).click();
    await expect(page.locator('html')).toHaveAttribute('lang', htmlLang);
    await expect(action(page, 'connect')).toHaveText(STARTUP_MESSAGES[value]['landing.connect']);
  }
  await action(page, 'sheet-close').click();
  await expect(page.locator('.sheet')).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 568 });
  await action(page, 'history-open').click();
  await expect(page.locator('.steps li')).toHaveCount(4);
  await action(page, 'import-upload').click();
  await expect(page.locator('.sheet input[type=file]')).toBeEnabled();
  await expect(page.getByText('Apple Music - Play History Daily Tracks.csv', { exact: true })).toBeInViewport({ ratio: 0.95 });
  await expect(page.locator('.drop-cta')).toBeInViewport({ ratio: 0.95 });
  expect(deferred).toEqual([]);
});

test('switching import steps shares a pending text layout download', async ({ page }) => {
  const layout = /\/assets\/reading-measure-[\w-]+\.js$/;
  let release!: () => void;
  const pause = new Promise<void>(resolve => { release = resolve; });
  let requests = 0;
  await page.route(layout, async route => {
    requests++;
    await pause;
    await route.continue();
  });
  try {
    await page.goto('/');
    const first = page.waitForRequest(layout);
    await action(page, 'history-open').click();
    await first;
    await action(page, 'import-upload').click();
    await expect(page.locator('.sheet input[type=file]')).toBeEnabled();
  } finally {
    release();
  }
  await expect(page.locator('.drop-hint')).toHaveAttribute('data-reading', 'caption');
  expect(requests).toBe(1);
});

async function whileLanguageLoads(page: Page, locale: string, interact: (choice: Locator) => Promise<void>) {
  await action(page, 'menu-open').click();
  await action(page, 'language-open').click();
  const script = `**/assets/${locale}-*.js`;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(script, async route => {
    await gate;
    await route.continue();
  });
  const response = page.waitForResponse(script);
  const choice = page.locator(`[data-action="language-select"][lang="${locale}"]`);
  try {
    await choice.click();
    await expect(choice).toHaveAttribute('aria-busy', 'true');
    await expect(choice).toBeDisabled();
    await interact(choice);
  } finally {
    release();
  }
  await (await response).finished();
  await frames(page);
}

test('report loads only the requested languages and keeps the current one until a switch completes', async ({ page }) => {
  await page.clock.install();
  const loaded: string[] = [];
  page.on('request', request => {
    const match = reportLocale.exec(request.url());
    if (match) loaded.push(match[1]);
  });
  await enter(page);
  await turn(page, 'composers');
  expect(loaded).toEqual(['zh']);
  const dock = page.locator('.dock-pill[role="progressbar"]');
  const original = await dock.getAttribute('aria-label');
  await whileLanguageLoads(page, 'fr', async french => {
    await page.clock.fastForward(11_000);
    await expect(page.locator('dialog.reload')).not.toBeVisible();
    await expect(french).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    await expect(dock).toHaveAttribute('aria-label', original!);
  });
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.locator('.slide-frame:not([inert])')).toHaveAttribute('data-slide', 'composers');
  await expect(dock).not.toHaveAttribute('aria-label', original!);
  await expect(dock).not.toHaveAttribute('aria-label', 'common.readingProgress');
  await action(page, 'language-open').click();
  await page.locator('[data-action="language-select"][lang="zh-CN"]').click();
  await expect(dock).toHaveAttribute('aria-label', original!);
  expect(loaded).toEqual(['zh', 'fr']);
});

test('another language can replace a stalled choice and a late download cannot undo it', async ({ page }) => {
  await enter(page);
  await whileLanguageLoads(page, 'fr', async () => {
    const spanish = page.locator('[data-action="language-select"][lang="es"]');
    await expect(spanish).toBeEnabled();
    await spanish.click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  });
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.locator('dialog.reload')).not.toBeVisible();
});

test('reopening the menu during its exit animation does not revive a language change', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await enter(page);
  await whileLanguageLoads(page, 'fr', async () => {
    await page.evaluate(async () => {
      document.querySelector<HTMLElement>('[data-action="sheet-close"]')!.click();
      await new Promise(requestAnimationFrame);
      document.querySelector<HTMLElement>('[data-action="menu-open"]')!.click();
    });
    await expect(action(page, 'menu-open')).toHaveAttribute('aria-expanded', 'true');
  });
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(page.locator('[data-action="language-select"][lang="fr"]')).toBeEnabled();
});

test('collapsing the language list cancels an in-flight change', async ({ page }) => {
  await enter(page);
  await whileLanguageLoads(page, 'es', () => action(page, 'language-open').click());
  const choice = page.locator('[data-action="language-select"][lang="es"]');
  await action(page, 'language-open').click();
  await expect(choice).toBeEnabled();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await choice.click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
});

test('a failed translation download keeps the report in its original language', async ({ page }) => {
  await enter(page);
  await page.route(reportLocale, route => route.abort());
  await action(page, 'menu-open').click();
  await action(page, 'language-open').click();
  await page.locator('[data-action="language-select"][lang="ja"]').click();
  await expect(page.locator('dialog.reload')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await action(page, 'reload-cancel').click();
  await action(page, 'sheet-close').click();
  await expect(action(page, 'menu-open')).toBeEnabled();
});

test('repeated reload taps share one navigation and allow a retry if the page stays open', async ({ page }) => {
  await page.clock.install();
  await enter(page);
  await page.route(reportLocale, route => route.abort());
  await action(page, 'menu-open').click();
  await action(page, 'language-open').click();
  await page.locator('[data-action="language-select"][lang="ja"]').click();
  const reload = action(page, 'reload-confirm');
  let navigations = 0;
  await page.route(page.url(), route => {
    navigations++;
    return route.fulfill({ status: 204 });
  });
  async function confirmReload() {
    const response = page.waitForResponse(reply => reply.request().isNavigationRequest());
    await reload.click({ noWaitAfter: true });
    await response;
  }
  await confirmReload();
  await expect(reload).toBeDisabled();
  await expect(reload).toHaveAttribute('aria-busy', 'true');
  await reload.evaluate(node => (node as HTMLButtonElement).click());
  await page.clock.fastForward(10_100);
  await expect(reload).toBeEnabled();
  await expect(reload).toHaveAttribute('aria-busy', 'false');
  expect(navigations).toBe(1);
  await confirmReload();
  expect(navigations).toBe(2);
  await expect(reload).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await expect(reload).toBeEnabled();
});

test('a cold visit with only the entry script keeps the menu, file picker and privacy summary usable', async ({ page }) => {
  await page.route(/\/assets\/(?!index-).*\.js$/, route => route.abort());
  await page.goto('/');
  await action(page, 'menu-open').click();
  const menu = page.locator('.sheet[data-screen="menu"]');
  await menu.locator('[data-action="history-open"]').click();
  const guide = page.locator('.sheet[data-screen="import-guide"]');
  await expect(guide).toBeVisible();
  await expect(menu).toHaveCount(0);
  await action(page, 'import-upload').click();
  await expect(page.locator('.sheet input[type=file]')).toBeEnabled();
  await action(page, 'sheet-close').click();
  await expect(page.locator('.sheet')).toHaveCount(0);
  await action(page, 'privacy-open').click();
  const sheet = page.locator('.sheet[data-screen="privacy"]');
  await expect(sheet).toContainText(STARTUP_MESSAGES.zh['landing.data']);
  await expect(sheet.getByRole('alert')).toBeVisible();
  await action(page, 'sheet-close').click();
  await expect(sheet).toHaveCount(0);
  await expect(action(page, 'connect')).toBeEnabled();
});
