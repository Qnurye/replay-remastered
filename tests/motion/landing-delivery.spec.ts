import { LOCALE_LIST, STARTUP_MESSAGES } from '../../src/lib/i18n/messages';
import { action, enter, expect, test } from './report';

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
  await action(page, 'history-open').click();
  await expect(page.locator('.steps li')).toHaveCount(4);
  await action(page, 'import-upload').click();
  await expect(page.locator('.sheet input[type=file]')).toBeEnabled();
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

test('report loads only the requested languages and keeps the current one until a switch completes', async ({ page }) => {
  const loaded: string[] = [];
  page.on('request', request => {
    const match = reportLocale.exec(request.url());
    if (match) loaded.push(match[1]);
  });
  await enter(page);
  expect(loaded).toEqual(['zh']);
  const dock = page.locator('.dock-pill[role="progressbar"]');
  const original = await dock.getAttribute('aria-label');
  await action(page, 'menu-open').click();
  await action(page, 'language-open').click();
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(reportLocale, async route => {
    await pending;
    await route.continue();
  });
  const french = page.locator('[data-action="language-select"][lang="fr"]');
  try {
    await french.click();
    await expect(french).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    await expect(dock).toHaveAttribute('aria-label', original!);
  } finally {
    release();
  }
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(dock).not.toHaveAttribute('aria-label', original!);
  await expect(dock).not.toHaveAttribute('aria-label', 'common.readingProgress');
  await action(page, 'language-open').click();
  await page.locator('[data-action="language-select"][lang="zh-CN"]').click();
  await expect(dock).toHaveAttribute('aria-label', original!);
  expect(loaded).toEqual(['zh', 'fr']);
});

test('collapsing the language list cancels an in-flight change', async ({ page }) => {
  await enter(page);
  await action(page, 'menu-open').click();
  await action(page, 'language-open').click();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(reportLocale, async route => {
    await gate;
    await route.continue();
  });
  const choice = page.locator('[data-action="language-select"][lang="es"]');
  const request = page.waitForResponse(reportLocale);
  try {
    await choice.click();
    await expect(choice).toHaveAttribute('aria-busy', 'true');
    await action(page, 'language-open').click();
  } finally {
    release();
  }
  await (await request).finished();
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
