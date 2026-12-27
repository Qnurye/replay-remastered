import { devices, type Page } from '@playwright/test';
import { REPORT_YEAR } from '../../src/lib/season';
import { action, enter, expect, test, turn } from './report';

test.use({ reducedMotion: 'reduce' });

function downloads(page: Page) {
  const files: string[] = [];
  page.on('download', file => files.push(file.suggestedFilename()));
  return files;
}

test('Save shares a PNG for the selected chapter and poster face, with no download on cancellation', async ({ page }) => {
  const files = downloads(page);
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      canShare: { value: ({ files }: ShareData) => files?.length === 1 && files[0].type === 'image/png' },
      share: { value: async ({ files }: ShareData) => {
        const state = document.documentElement.dataset;
        const image = files![0];
        state.file = image.name;
        if (state.cancel) throw new DOMException('Dismissed', 'AbortError');
        const digest = await crypto.subtle.digest('SHA-256', await image.arrayBuffer());
        state.png = Array.from(new Uint8Array(digest)).join('-');
      } },
    });
  });
  await enter(page);
  const chapterSave = action(page, 'poster-save');
  const root = page.locator('html');
  await chapterSave.click();
  await action(page, 'save-photo').click();
  await expect(root).toHaveAttribute('data-file', `replay-remastered-${REPORT_YEAR}-color-ribbon.png`);
  await expect(root).toHaveAttribute('data-png', /.+/);
  await action(page, 'sheet-close').click();
  const star = page.getByRole('link', { name: /GitHub/ });
  await expect(star).toHaveCount(0);
  await turn(page, 'share-poster');
  await expect(chapterSave).toHaveCount(0);
  const save = action(page, 'poster-share');
  await root.evaluate(node => node.setAttribute('data-cancel', 'true'));
  await save.click();
  await expect(root).toHaveAttribute('data-file', /share-poster.png/);
  await expect(save).toHaveAttribute('aria-busy', 'false');
  await expect(star).toHaveCount(0);
  await root.evaluate(node => node.removeAttribute('data-cancel'));
  const proof = page.locator('.poster .proof');
  const originalProof = await proof.boundingBox();
  const originalShare = await save.boundingBox();
  await save.click();
  await expect(root).toHaveAttribute('data-file', `replay-remastered-${REPORT_YEAR}-share-poster.png`);
  await expect(save).toHaveAttribute('aria-busy', 'false');
  await expect(star).toBeInViewport();
  await expect(star).toHaveAttribute('href', 'https://github.com/Qnurye/replay-remastered');
  expect(await proof.boundingBox()).toEqual(originalProof);
  expect(await save.boundingBox()).toEqual(originalShare);
  const dismiss = action(page, 'github-dismiss');
  await expect(dismiss).toBeInViewport({ ratio: 1 });
  expect((await dismiss.boundingBox())!.width).toBeGreaterThanOrEqual(44);
  await expect(action(page, 'poster-connect')).toBeHidden();
  await dismiss.click();
  await expect(star).toHaveCount(0);
  await expect(save).toBeFocused();
  await expect(action(page, 'poster-connect')).toBeVisible();
  expect(await proof.boundingBox()).toEqual(originalProof);
  const front = await root.getAttribute('data-png');
  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator('.poster button[value="b-front"]').click();
  await expect(save).toBeEnabled();
  const compactShare = await save.boundingBox();
  await save.click();
  await expect(save).toHaveAttribute('aria-busy', 'false');
  await expect(star).toBeInViewport({ ratio: 1 });
  await expect(dismiss).toBeInViewport({ ratio: 1 });
  expect(await save.boundingBox()).toEqual(compactShare);
  expect(await root.getAttribute('data-png')).not.toBe(front);
  await root.evaluate(node => {
    node.setAttribute('data-cancel', 'true');
    node.removeAttribute('data-file');
  });
  await save.click();
  await expect(root).toHaveAttribute('data-file', /share-poster.png/);
  await expect(save).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(files).toEqual([]);
});

test('a missing PNG callback cannot block sharing the selected poster face', async ({ page }) => {
  await page.clock.install();
  await enter(page);
  await turn(page, 'share-poster');
  const share = action(page, 'poster-share');
  await expect(share).toBeEnabled();
  await page.evaluate(() => {
    const state = document.documentElement.dataset;
    const encode = HTMLCanvasElement.prototype.toBlob;
    let signed: HTMLCanvasElement;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      if (this.width !== 1080 || this.height !== 1920) return encode.call(this, callback, type, quality);
      HTMLCanvasElement.prototype.toBlob = encode;
      signed = this;
      state.held = 'true';
      window.addEventListener('finish-png', () => encode.call(this, blob => {
        callback(blob);
        state.released = 'true';
      }, type, quality), { once: true });
    };
    Object.defineProperties(navigator, {
      canShare: { value: () => true },
      share: { value: async ({ files }: ShareData) => {
        const file = files![0];
        const reader = new FileReader();
        reader.onload = () => { state.same = String(reader.result === signed.toDataURL('image/png')); };
        reader.readAsDataURL(file);
        state.shared = String(Number(state.shared ?? 0) + 1);
      } },
    });
  });
  const root = page.locator('html');
  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator('.poster button[value="b-front"]').click();
  await expect(root).toHaveAttribute('data-held', 'true');
  await expect(page.locator('.poster .print')).toHaveAttribute('aria-busy', 'false');
  await page.clock.fastForward(2500);
  await expect(share).toBeEnabled();
  await share.click();
  await expect(root).toHaveAttribute('data-same', 'true');
  await page.locator('.poster button[value="a-front"]').click();
  await expect(share).toBeEnabled();
  await page.evaluate(() => window.dispatchEvent(new Event('finish-png')));
  await expect(root).toHaveAttribute('data-released', 'true');
  await expect(root).toHaveAttribute('data-shared', '1');
  await expect(share).toBeEnabled();
});

test('a blocked share keeps the original image ready for a second tap', async ({ page }) => {
  const files = downloads(page);
  await page.addInitScript(() => {
    let original: File | undefined;
    Object.defineProperties(navigator, {
      canShare: { value: () => true },
      share: { value: async ({ files }: ShareData) => {
        if (!original) {
          original = files![0];
          throw new DOMException('Gesture expired', 'NotAllowedError');
        }
        const hash = async (file: File) => String(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())));
        document.documentElement.dataset.reused = String(await hash(original) === await hash(files![0]));
      } },
    });
  });
  await enter(page);
  await action(page, 'poster-save').click();
  await action(page, 'save-photo').click();
  const preview = page.getByRole('dialog', { name: '保存图片' });
  await expect(preview).toContainText('长按图片保存');
  await preview.getByRole('button', { name: '分享' }).click();
  await expect(preview).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-reused', 'true');
  expect(files).toEqual([]);
});

test.describe('Android without file sharing', () => {
  test.use({ userAgent: devices['Pixel 7'].userAgent });

  test('shows a full PNG for long press and only downloads on request', async ({ page }) => {
    const files = downloads(page);
    await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: () => false }));
    await enter(page);
    const save = action(page, 'poster-save').and(page.getByRole('button'));
    await save.click();
    await action(page, 'save-photo').click();
    const preview = page.getByRole('dialog', { name: '保存图片' });
    const image = preview.getByRole('img', { name: '唱片架' });
    await expect(image).toBeInViewport({ ratio: 0.99 });
    await expect(image).toHaveJSProperty('naturalWidth', 1080);
    await expect(image).toHaveJSProperty('naturalHeight', 1920);
    await expect(preview.getByRole('button', { name: '分享' })).toHaveCount(0);
    expect(files).toEqual([]);
    const link = preview.getByRole('link', { name: '下载图片' });
    await expect(link).toHaveAttribute('href', (await image.getAttribute('src'))!);
    const [file] = await Promise.all([page.waitForEvent('download'), link.click()]);
    expect(file.suggestedFilename()).toBe(`replay-remastered-${REPORT_YEAR}-color-ribbon.png`);
    await preview.getByRole('button', { name: '关闭' }).click();
    await expect(preview).toHaveCount(0);
    await turn(page, 'top-song');
    await save.click();
    await expect(preview.getByRole('img', { name: '年度第一' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(preview).toHaveCount(0);
    expect(files).toHaveLength(1);
    await turn(page, 'share-poster');
    await expect(save).toHaveCount(0);
    await action(page, 'poster-share').click();
    await expect(preview.getByRole('img')).toHaveJSProperty('naturalWidth', 1080);
    const download = preview.getByRole('link', { name: '下载图片' });
    await expect(download).toHaveAttribute('download', `replay-remastered-${REPORT_YEAR}-share-poster.png`);
    expect(files).toHaveLength(1);
    await Promise.all([page.waitForEvent('download'), download.click()]);
    await preview.getByRole('button', { name: '关闭' }).click();
    await expect(page.getByRole('link', { name: /GitHub/ })).toBeInViewport();
  });
});
