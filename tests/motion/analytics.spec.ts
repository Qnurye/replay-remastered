import type { Page } from '@playwright/test';
import { counterSchema, type BrowserCounter } from '../../src/lib/counter-schema';
import { SITE_ORIGIN } from '../../src/lib/season';
import { channelLink } from '../../src/lib/short-links';
import { importOfflineHistory, openLogin } from './apple';
import { action, continueFromNotice, expect, test, turn } from './report';

test.use({ reducedMotion: 'reduce' });

async function capture(page: Page) {
  const events: BrowserCounter[] = [];
  await page.route(SITE_ORIGIN + '/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/c' && request.method() === 'POST') {
      expect(request.headers()['x-replay-delivery']).toBeTruthy();
      expect(request.headers()['x-replay-time']).toMatch(/^\d{13}$/);
      expect(request.postData()).not.toMatch(/sensitive|synthetic|Artist \d|Song \d|https?:|\.png/);
      events.push(counterSchema.parse(request.postDataJSON()));
      return route.fulfill({ status: 204 });
    }
    const home = url.pathname === '/' || channelLink(url.pathname);
    if (request.method() !== 'GET' || !(home || url.pathname.startsWith('/assets/'))) return route.abort();
    return route.fulfill({ path: home ? 'dist/index.html' : 'dist' + url.pathname });
  });
  return events;
}

function nextEvent(page: Page, name: BrowserCounter['event']) {
  return page.waitForResponse(response => response.url() === SITE_ORIGIN + '/c'
    && response.request().postDataJSON().event === name, { timeout: 15000 });
}

test('stopping a pending login reports cancellation and keeps the retry available', async ({ page }) => {
  await page.clock.install();
  const events = await capture(page);
  await openLogin(page, 'annual', SITE_ORIGIN + '/');
  await page.clock.fastForward(16_000);
  const done = nextEvent(page, 'connect_result');
  await action(page, 'connect-cancel').click();
  await done;
  expect(events.filter(event => event.event === 'connect_result')).toMatchObject([
    { result: 'auth-cancelled', auth_stage: 'authorize', auth_reason: 'cancelled' },
  ]);
  await expect(page.locator('.edge [role="status"]')).toContainText('已取消连接');
  await expect(action(page, 'retry')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-login-count', '1');
});

test('a mobile save and an explicit share keep separate outcomes throughout an Apple report', async ({ page }) => {
  const events = await capture(page);
  await page.addInitScript(() => {
    const { fillText } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (text.startsWith('replay.qnury.es')) document.documentElement.dataset.printed = text;
      fillText.call(this, text, ...args);
    };
    Object.defineProperties(navigator, {
      userActivation: { value: { isActive: true } },
      canShare: { value: () => true },
      share: { value: async () => {
        if (document.documentElement.dataset.cancel) throw new DOMException('sensitive', 'AbortError');
      } },
    });
  });
  await openLogin(page, 'monthly', SITE_ORIGIN + '/am?utm_source=rednote&utm_content=sensitive');
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await continueFromNotice(page);
  const save = nextEvent(page, 'poster_result');
  await action(page, 'poster-save').click();
  await expect(action(page, 'save-photo')).toBeEnabled();
  expect(events.some(event => event.event === 'poster_intent')).toBe(false);
  await action(page, 'save-photo').click();
  await save;
  await action(page, 'sheet-close').click();
  await expect(page.locator('html')).toHaveAttribute('data-printed', 'replay.qnury.es/am');
  await page.locator('html').evaluate(node => node.removeAttribute('data-printed'));
  expect(events.some(event => event.event === 'poster_share')).toBe(false);
  const meter = page.locator('.stage [role="progressbar"][aria-valuemax]');
  await turn(page, Number(await meter.getAttribute('aria-valuemax')));
  await page.locator('html').evaluate(node => node.dataset.cancel = 'true');
  const cancel = nextEvent(page, 'poster_result');
  await action(page, 'poster-share').click();
  await cancel;
  await page.locator('html').evaluate(node => node.removeAttribute('data-cancel'));
  const done = nextEvent(page, 'poster_result');
  const share = nextEvent(page, 'poster_share');
  await action(page, 'poster-share').click();
  await Promise.all([done, share]);
  await expect(page.locator('html')).toHaveAttribute('data-printed', 'replay.qnury.es/am');
  const views = events.filter(event => event.event === 'page_view');
  expect(views).toMatchObject([{ ref: 'xhs', ref_method: 'utm', entry: 'home' }]);
  const steps = events.filter(event => event.event === 'connect_progress');
  expect(steps.map(event => event.phase)).toEqual(expect.arrayContaining(['opening', 'auth', 'fetch', 'render']));
  const attempt_id = steps[0].attempt_id;
  expect(events.filter(event => event.event === 'connect_click')).toMatchObject([{ attempt_id }]);
  expect(events.filter(event => event.event === 'connect_result')).toMatchObject([{ attempt_id, result: 'success' }]);
  const intents = events.filter(event => event.event === 'poster_intent');
  expect(new Set(intents.map(event => event.export_id)).size).toBe(3);
  expect(events.filter(event => event.event === 'poster_result')).toMatchObject([
    { intent: 'save', surface: 'chapter', outcome: 'web-share', export_id: intents[0].export_id },
    { intent: 'share', surface: 'final', outcome: 'cancelled', export_id: intents[1].export_id },
    { intent: 'share', surface: 'final', outcome: 'web-share', export_id: intents[2].export_id },
  ]);
  expect(events.filter(event => event.event === 'poster_share')).toHaveLength(1);
  expect(events.every(event => event.page_id === views[0].page_id)).toBe(true);
  expect(events.every(event => event.link_code === 'am')).toBe(true);
});

test('a save with a missing script keeps the imported report, offers a reload and can be retried', async ({ page }) => {
  const events = await capture(page);
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: () => false }));
  const renderer = '**/assets/render-page-*.js';
  await page.route(renderer, route => route.fulfill({ status: 404 }));
  await page.goto(SITE_ORIGIN);
  await importOfflineHistory(page);
  await continueFromNotice(page);
  const save = action(page, 'poster-save');
  const failure = nextEvent(page, 'poster_export_error');
  await save.click();
  await action(page, 'save-photo').click();
  await failure;
  const notice = page.getByRole('dialog', { name: '部分网站文件加载失败。刷新页面会关闭当前报告。' });
  await expect(notice.getByRole('button', { name: '刷新页面' })).toBeInViewport({ ratio: 1 });
  await notice.getByRole('button', { name: '关闭' }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.locator('.slide-frame')).toHaveAttribute('data-slide', 'color-ribbon');
  await page.unroute(renderer);
  const retry = nextEvent(page, 'poster_result');
  await action(page, 'save-photo').click();
  await retry;
  await expect(page.getByRole('dialog', { name: '保存图片' }).getByRole('img')).toHaveJSProperty('naturalWidth', 1080);
  const intents = events.filter(event => event.event === 'poster_intent');
  expect(events.filter(event => event.event === 'poster_result')).toMatchObject([
    { source: 'local', intent: 'save', surface: 'chapter', outcome: 'failed', export_id: intents[0].export_id },
    { source: 'local', intent: 'save', surface: 'chapter', outcome: 'preview', export_id: intents[1].export_id },
  ]);
  expect(events.filter(event => event.event === 'poster_export_error')).toMatchObject([
    { source: 'local', stage: 'render', component: 'poster' },
  ]);
});

test('each arrow records one click and one turn from the current chapter', async ({ page }) => {
  const events = await capture(page);
  await page.goto(SITE_ORIGIN + '/?demo=crate');
  await continueFromNotice(page);
  for (const control of ['slide-next', 'slide-prev'] as const) {
    const navigation = page.waitForResponse(response => response.url() === SITE_ORIGIN + '/c'
      && response.request().postDataJSON().items?.some((item: { event: string }) => item.event === 'screen_navigation'));
    await action(page, control).tap();
    await navigation;
  }
  const items = events.flatMap(event => event.event === 'interaction_batch' ? event.items : []).sort((a, b) => a.seq - b.seq);
  expect(items.filter(item => item.event === 'ui_action' && item.control.startsWith('slide-'))).toMatchObject([
    { screen: 'color-ribbon', control: 'slide-next', element_kind: 'button' },
    { screen: 'top-song', control: 'slide-prev', element_kind: 'button' },
  ]);
  expect(items.filter(item => item.event === 'screen_navigation')).toMatchObject([
    { screen: 'color-ribbon', destination: 'top-song', method: 'button' },
    { screen: 'top-song', destination: 'color-ribbon', method: 'button' },
  ]);
});

test('automatic clicks exclude sensitive fields, scripted clicks and plain containers', async ({ page, browserName }) => {
  const events = await capture(page);
  const vital = browserName === 'chromium' ? nextEvent(page, 'web_vitals') : undefined;
  await page.goto(SITE_ORIGIN + '/?ref=v2ex&secret=sensitive');
  await expect(page.locator('.landing .question')).toBeVisible();
  await page.evaluate(() => {
    const panel = document.createElement('div');
    panel.id = 'fixture';
    panel.style.cssText = 'position:fixed;top:50px;left:5px;z-index:9999;background:white';
    panel.dataset.gesture = 'thread';
    panel.dataset.interactive = '';
    panel.innerHTML = '<button data-private>sensitive</button><button id="sensitive" aria-label="sensitive">sensitive</button><span>sensitive</span>';
    document.querySelector('#app')!.appendChild(panel);
    panel.querySelectorAll('button')[1].click();
  });
  await page.locator('#fixture button').first().click();
  await page.locator('#fixture span').click();
  const click = page.waitForResponse(response => response.url() === SITE_ORIGIN + '/c'
    && response.request().postDataJSON().items?.some((item: { control: string }) => item.control === 'unmarked'));
  await page.locator('#fixture button').last().click();
  await Promise.all([click, vital]);
  const actions = events.flatMap(event => event.event === 'interaction_batch' ? event.items : []);
  expect(actions.filter(item => item.event === 'ui_action')).toMatchObject([
    { control: 'unmarked', element_kind: 'button', position: 2, screen: 'landing' },
  ]);
  expect(events.find(event => event.event === 'page_view')).toMatchObject({ ref: 'v2ex', ref_method: 'link' });
});

for (const signal of ['globalPrivacyControl', 'doNotTrack']) {
  test(signal + ' disables all event delivery and clears pending browser state', async ({ page }) => {
    const events = await capture(page);
    await page.addInitScript(name => {
      Object.defineProperty(navigator, name, { value: name === 'doNotTrack' ? '1' : true });
      localStorage.setItem('replay-rewritten:visitor:v1', 'sensitive');
      sessionStorage.setItem('replay-rewritten:pending:v1', 'sensitive');
    }, signal);
    await page.goto(SITE_ORIGIN + '/');
    await expect(page.locator('.landing .question')).toBeVisible();
    await action(page, 'history-open').first().click();
    await expect(action(page, 'import-upload')).toBeVisible();
    expect(await page.evaluate(() => [
      localStorage.getItem('replay-rewritten:visitor:v1'), sessionStorage.getItem('replay-rewritten:pending:v1'),
    ])).toEqual([null, null]);
    expect(events).toEqual([]);
  });
}
