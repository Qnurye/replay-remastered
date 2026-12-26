import type { Page } from '@playwright/test';
import { sessionKey } from '../../src/lib/api/saved-apple-session';
import { openLogin, prepareLogin } from './apple';
import { action, continueFromNotice, expect, frames, test } from './report';

const report = (page: Page) => page.locator('main.canvas .slide-frame');
const openSheet = (page: Page, screen: string) => page.locator(`.sheet[data-screen="${screen}"][data-state="open"]`);
const savedSession = (page: Page) => page.evaluate(key => localStorage.getItem(key), sessionKey);
const dispatch = (page: Page, name: string) => page.evaluate(type => { window.dispatchEvent(new Event(type)); }, name);

async function connect(page: Page, login: number) {
  await action(page, 'connect').click();
  await expect(page.locator('html')).toHaveAttribute('data-login-count', String(login));
  await dispatch(page, 'accept-login');
  await expect(report(page)).toHaveAttribute('data-slide', 'color-ribbon');
  if (login === 1) await continueFromNotice(page);
  await expect(page.locator('.launch')).toHaveCount(0);
  expect(await savedSession(page)).not.toBeNull();
}

async function chooseFromMenu(page: Page, control: 'history-open' | 'sign-out') {
  await action(page, 'menu-open').click();
  await openSheet(page, 'menu').locator(`[data-action="${control}"]`).click();
}

async function expectSignedOut(page: Page) {
  await expect(page.locator('.landing')).toBeVisible();
  await expect(action(page, 'connect')).toBeVisible();
  await expect(report(page)).toHaveCount(0);
  await expect(page.locator('.sheet')).toHaveCount(0);
  expect(await page.evaluate(() => document.body.style.overflow + document.body.style.pointerEvents)).toBe('');
  expect(await savedSession(page)).toBeNull();
}

test('signing out from the report menu returns home and allows a new connection', async ({ page }) => {
  await prepareLogin(page);
  await connect(page, 1);
  await chooseFromMenu(page, 'history-open');
  await openSheet(page, 'import-guide').locator('[data-action="sheet-close"]').click();
  await expect(page.locator('.sheet')).toHaveCount(0);
  await chooseFromMenu(page, 'sign-out');
  await expectSignedOut(page);
  await connect(page, 2);
});

test('signing out in another tab cancels the waiting report before it can fetch listening data', async ({ page }) => {
  const script = '**/assets/StoryShell-*.js';
  const style = '**/assets/report-*.css';
  let release!: () => void;
  const download = new Promise<void>(resolve => { release = resolve; });
  for (const asset of [script, style]) {
    await page.route(asset, async route => {
      await download;
      await route.continue();
    });
  }
  const lookups: string[] = [];
  page.on('request', request => {
    if (request.url().startsWith('https://api.music.apple.com/')) lookups.push(request.url());
  });
  const other = await page.context().newPage();
  try {
    const requested = Promise.all([page.waitForRequest(script), page.waitForRequest(style)]);
    await openLogin(page);
    await requested;
    await dispatch(page, 'accept-login');
    await page.waitForFunction(key => !!localStorage.getItem(key), sessionKey);
    await expect(page.locator('.landing')).toHaveCount(0);
    await other.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<title>Replay</title>' }));
    await other.goto(page.url());
    await other.evaluate(key => localStorage.removeItem(key), sessionKey);
    await expect(page.locator('.launch')).toHaveCount(0);
    await expectSignedOut(page);
    const delivered = Promise.all([page.waitForResponse(script), page.waitForResponse(style)]);
    release();
    await Promise.all((await delivered).map(response => response.finished()));
    await frames(page, 4);
    expect(lookups).toEqual([]);
    await expectSignedOut(page);
    await expect(page.locator('dialog.reload[open]')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-login-count', '1');
  } finally {
    release();
    await other.close();
  }
});

test('signing out does not wait for Apple and a late answer keeps the next report', async ({ page }) => {
  await prepareLogin(page);
  await page.addInitScript(() => {
    const kit = Reflect.get(window, 'MusicKit');
    const { configure } = kit;
    kit.configure = async () => ({
      ...await configure(),
      unauthorize: () => new Promise<void>(resolve => {
        document.documentElement.dataset.signOut = 'pending';
        window.addEventListener('finish-sign-out', () => {
          document.documentElement.dataset.signOut = 'finished';
          resolve();
        }, { once: true });
      }),
    });
  });
  await page.reload();
  await connect(page, 1);
  await chooseFromMenu(page, 'sign-out');
  await expectSignedOut(page);
  await connect(page, 2);
  await expect(page.locator('html')).toHaveAttribute('data-sign-out', 'pending');
  await dispatch(page, 'finish-sign-out');
  await expect(page.locator('html')).toHaveAttribute('data-sign-out', 'finished');
  await frames(page, 4);
  await expect(report(page)).toHaveAttribute('data-slide', 'color-ribbon');
  expect(await savedSession(page)).not.toBeNull();
  await action(page, 'menu-open').click();
  await expect(openSheet(page, 'menu').locator('[data-action="sign-out"]')).toBeVisible();
});
