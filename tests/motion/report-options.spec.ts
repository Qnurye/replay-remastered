import type { Page } from '@playwright/test';
import { openLogin } from './apple';
import { action, continueFromNotice, expect, test, turn } from './report';

test('the export guide shows local screenshots and downloads a reminder without opening the file picker', async ({ page }) => {
  await page.goto('/');
  await action(page, 'history-open').click();
  const guide = action(page, 'import-screens');
  await expect(guide).toHaveAttribute('aria-expanded', 'false');
  await guide.click();
  await expect(guide).toHaveAttribute('aria-expanded', 'true');
  const images = page.locator('.step-preview img');
  await expect(images).toHaveCount(4);
  await images.evaluateAll(nodes => Promise.all(nodes.map(node => (node as HTMLImageElement).decode())));
  const pending = page.waitForEvent('download');
  await action(page, 'import-reminder').click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe('apple-data-reminder.ics');
  expect(await download.failure()).toBeNull();
  await expect(page.locator('.reminder [role="status"]')).toContainText('Safari');
  await expect(action(page, 'import-upload')).toBeVisible();
});

async function silenceAudio(page: Page) {
  await page.addInitScript(() => {
    class SilentAudio extends EventTarget {
      currentTime = 0;
      src = '';
      play() {
        const state = document.documentElement.dataset;
        state.plays = String(Number(state.plays ?? 0) + 1);
        state.playing = this.src;
        return Promise.resolve();
      }
      pause() {
        delete document.documentElement.dataset.playing;
      }
      load() {}
      removeAttribute() {}
    }
    Object.assign(window, { Audio: SilentAudio, AudioContext: undefined, webkitAudioContext: undefined });
  });
}

test('a chart without previews offers no music switch in the notice or the report', async ({ page }) => {
  await silenceAudio(page);
  await openLogin(page);
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(page.locator('.entry-listen')).toHaveCount(0);
  await continueFromNotice(page);
  await expect(action(page, 'player-play')).toBeDisabled();
  await expect(page.locator('.chrome .listen-toggle')).toHaveCount(0);
  await expect(page.locator('.chrome .download')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-plays');
});

for (const optIn of [false, true]) {
  test('report playback only starts on request with entry opt-in ' + optIn, async ({ page }) => {
    await silenceAudio(page);
    await openLogin(page, 'previews');
    await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
    const entry = page.getByRole('alertdialog').getByRole('button', { name: '开启音乐' });
    await expect(entry).toBeEnabled();
    await expect(page.locator('.chrome .listen-toggle')).toHaveCount(0);
    await expect(entry).toHaveAttribute('aria-pressed', 'false');
    if (optIn) await entry.click();
    await expect(entry).toHaveAttribute('aria-pressed', String(optIn));
    const plays = () => page.locator('html').getAttribute('data-plays');
    expect(await plays()).toBeNull();
    await continueFromNotice(page);
    const toggle = page.locator('.chrome [data-action="preview-toggle"]');
    await expect(toggle).toHaveAttribute('aria-pressed', String(optIn));
    if (!optIn) {
      expect(await plays()).toBeNull();
      await toggle.click();
    }
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(await plays()).toBe('1');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(await plays()).toBe('1');
  });
}

test('an Apple chart without imported history plays catalog previews and disables play where Apple has none', async ({ page }) => {
  await silenceAudio(page);
  await openLogin(page);
  await page.route('https://api.music.apple.com/v1/catalog/**', route => {
    if (!new URL(route.request().url()).searchParams.has('relate')) return route.fallback();
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { data: [{ type: 'songs', id: '101', attributes: { name: 'Song 0', previews: [{ url: 'https://preview.invalid/catalog' }] } }] },
    });
  });
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await continueFromNotice(page);
  const card = page.locator('.now-playing');
  const play = action(page, 'player-play');
  await expect(card).toContainText('Song 0');
  await expect(page.locator('.chrome .listen-toggle')).toBeVisible();
  await expect(play).toBeEnabled();
  await play.click();
  await expect(action(page, 'player-pause')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-playing', 'https://preview.invalid/catalog');
  await expect(page.locator('html')).toHaveAttribute('data-plays', '1');
  await action(page, 'player-pause').click();
  await action(page, 'player-forward').click();
  await expect(card).toContainText('Song 1');
  await expect(page.locator('.chrome .listen-toggle')).toHaveCount(0);
  await expect(play).toBeDisabled();
  await expect(card).not.toContainText('#');
  await expect(page.locator('html')).toHaveAttribute('data-plays', '1');
  await turn(page, 'top-songs');
  const music = page.locator('.chrome .listen-toggle');
  await music.click();
  await expect(page.locator('html')).toHaveAttribute('data-playing', 'https://preview.invalid/catalog');
  await action(page, 'song-select').nth(1).click();
  await expect(music).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-playing');
  await action(page, 'song-select').first().click();
  await expect(music).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('html')).toHaveAttribute('data-plays', '2');
});
