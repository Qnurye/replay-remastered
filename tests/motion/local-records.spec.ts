import type { Page } from '@playwright/test';
import { REPORT_YEAR } from '../../src/lib/season';
import { importOfflineHistory, openLogin, prepareLogin } from './apple';
import { action, continueFromNotice, expect, frames, test } from './report';

const sheet = (page: Page) => page.locator('.sheet[data-screen^="import-"][data-state="open"]');

const csv = [
  'Date Played,Play Duration Milliseconds,Track Description,Play Count',
  ...Array.from({ length: 12 }, (_, i) => [REPORT_YEAR * 10000 + (i + 1) * 100 + 15, 180000, `Artist ${i} - Song ${i}`, 3].join(',')),
].join('\n');

async function openRecords(page: Page, entering = true) {
  if (entering) await continueFromNotice(page);
  await action(page, 'menu-open').click();
  await action(page, 'history-open').click();
  await expect(page.locator('.existing')).toBeVisible();
}

async function drag(page: Page, selector: string, type: 'dragover' | 'dragleave' | 'drop', name?: string) {
  return page.locator(selector).evaluate((node, { type, name, csv }) => {
    const dataTransfer = new DataTransfer();
    if (name) dataTransfer.items.add(new File([csv], name, { type: 'text/csv' }));
    else dataTransfer.setData('text/plain', 'Song');
    const event = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer });
    node.dispatchEvent(event);
    return event.defaultPrevented;
  }, { type, name, csv });
}

function watchCatalog(page: Page) {
  const requests: string[] = [];
  page.on('request', request => {
    if (/^https:\/\/(api|amp-api)\.music\.apple\.com\/.*\/catalog\//.test(request.url())) requests.push(request.url());
  });
  return requests;
}

test('shows time, plays and coverage first and keeps the other figures behind one control', async ({ page }) => {
  await prepareLogin(page);
  await importOfflineHistory(page);
  await openRecords(page);
  const records = page.locator('.existing');
  await expect(records.locator('.headline dt')).toHaveText(['总时长', '共播放']);
  await expect(records.locator('.coverage dt')).toHaveText([/封面/, /曲目信息/]);
  await expect(records.locator('.stats')).toHaveCount(0);
  await expect(action(page, 'import-lookup')).toHaveCount(0);
  await expect(action(page, 'import-guide')).toHaveCount(0);
  await expect(page.locator('.chart-summary [data-action="connect"]')).toBeVisible();
  await action(page, 'facts-more').click();
  await expect(action(page, 'facts-more')).toHaveAttribute('aria-expanded', 'true');
  await expect(action(page, 'import-lookup')).toBeVisible();
  await expect(action(page, 'import-guide')).toBeVisible();
  await expect(records.locator('.stats dt')).toHaveText(['听得最久的一天', '收听天数', '最长连听']);
  await expect(records.locator('.details')).toContainText('艺人、专辑、流派、发行年和曲长');
  await action(page, 'facts-more').click();
  await expect(records.locator('.stats')).toHaveCount(0);
  await expect(action(page, 'import-guide')).toHaveCount(0);
  await expect(action(page, 'import-lookup')).toHaveCount(0);
});

test('leads with the record count when the file has no durations', async ({ page }) => {
  await prepareLogin(page);
  await importOfflineHistory(page, csv.replace('Play Duration Milliseconds', 'Unused'));
  await openRecords(page);
  const headline = page.locator('.existing .headline');
  await expect(headline.locator('dt')).toHaveCount(1);
  await expect(headline.locator('dd')).toContainText('36');
  await expect(page.locator('.existing')).not.toContainText('总时长');
});

test('clearing takes a second, separate button and can be backed out of', async ({ page }) => {
  await prepareLogin(page);
  await importOfflineHistory(page);
  await openRecords(page);
  const arm = action(page, 'import-clear-arm');
  const clear = action(page, 'import-clear');
  await expect(arm).toHaveAccessibleName('清除已导入记录');
  await arm.dblclick();
  await expect(clear).toHaveCount(0);
  await expect(page.locator('.existing')).toBeVisible();
  await arm.click();
  await expect(arm).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.confirm')).toContainText('重新导入');
  await clear.click();
  await expect(page.locator('.sheet')).toHaveCount(0);
  await expect(page.locator('.landing')).toBeVisible();
});

for (const width of [390, 1100]) {
  test('the title and records share one scroll area that reaches the top edge at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await prepareLogin(page);
    await importOfflineHistory(page);
    await openRecords(page);
    await action(page, 'facts-more').click();
    await frames(page, 3);
    const box = (await sheet(page).boundingBox())!;
    const body = page.locator('.sheet-body');
    expect((await body.boundingBox())!.y - box.y).toBeLessThanOrEqual(2);
    const title = sheet(page).locator('.sheet-title');
    const close = sheet(page).locator('[data-action="sheet-close"]');
    const resting = (await close.boundingBox())!;
    const heading = (await title.boundingBox())!;
    if (width < 720) {
      const grabber = (await close.locator('.grabber').boundingBox())!;
      expect(heading.y).toBeGreaterThan(grabber.y + grabber.height + 8);
    } else {
      await expect(sheet(page).locator('.sheet-handle, .grabber')).toHaveCount(0);
      await expect(close.locator('svg')).toBeVisible();
      expect(heading.x + heading.width).toBeLessThanOrEqual(resting.x);
    }
    expect(await sheet(page).evaluate(node => {
      node.scrollTo(40, 40);
      return [node.scrollLeft, node.scrollTop];
    })).toEqual([0, 0]);
    await body.evaluate(node => node.scrollTo(0, node.scrollHeight));
    await expect(title).not.toBeInViewport();
    expect(await close.boundingBox()).toEqual(resting);
    await expect(action(page, 'import-guide')).toBeInViewport({ ratio: 0.98 });
    await close.click();
    await expect(page.locator('.sheet')).toHaveCount(0);
    await action(page, 'menu-open').click();
    const menu = page.locator('.sheet[data-screen="menu"][data-state="open"]');
    const head = (await menu.locator('.sheet-head').boundingBox())!;
    expect((await menu.locator('.sheet-body').boundingBox())!.y).toBeGreaterThanOrEqual(head.y + head.height - 1);
  });
}

test.describe('with a mouse', () => {
  test.use({ viewport: { width: 1100, height: 844 }, isMobile: false, hasTouch: false });

  test('a file dropped anywhere on the import step follows the offline choice', async ({ page }) => {
    const requests = watchCatalog(page);
    await prepareLogin(page);
    await action(page, 'history-open').click();
    expect(await drag(page, '.lead', 'dragover', 'plays.csv')).toBe(false);
    await action(page, 'import-upload').click();
    await expect(page.locator('.tier-b-step')).toHaveCount(1);
    const lookups = page.locator('.catalog input');
    await expect(lookups.first()).toBeChecked();
    await expect(lookups.last()).not.toBeChecked();
    await lookups.first().uncheck();
    await expect(lookups).toHaveCount(1);
    const zone = page.locator('.dropzone');
    await expect(zone).toContainText('拖放');
    expect(await drag(page, '.catalog', 'dragover')).toBe(false);
    await expect(zone).not.toHaveClass(/is-dragging/);
    expect(await drag(page, '.catalog', 'dragover', 'plays.csv')).toBe(true);
    await expect(zone).toHaveClass(/is-dragging/);
    await drag(page, '.tier-b-step', 'dragleave', 'plays.csv');
    await expect(zone).not.toHaveClass(/is-dragging/);
    expect(await drag(page, '.catalog', 'drop', 'plays.csv')).toBe(true);
    await openRecords(page);
    await expect(page.locator('.existing-file')).toHaveText('plays.csv');
    expect(requests).toEqual([]);
  });
});

test('a rejected file explains the problem and the picker accepts another', async ({ page }) => {
  await prepareLogin(page);
  await action(page, 'history-open').click();
  await action(page, 'import-upload').click();
  await page.locator('.catalog input').first().uncheck();
  const file = page.locator('.sheet input[type=file]');
  await file.setInputFiles({ name: 'notes.csv', mimeType: 'text/csv', buffer: Buffer.from('nothing here') });
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(file).toBeEnabled();
  await file.setInputFiles({ name: 'plays.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await openRecords(page);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('looking up covers by title waits for its own button and reports progress there', async ({ page }) => {
  const requests = watchCatalog(page);
  await prepareLogin(page);
  await importOfflineHistory(page);
  await openRecords(page);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('https://api.music.apple.com/**', async route => {
    await gate;
    await route.fulfill({ json: { results: {} }, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  try {
    const lookup = action(page, 'import-lookup');
    await action(page, 'facts-more').click();
    await expect(lookup).toContainText('发给 Apple');
    expect(requests).toEqual([]);
    await lookup.click();
    await expect(page.locator('.chart-summary [role="status"]')).toContainText('正在获取封面');
    await expect(page.locator('.drop-title')).not.toContainText('正在');
    await expect(page.locator('.sheet input[type=file]')).toBeDisabled();
    await expect(action(page, 'import-clear-arm')).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.getByRole('alert')).toContainText('原有记录已保留', { timeout: 20_000 });
  await expect(page.locator('.sheet input[type=file]')).toBeEnabled();
  expect(requests.length).toBeGreaterThan(0);
});

test('merged records drop the connect action and count shared songs in the details', async ({ page }) => {
  await openLogin(page, { coverColors: [], albums: [0, 1, 2, 3, 4] });
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await expect(page.locator('.launch')).toHaveCount(0);
  await continueFromNotice(page);
  await action(page, 'menu-open').click();
  await importOfflineHistory(page);
  await expect(page.locator('.sheet')).toHaveCount(0);
  await openRecords(page, false);
  await expect(page.locator('.chart-summary [data-action="connect"]')).toHaveCount(0);
  await expect(page.locator('.coverage dd').first()).toContainText('5');
  await action(page, 'facts-more').click();
  await expect(page.locator('.details')).toContainText('已合并 5 首重复歌曲');
});
