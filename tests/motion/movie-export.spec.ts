import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { BufferSource, Input, MP4 } from 'mediabunny';
import { REPORT_YEAR } from '../../src/lib/season';
import { movieConfig } from '../../src/lib/poster/movie/config';
import { importOfflineHistory, openLogin } from './apple';
import { action, continueFromNotice, enter, expect, frames, test, turn } from './report';

test.use({ reducedMotion: 'reduce' });

async function inspectFrames(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
    const { fillText } = CanvasRenderingContext2D.prototype;
    const preview = new Set<string>();
    const movie = new Set<string>();
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      const { width, height } = this.canvas;
      const target = width === 720 && height === 900 ? movie : width === 576 && height === 720 ? preview : null;
      if (target && !target.has(text)) {
        target.add(text);
        document.documentElement.dataset[target === movie ? 'movie' : 'preview'] = [...target].join('|');
      }
      fillText.call(this, text, ...args);
    };
  });
}

async function enablePreview(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
    Object.defineProperty(window, 'VideoEncoder', { value: class {
      static isConfigSupported() { return Promise.resolve({ supported: true }); }
    } });
    if (!window.VideoFrame) Object.defineProperty(window, 'VideoFrame', { value: class {} });
  });
}

async function requireEncoder(page: Page) {
  const available = await page.evaluate(async config => typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' && (await VideoEncoder.isConfigSupported(config)).supported, movieConfig);
  test.skip(!available, 'This browser has no H.264 encoder');
}

for (const width of [390, 1280]) {
  test(`download preview keeps a keyboard exit without a visible cross at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await enablePreview(page);
    await enter(page);
    const save = action(page, 'poster-save');
    await save.focus();
    await page.keyboard.press('Enter');
    const sheet = page.locator('[data-screen="poster-preview"]');
    await expect(sheet).toBeFocused();
    await expect(sheet.locator('.sheet-close')).toHaveCount(0);
    await expect(sheet.getByRole('button', { name: '关闭', exact: true })).toHaveCount(1);
    await expect(sheet.locator('.handle-close')).toHaveCount(width < 720 ? 1 : 0);
    await expect(action(page, 'save-photo')).toBeEnabled();
    await page.keyboard.press('Shift+Tab');
    await expect(sheet.locator(':focus')).toHaveCount(1);
    await page.keyboard.press('Tab');
    await expect(sheet.locator(':focus')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(save).toBeFocused();
  });
}

async function checkFile(page: Page, chapter: string, seconds: number) {
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 35_000 }),
    action(page, 'save-video').click(),
  ]);
  expect(file.suggestedFilename()).toBe(`replay-remastered-${REPORT_YEAR}-${chapter}.mp4`);
  const input = new Input({ formats: [MP4], source: new BufferSource(await readFile(await file.path())) });
  try {
    expect(await input.getAudioTracks()).toHaveLength(0);
    const track = await input.getPrimaryVideoTrack();
    expect(track?.codec).toBe('avc');
    expect([track?.displayWidth, track?.displayHeight]).toEqual([720, 900]);
    expect(await input.computeDuration()).toBeCloseTo(seconds, 2);
    const stats = await track!.computePacketStats();
    expect(stats.packetCount).toBe(seconds * 30);
    expect(stats.averagePacketRate).toBeCloseTo(30, 2);
  } finally {
    input.dispose();
  }
}

test('the selected Apple chart track opens the movie and the encoder is only requested on save', async ({ page }) => {
  const chunks: string[] = [];
  page.on('request', request => {
    if (/\/assets\/encode-.*\.js/.test(request.url())) chunks.push(request.url());
  });
  await inspectFrames(page);
  await openLogin(page, { coverColors: ['cc3311', '113355', '152853', '026543'] });
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await continueFromNotice(page);
  await requireEncoder(page);
  const dial = page.locator('[data-gesture=ribbon-dial]');
  await dial.press('Home');
  await expect(dial).toHaveAttribute('aria-valuetext', /Song 0,/);
  await action(page, 'poster-save').click();
  const preview = action(page, 'movie-preview');
  await expect(preview).toHaveAccessibleName('播放预览');
  await expect(page.locator('html')).toHaveAttribute('data-preview', /Song 0\|Artist 0\|#01/);
  const rgb = await preview.locator('canvas').first().evaluate(canvas => {
    const ctx = (canvas as HTMLCanvasElement).getContext('2d')!;
    return Array.from(ctx.getImageData(ctx.canvas.width / 2, ctx.canvas.height / 2, 1, 1).data);
  });
  expect(rgb).toEqual([204, 51, 17, 255]);
  expect(chunks).toEqual([]);
  await checkFile(page, 'color-ribbon', 6.8);
  expect(chunks).toHaveLength(1);
  await expect(page.locator('html')).toHaveAttribute('data-movie', /Song 0\|Artist 0\|#01.*Song 5\|Artist 5\|#06/);
});

test('the shelf steps through a repeated album one song at a time but the preview reaches other covers', async ({ page }) => {
  await inspectFrames(page);
  await enablePreview(page);
  await openLogin(page, {
    albums: Array.from({ length: 48 }, (_, index) => Math.max(0, index - 24)),
    coverColors: ['21465b', 'cc4b2c', '496d5e', 'e3b585', '4385ab', 'b02a54'],
  });
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await continueFromNotice(page);
  const dial = page.locator('[data-gesture=ribbon-dial]');
  await dial.press('Home');
  await dial.press('ArrowRight');
  await expect(dial).toHaveAttribute('aria-valuetext', '#2 Song 1, Artist 0');
  await action(page, 'poster-save').click();
  const preview = action(page, 'movie-preview');
  await expect(preview).toHaveAccessibleName('播放预览');
  await expect(page.locator('html')).toHaveAttribute('data-preview', /Song 1\|Artist 0\|#02/);
  await preview.click();
  await expect(page.locator('html')).toHaveAttribute('data-preview', /Artist [1-9]\d*\|#(2[6-9]|[34]\d)/);
});

test('the comparison movie starts at the selected split and uses both tracks and their actual release gap', async ({ page }) => {
  await inspectFrames(page);
  await openLogin(page, { coverColors: ['cc3311', '113355'] });
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await continueFromNotice(page);
  await requireEncoder(page);
  await turn(page, 5);
  await expect(page.locator('[data-slide="new-vs-old"]')).toBeVisible();
  const slider = page.locator('[data-gesture=compare-slider]');
  await slider.press('End');
  await expect(slider).toHaveAttribute('aria-valuenow', '12');
  const names = await page.locator('.card-title').allTextContents();
  const years = await page.locator('.card-year').allTextContents();
  expect(names).toHaveLength(2);
  const gap = String(Math.abs(Number(years[0]) - Number(years[1])));
  await action(page, 'poster-save').click();
  const preview = action(page, 'movie-preview');
  await expect(preview).toHaveAccessibleName('播放预览');
  const pixels = await preview.locator('canvas').first().evaluate(node => {
    const ctx = (node as HTMLCanvasElement).getContext('2d')!;
    const scale = ctx.canvas.width / 400;
    return [80, 66 + 268 * 0.12, 200].map(x => Array.from(ctx.getImageData(x * scale, 254 * scale, 1, 1).data));
  });
  expect(pixels).toEqual([[204, 51, 17, 255], [255, 255, 255, 255], [17, 51, 85, 255]]);
  await checkFile(page, 'new-vs-old', 6.2);
  for (const output of ['data-preview', 'data-movie']) {
    const text = await page.locator('html').getAttribute(output);
    expect(text?.split('|')).toEqual(expect.arrayContaining([...names, ...years, gap]));
  }
});

test('the download sheet keeps video visible across hover and focus and maintains a solid primary action', async ({ page }) => {
  await enablePreview(page);
  await enter(page);
  await action(page, 'poster-save').click();
  const photo = action(page, 'save-photo');
  const video = action(page, 'save-video');
  const preview = page.locator('.viewport');
  await expect(video).toBeEnabled();
  await expect(photo).toBeEnabled();
  await expect(photo).toHaveAccessibleName('保存图片');
  await expect(photo).toHaveText('');
  const rect = (await photo.boundingBox())!;
  expect(rect.width).toBeCloseTo(rect.height, 0);
  expect(rect.width).toBeGreaterThanOrEqual(44);
  await expect(page.locator('.stage')).toHaveCSS('filter', 'none');
  await expect(video).toHaveCSS('background-color', 'rgb(17, 17, 20)');
  await photo.hover();
  await frames(page, 15);
  await expect(preview).toHaveAttribute('data-kind', 'video');
  await photo.focus();
  await frames(page, 15);
  await expect(preview).toHaveAttribute('data-kind', 'video');
  await expect(video).toHaveCSS('background-color', 'rgb(17, 17, 20)');
});

test.describe('with motion', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the movie preview loops by itself with no playback button and resumes after a photo peek', async ({ page }) => {
    await enablePreview(page);
    await enter(page);
    await action(page, 'poster-save').click();
    const viewport = page.locator('.viewport');
    const movie = viewport.getByRole('img', { name: '唱片架' }).and(page.locator('.preview'));
    await expect(movie).toBeVisible();
    await expect(viewport).toHaveAttribute('data-kind', 'video');
    await expect(viewport.getByRole('button')).toHaveCount(0);
    await expect(viewport.locator('svg, [data-glass-lens]')).toHaveCount(0);
    const loop = await movie.locator('canvas').evaluate(async node => {
      const { width, height } = node as HTMLCanvasElement;
      const small = new OffscreenCanvas(48, 60);
      const ctx = small.getContext('2d', { willReadFrequently: true })!;
      const read = () => {
        ctx.drawImage(node as HTMLCanvasElement, 0, 0, width, height, 0, 0, 48, 60);
        return ctx.getImageData(0, 0, 48, 60).data;
      };
      const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
      const samples: { time: number; pixels: Uint8ClampedArray }[] = [];
      const start = performance.now();
      while (performance.now() - start < 9_500) {
        samples.push({ time: performance.now() - start, pixels: read() });
        await wait(100);
      }
      const difference = (a: Uint8ClampedArray, b: Uint8ClampedArray) =>
        a.reduce((sum, value, index) => sum + Math.abs(value - b[index]), 0) / a.length;
      const nearest = (time: number) => samples.reduce((best, sample) =>
        Math.abs(sample.time - time) < Math.abs(best.time - time) ? sample : best);
      const cycle = 6800;
      const starts = samples.filter(sample => sample.time + cycle < samples.at(-1)!.time);
      return {
        repeat: starts.reduce((sum, sample) => sum + difference(sample.pixels, nearest(sample.time + cycle).pixels), 0) / starts.length,
        travel: Math.max(...samples.map(sample => difference(sample.pixels, samples[0].pixels))),
      };
    });
    expect(loop.travel).toBeGreaterThan(8);
    expect(loop.repeat).toBeLessThan(loop.travel / 4);
    const photo = action(page, 'save-photo');
    await expect(photo).toBeEnabled();
    await photo.dispatchEvent('pointerdown', { pointerType: 'touch' });
    await expect(viewport).toHaveAttribute('data-kind', 'image');
    await photo.dispatchEvent('pointerup', { pointerType: 'touch' });
    await expect(viewport).toHaveAttribute('data-kind', 'video');
    expect(await movie.locator('canvas').evaluate(async node => {
      const canvas = node as HTMLCanvasElement;
      const first = canvas.toDataURL();
      for (let i = 0; i < 40; i++) {
        await new Promise(resolve => setTimeout(resolve, 100));
        if (canvas.toDataURL() !== first) return true;
      }
      return false;
    })).toBe(true);
  });
});

test('the selected portrait side starts the exported flip and returns focus to the trigger', async ({ page }) => {
  await inspectFrames(page);
  await enter(page);
  await requireEncoder(page);
  await turn(page, 'identity');
  const title = await page.locator('.persona .title').innerText();
  const flip = action(page, 'identity-flip');
  await flip.click();
  await expect(flip).toHaveAttribute('aria-pressed', 'true');
  const song = (await page.locator('.face.is-shown .readout-name').innerText()).trim();
  await action(page, 'poster-save').click();
  await expect(action(page, 'save-video')).toBeEnabled();
  expect(await page.locator('html').getAttribute('data-preview')).toContain(song);
  expect(await page.locator('html').getAttribute('data-preview')).not.toContain(title);
  await checkFile(page, 'identity', 6);
  const movie = await page.locator('html').getAttribute('data-movie');
  expect(movie).toContain(song);
  expect(movie).not.toContain(title);
  expect(movie).toMatch(/B 面.*A 面/);
  await page.keyboard.press('Escape');
  await expect(action(page, 'poster-save')).toBeFocused();
  await expect(flip).toHaveAttribute('aria-pressed', 'true');
});

test('expired activation keeps the encoded MP4 for sharing and dismissal does not download it', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      userActivation: { value: { get isActive() { return !!document.documentElement.dataset.active; } } },
      canShare: { value: ({ files }: ShareData) => files?.[0]?.type === 'video/mp4' },
      share: { value: async ({ files }: ShareData) => {
        const file = files![0];
        document.documentElement.dataset.shared = [file.type, file.name, file.size].join(' ');
        throw new DOMException('Dismissed', 'AbortError');
      } },
    });
  });
  const downloads: string[] = [];
  page.on('download', file => downloads.push(file.suggestedFilename()));
  await enter(page);
  await requireEncoder(page);
  await action(page, 'poster-save').click();
  const video = action(page, 'save-video');
  await video.click();
  await expect(video).toHaveText('分享视频', { timeout: 35_000 });
  await page.evaluate(() => {
    document.documentElement.dataset.active = 'true';
    VideoEncoder.prototype.encode = () => { throw new Error('Unexpected second encode'); };
  });
  await video.click();
  await expect(page.locator('html')).toHaveAttribute('data-shared', /^video\/mp4 replay-remastered-\d+-color-ribbon\.mp4 [1-9]\d+/);
  await expect(action(page, 'save-photo')).toBeEnabled();
  expect(downloads).toEqual([]);
});

async function savePicture(page: Page) {
  await action(page, 'save-photo').click();
  const poster = page.getByRole('dialog', { name: '保存图片' }).getByRole('img');
  await expect(poster).toHaveJSProperty('naturalWidth', 1080);
  await expect(poster).toHaveJSProperty('naturalHeight', 1920);
}

test('a browser without a video encoder saves just the full PNG', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'VideoEncoder', { value: undefined });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
  });
  await enter(page);
  await action(page, 'poster-save').click();
  await expect(action(page, 'save-video')).toHaveCount(0);
  await expect(action(page, 'save-photo')).toHaveClass(/sheet-primary/);
  await savePicture(page);
});

test('when a running encoder fails the original high-resolution photo is still available', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
    if (typeof VideoEncoder === 'undefined') return;
    VideoEncoder.prototype.encode = () => { throw new DOMException('Encoder failed', 'EncodingError'); };
  });
  await enter(page);
  await requireEncoder(page);
  await action(page, 'poster-save').click();
  const photo = page.locator('.viewport img');
  await expect(photo).toHaveJSProperty('naturalWidth', 1080);
  const source = await photo.getAttribute('src');
  await action(page, 'save-video').click();
  const error = page.getByRole('status').filter({ hasText: '视频生成失败' });
  await expect(error).toBeVisible();
  const poster = (await photo.boundingBox())!;
  expect((await error.boundingBox())!.y).toBeGreaterThanOrEqual(poster.y + poster.height);
  await expect(action(page, 'save-photo')).toBeInViewport({ ratio: 0.99 });
  await expect(action(page, 'save-video')).toHaveCount(0);
  await expect(photo).toHaveAttribute('src', source!);
  await savePicture(page);
});

test('a stalled video module cannot block image save or start a late download', async ({ page }) => {
  await enablePreview(page);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const chunk = '**/assets/encode-*.js';
  await page.route(chunk, async route => {
    await held;
    await route.continue();
  });
  const downloads: string[] = [];
  page.on('download', file => downloads.push(file.suggestedFilename()));
  await enter(page);
  await action(page, 'poster-save').click();
  const requested = page.waitForRequest(chunk);
  const loaded = page.waitForResponse(chunk);
  try {
    await action(page, 'save-video').click();
    await requested;
    await expect(action(page, 'save-video')).toHaveAttribute('aria-busy', 'true');
    await savePicture(page);
  } finally {
    release();
  }
  await (await loaded).finished();
  await action(page, 'poster-close').click();
  await expect(action(page, 'poster-close')).toHaveCount(0);
  await expect(action(page, 'poster-save').and(page.getByRole('button'))).toBeEnabled();
  expect(downloads).toEqual([]);
});

test('press and hold reveals the photo without saving, and the next opening uses the new selection', async ({ page }) => {
  await inspectFrames(page);
  await enablePreview(page);
  const errors: string[] = [];
  page.on('requestfailed', request => {
    if (request.url().startsWith('blob:')) errors.push(request.failure()?.errorText ?? 'failed');
  });
  await enter(page);
  const trigger = action(page, 'poster-save');
  const photo = action(page, 'save-photo');
  const movie = action(page, 'movie-preview');
  const viewport = page.locator('.viewport');
  const dial = page.locator('[data-gesture=ribbon-dial]');
  await dial.press('Home');
  await trigger.click();
  await expect(movie).toHaveAccessibleName('播放预览');
  await movie.click();
  await expect(movie).toHaveAccessibleName('暂停预览');
  await expect(photo).toBeEnabled();
  await photo.dispatchEvent('pointerdown', { pointerType: 'touch' });
  await expect(viewport).toHaveAttribute('data-kind', 'image');
  await expect(viewport.locator('img')).toHaveJSProperty('naturalWidth', 1080);
  await photo.dispatchEvent('pointerup', { pointerType: 'touch' });
  await photo.dispatchEvent('click', { detail: 1 });
  await expect(viewport).toHaveAttribute('data-kind', 'video');
  await expect(movie).toHaveAccessibleName('暂停预览');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(viewport).toHaveCount(0);
  await dial.press('End');
  const rank = Number(await dial.getAttribute('aria-valuemax'));
  await expect(dial).toHaveAttribute('aria-valuenow', String(rank));
  await trigger.click();
  await expect(movie).toHaveAccessibleName('播放预览');
  await expect(page.locator('html')).toHaveAttribute('data-preview', new RegExp('#' + rank + '$'));
  await expect(viewport.locator('img')).toHaveJSProperty('naturalWidth', 1080);
  expect(errors).toEqual([]);
});

test('imported history survives missing artwork and an unavailable movie script', async ({ page }) => {
  await enablePreview(page);
  await inspectFrames(page);
  await page.route('**/assets/encode-*.js', route => route.fulfill({ status: 404 }));
  await page.goto('/');
  await importOfflineHistory(page);
  await continueFromNotice(page);
  const dial = page.locator('[data-gesture=ribbon-dial]');
  await dial.press('Home');
  await action(page, 'poster-save').click();
  await expect(action(page, 'movie-preview')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-preview', /Song \d+\|Artist \d+\|#01/);
  await action(page, 'save-video').click();
  await expect(action(page, 'save-video')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '刷新页面' })).toHaveCount(0);
  await savePicture(page);
});

test('backgrounding stops an active encode and dismissing releases the preview', async ({ page }) => {
  const downloads: string[] = [];
  page.on('download', file => downloads.push(file.suggestedFilename()));
  await enter(page);
  await requireEncoder(page);
  await page.evaluate(() => {
    const original = VideoEncoder.prototype.encode;
    VideoEncoder.prototype.encode = function (...args) {
      original.apply(this, args);
      VideoEncoder.prototype.encode = original;
      document.documentElement.dataset.encoded = 'true';
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const revoke = URL.revokeObjectURL;
    URL.revokeObjectURL = function (url) {
      if (url === document.documentElement.dataset.photo) document.documentElement.dataset.released = 'true';
      revoke.call(this, url);
    };
  });
  await action(page, 'poster-save').click();
  const canvas = await action(page, 'movie-preview').locator('canvas').first().elementHandle();
  await expect(action(page, 'save-photo')).toBeEnabled();
  await page.locator('.viewport img').evaluate(img => { document.documentElement.dataset.photo = (img as HTMLImageElement).src; });
  await action(page, 'save-video').click();
  await expect(page.locator('html')).toHaveAttribute('data-encoded', 'true');
  await expect(action(page, 'save-video')).toBeEnabled();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(action(page, 'save-photo')).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(action(page, 'movie-preview')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-released', 'true');
  expect(await canvas.evaluate(node => (node as HTMLCanvasElement).width)).toBe(0);
  expect(downloads).toEqual([]);
});
