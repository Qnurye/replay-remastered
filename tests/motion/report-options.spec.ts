import { openLogin } from './apple';
import { action, continueFromNotice, expect, test } from './report';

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

for (const optIn of [false, true]) {
  test('report playback only starts on request with entry opt-in ' + optIn, async ({ page }) => {
    await page.addInitScript(() => {
      class SilentAudio extends EventTarget {
        currentTime = 0;
        src = '';
        play() {
          const state = document.documentElement.dataset;
          state.plays = String(Number(state.plays ?? 0) + 1);
          return Promise.resolve();
        }
        pause() {}
        load() {}
        removeAttribute() {}
      }
      Object.assign(window, { Audio: SilentAudio, AudioContext: undefined, webkitAudioContext: undefined });
    });
    await openLogin(page, 'previews');
    await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
    const entry = page.getByRole('alertdialog').getByRole('checkbox');
    await expect(entry).toBeEnabled();
    await expect(entry).not.toBeChecked();
    if (optIn) await entry.check();
    const plays = () => page.locator('html').getAttribute('data-plays');
    expect(await plays()).toBeNull();
    await continueFromNotice(page);
    const toggle = action(page, 'preview-toggle');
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
