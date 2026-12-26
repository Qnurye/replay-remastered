import type { Page } from '@playwright/test';
import { sessionKey } from '../../src/lib/api/saved-apple-session';
import { action, expect, test } from './report';

const apple = 'https://authorize.music.apple.com';

test.use({ contextOptions: { reducedMotion: 'reduce' } });

async function openHome(page: Page) {
  const context = page.context();
  const headers = { 'Access-Control-Allow-Origin': '*' };
  await context.route('https://**', route => route.abort());
  for (const target of [context, page]) {
    await target.route(apple + '/**', route => route.fulfill({ contentType: 'text/html', body: '<title>Apple Music</title>' }));
    await target.route('https://api.music.apple.com/**', route => route.fulfill({ json: { data: [] }, headers }));
    await target.route('**/token', route => route.fulfill({ json: { token: 'demo', expiresIn: 120 } }));
  }
  await context.addInitScript(origin => {
    const target = 'apple-music-service-view';
    const authorize = async () => {
      if (window.name === target) return undefined;
      return new Promise(resolve => {
        const popup = window.open(origin + '/woa', target, 'width=650,height=650');
        window.addEventListener('message', event => {
          if (event.origin === origin && event.source === popup) resolve(event.data);
        });
      });
    };
    Object.assign(window, { MusicKit: { configure: async () => ({ authorize }) } });
  }, apple);
  await page.goto('/');
}

async function openApple(page: Page) {
  const [popup] = await Promise.all([page.waitForEvent('popup'), action(page, 'connect').first().click()]);
  await popup.waitForURL(apple + '/**');
  return popup;
}

test('the tab Apple opened can sign in after it navigates back to Replay', async ({ page, baseURL }) => {
  await openHome(page);
  const tab = await openApple(page);
  await tab.evaluate(home => { location.href = home; }, baseURL! + '/');
  await expect(tab.locator('.landing .question')).toBeVisible();
  expect(await tab.evaluate(() => window.name)).toBe('apple-music-service-view');
  const popup = await openApple(tab);
  await popup.evaluate(origin => window.opener.postMessage('synthetic', origin), new URL(tab.url()).origin);
  await tab.waitForFunction(key => JSON.parse(localStorage.getItem(key) ?? '{}').musicUserToken === 'synthetic', sessionKey);
});
