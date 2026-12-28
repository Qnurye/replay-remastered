import type { Locator, Page } from '@playwright/test';
import { RAIL_CELL_RADIUS } from '../../src/lib/cover-geometry';
import { importOfflineHistory, openLogin } from './apple';
import { action, continueFromNotice, enter, expect, frames, test, turn, workerWebGL } from './report';

type Edges = 'all' | 'top' | 'bottom' | 'inline' | 'endcap' | 'bottom-end' | 'top-end';

async function concentric(children: Locator, ancestor: string, edges: Edges = 'all') {
  const failures = await children.evaluateAll((nodes, { ancestor, edges }) => {
    if (!nodes.length) throw new Error('No nested corners in ' + ancestor);
    const errors: string[] = [];
    const usedRadius = (value: string, rect: DOMRect) => {
      const side = Math.min(rect.width, rect.height);
      return Math.min(parseFloat(value) * (value.endsWith('%') ? side / 100 : 1), side / 2);
    };
    for (const child of nodes) {
      const parent = child.parentElement!.closest(ancestor)!;
      const frame = parent.getBoundingClientRect();
      const box = child.getBoundingClientRect();
      const outer = getComputedStyle(parent);
      const inner = getComputedStyle(child);
      if (child.matches('.glass-row')) {
        for (const layer of ['::before', '::after']) {
          const radius = getComputedStyle(child, layer).borderRadius;
          if (radius !== inner.borderRadius) errors.push(`${layer} radius ${radius} differs from row ${inner.borderRadius}`);
        }
      }
      const clip = inner.clipPath.match(/^inset\(([\d.]+)px round ([\d.]+)px\)$/);
      const crop = clip ? Number(clip[1]) : 0;
      const left = box.left - frame.left + crop;
      const right = frame.right - box.right + crop;
      for (const side of ['Left', 'Right'] as const) {
        const gap = side === 'Left' ? left : right;
        if ((edges === 'endcap' || edges.endsWith('-end')) && gap > Math.min(left, right)) continue;
        for (const end of ['Top', 'Bottom'] as const) {
          if (edges.endsWith('-end') && !edges.startsWith(end.toLowerCase())) continue;
          const name = `border${end}${side}Radius` as const;
          const limit = Math.min(box.width, box.height) / 2 - crop;
          const radius = usedRadius(outer[name], frame);
          const actual = clip ? Math.min(Number(clip[2]), limit) : usedRadius(inner[name], box);
          const expected = Math.max(0, Math.min(radius - gap, limit));
          const vertical = (end === 'Top' ? box.top - frame.top : frame.bottom - box.bottom) + crop;
          const aligned = edges === 'all' || edges === 'endcap' || edges.startsWith(end.toLowerCase());
          const sameInset = !aligned || !radius || Math.abs(vertical - gap) < 0.1;
          if (gap < -0.1 || !sameInset || !(Math.abs(actual - expected) < 0.1)) {
            errors.push(`${child.className} ${name} at inset ${gap} x ${vertical}: ${actual} expected ${expected}`);
          }
        }
      }
    }
    return errors;
  }, { ancestor, edges });
  expect.soft(failures, children.toString()).toEqual([]);
}

async function reloadDialog(page: Page) {
  const reload = page.locator('dialog.reload');
  await reload.evaluate(dialog => (dialog as HTMLDialogElement).showModal());
  await concentric(reload.locator('button'), '.reload', 'bottom-end');
  await page.keyboard.press('Escape');
}

async function menu(page: Page) {
  await action(page, 'menu-open').click();
  const sheet = page.locator('.sheet[data-screen="menu"]');
  await expect(sheet).toBeVisible();
  await concentric(sheet.locator(':scope > .glass-material'), '.sheet');
  await concentric(sheet.locator('.lang-picker'), '.group');
  await concentric(sheet.locator('li:first-child > .option'), '.group', 'top');
  await concentric(sheet.locator('li:last-child > .option'), '.group', 'bottom');
  if (page.viewportSize()!.width >= 720) {
    await concentric(sheet.locator('.sheet-close'), '.sheet', 'top-end');
    await concentric(sheet.locator('.group').last(), '.sheet', 'bottom');
  }
  await action(page, 'language-open').click();
  await expect(action(page, 'language-open')).toHaveAttribute('aria-expanded', 'true');
  await frames(page);
  await concentric(action(page, 'language-open'), '.group', 'top');
  await concentric(action(page, 'language-select').last(), '.group', 'bottom');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
}

for (const width of [320, 1100]) {
  test('nested controls and artwork share corner centers at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await reloadDialog(page);
    await menu(page);
    await action(page, 'privacy-open').click();
    await expect(page.locator('.policy .card .note').first()).toBeVisible();
    await concentric(page.locator('.policy .card .note'), '.card', 'bottom');
    await enter(page, width === 320 ? 'classical' : 'crate');
    await menu(page);
    if (width >= 720) {
      for (const next of ['facts-open', 'history-open'] as const) {
        await action(page, 'menu-open').click();
        await action(page, next).click();
        const button = page.locator(next === 'facts-open' ? '.sheet-footer .tier-b' : '.sheet .primary-btn');
        await expect(button).toBeVisible();
        await frames(page);
        if (next === 'facts-open') {
          await concentric(button, '.sheet', 'bottom');
          await concentric(button.locator('[data-glass-lens]'), '.tier-b');
        } else {
          const reminder = action(page, 'import-reminder');
          await expect(reminder).toBeVisible();
          await concentric(button, '.sheet', 'inline');
          await concentric(button.locator('[data-glass-lens]'), '.primary-btn');
          await concentric(reminder, '.sheet', 'bottom');
          await concentric(reminder.locator('[data-glass-lens]'), '.secondary-btn');
          await concentric(page.locator('.steps li:first-child .step-index'), '.steps', 'top-end');
        }
        await page.keyboard.press('Escape');
        await expect(page.locator('.sheet')).toHaveCount(0);
      }
    }
    await concentric(page.locator('.thumb-core'), '.thumb');
    for (const screen of ['top-songs', 'artists-albums', 'release-era', 'composers', 'genre-map', 'year-pulse', 'share-poster'] as const) {
      await turn(page, screen);
      const slide = page.locator('.slide-frame');
      if (screen === 'top-songs') {
        await concentric(slide.locator('.slot.is-long'), '.glass-panel', 'top');
        await concentric(slide.locator('.slot.is-short'), '.glass-panel', 'bottom');
        await concentric(slide.locator('.slot-face'), '.slot');
        const radii = await slide.locator('.track, .whole, .block').evaluateAll(nodes =>
          [...new Set(nodes.map(node => getComputedStyle(node).borderRadius))]);
        expect.soft(radii).toEqual([RAIL_CELL_RADIUS + 'px']);
      }
      if (screen === 'artists-albums') {
        await action(page, 'albums-toggle').click();
        await frames(page);
        await concentric(slide.locator('.glass-panel:has([data-action="albums-toggle"]) .glass-row:last-child'), '.glass-panel', 'bottom');
      }
      if (screen === 'genre-map') {
        await concentric(slide.locator('.plate .tiles'), '.plate');
        await action(page, 'genre-select').first().click();
        await frames(page);
      }
      if (['top-songs', 'artists-albums', 'composers', 'genre-map'].includes(screen)) {
        await concentric(slide.locator('.glass-row'), '.glass-panel', 'inline');
      }
      if (['release-era', 'composers', 'year-pulse', 'share-poster'].includes(screen)) {
        await concentric(slide.locator('.seg-thumb'), '.lens-seg', 'endcap');
        const misalignment = await slide.locator('.lens-seg').evaluate(bar => {
          const active = bar.querySelector('[aria-pressed="true"]')!.getBoundingClientRect();
          const thumb = bar.querySelector('.seg-thumb')!.getBoundingClientRect();
          return Math.max(Math.abs(active.left - thumb.left), Math.abs(active.right - thumb.right));
        });
        expect.soft(misalignment, screen).toBeLessThan(0.1);
      }
      if (screen === 'release-era') {
        await expect(slide.locator('.year-cell').first()).toHaveCSS('border-radius', RAIL_CELL_RADIUS + 'px');
        await concentric(slide.locator('.rail-bars'), '.rail');
        await concentric(slide.locator('.thumb-core'), '.thumb');
      }
      if (screen === 'year-pulse') {
        for (const view of ['artists', 'songs', 'albums']) {
          await slide.locator(`.lens-opt[value=${view}]`).click();
          await expect(slide.locator('.month-cover')).toHaveCount(12);
          await concentric(slide.locator('.month-cover'), '.month');
        }
      }
      if (screen === 'share-poster') await concentric(slide.locator('.proof .print'), '.proof');
    }
  });
}

test('imported history fits the catalog actions to the summary card', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await importOfflineHistory(page);
  await expect(action(page, 'entry-continue')).toBeVisible();
  await concentric(action(page, 'entry-continue'), '.sheet', 'bottom');
  await continueFromNotice(page);
  await action(page, 'menu-open').click();
  await action(page, 'history-open').click();
  const options = page.locator('.chart-summary .option');
  await expect(options).toHaveCount(2);
  await concentric(options.first(), '.chart-summary', 'top');
  await concentric(options.last(), '.chart-summary', 'bottom');
  await concentric(action(page, 'import-clear-arm'), '.existing', 'top-end');
  if (page.viewportSize()!.width >= 720) await concentric(page.locator('.existing, .chart-summary'), '.sheet', 'inline');
});

test('reports without play history keep the duration strip and month covers aligned', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLogin(page, 'monthly');
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await expect(page.locator('.launch')).toHaveCount(0);
  await continueFromNotice(page);
  const meter = page.locator('.stage [role="progressbar"]');
  const count = Number(await meter.getAttribute('aria-valuemax'));
  const slide = page.locator('.slide-frame');
  await turn(page, 'top-songs');
  await expect(slide).toHaveAttribute('data-slide', 'top-songs');
  await expect(slide.locator('.segment').first()).toHaveCSS('border-radius', RAIL_CELL_RADIUS + 'px');
  await concentric(slide.locator('.segments'), '.strip');
  for (let i = Number(await meter.getAttribute('aria-valuenow')) + 1; i <= count; i++) {
    await turn(page, i);
    if (await slide.getAttribute('data-slide') === 'year-pulse') break;
  }
  const tab = (value: string) => slide.locator(`.lens-opt[value=${value}]`);
  await expect(slide.locator('.lens-opt')).toHaveText(['艺人', '单曲', '专辑']);
  await expect(tab('artists')).toHaveAttribute('aria-pressed', 'true');
  await expect(slide.locator('.winner')).toHaveText(Array.from({ length: 12 }, (_, i) => `Monthly Artist ${i + 1}`));
  await expect(slide.locator('.duration, .bar')).toHaveCount(0);
  await expect(action(page, 'artist-link').last()).toHaveAttribute('href', 'https://music.apple.com/us/artist/512');
  await expect(slide.locator('.month-cover')).toHaveCount(12);
  await concentric(slide.locator('.month-cover'), '.month', 'top');
  const height = (await slide.locator('.month-result').boundingBox())!.height;
  await tab('songs').click();
  await expect(slide.locator('.winner')).toHaveText(Array.from({ length: 12 }, (_, i) => `Song ${i}`));
  await expect(action(page, 'song-link')).toHaveCount(0);
  await tab('albums').click();
  await expect(slide.locator('.winner')).toHaveText([1, 3, 5, 7, 9, 11].map(month => `Monthly Album ${month}`));
  await expect(slide.locator('.missing')).toHaveText(Array(6).fill('暂无记录'));
  await expect(action(page, 'month-select')).toHaveCount(6);
  await expect(action(page, 'month-select').last()).toBeChecked();
  await expect(action(page, 'album-link').first()).toHaveAttribute('href', 'https://music.apple.com/us/album/701');
  expect((await slide.locator('.month-result').boundingBox())!.height).toBeCloseTo(height);
});

async function paintedCorners(material: Locator) {
  await expect(material).toHaveClass(/is-live/);
  await expect(material.locator('canvas').first()).toHaveCSS('opacity', '1');
  await expect(async () => {
    const points = await material.evaluate(host => {
      const rect = host.getBoundingClientRect();
      const style = getComputedStyle(host);
      const image = document.createElement('canvas');
      const ctx = image.getContext('2d', { willReadFrequently: true })!;
      const hits = [];
      for (const bottom of [false, true]) {
        const canvas = host.querySelector<HTMLCanvasElement>(bottom ? 'canvas:last-child' : 'canvas:first-child')!;
        const frame = canvas.getBoundingClientRect();
        image.width = canvas.width;
        image.height = canvas.height;
        ctx.drawImage(canvas, 0, 0);
        const scale = canvas.width / frame.width;
        const size = Math.ceil(14 * scale);
        for (const right of [false, true]) {
          const name = `border${bottom ? 'Bottom' : 'Top'}${right ? 'Right' : 'Left'}Radius` as const;
          const css = style[name];
          const radius = parseFloat(css) * (css.endsWith('%') ? rect.width / 100 : 1);
          const x = Math.round(((right ? rect.right : rect.left) - frame.left) * scale) - (right ? size : 0);
          const y = Math.round(((bottom ? rect.bottom : rect.top) - frame.top) * scale) - (bottom ? size : 0);
          const { data } = ctx.getImageData(x, y, size, size);
          const hit = Array.from({ length: size }, (_, i) => {
            const row = bottom ? size - 1 - i : i;
            const col = right ? size - 1 - i : i;
            return data[4 * (row * size + col) + 3];
          }).findIndex(alpha => alpha > 25);
          hits.push({ name, hit, expected: radius * (1 - Math.SQRT1_2) * scale });
        }
      }
      return hits;
    });
    for (const { name, hit, expected } of points) {
      expect(hit, name).toBeGreaterThanOrEqual(0);
      expect(Math.abs(hit + 0.5 - expected), name).toBeLessThanOrEqual(1);
    }
  }).toPass({ timeout: 4_000 });
}

test.describe('fractional display scale', () => {
  test.use({ deviceScaleFactor: 1.5, viewport: { width: 1100, height: 844 } });

  test('border rounding leaves dialog and menu insets unchanged', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await reloadDialog(page);
    await menu(page);
  });
});

test.describe('one device pixel per CSS pixel', () => {
  test.use({ deviceScaleFactor: 1, viewport: { width: 1100, height: 844 } });

  test('a fractional cover width retains both painted edges', async ({ page, browserName }) => {
    await enter(page, 'classical');
    await turn(page, 'top-song');
    const cover = page.locator('.cover-glass > .glass-material');
    await concentric(cover, '.cover-glass');
    if (browserName !== 'webkit' || await workerWebGL(page)) await paintedCorners(cover);
    else await expect(cover).not.toHaveClass(/is-live/);
  });
});

test('glass follows the percentage cover and square drawer bottom through a desktop resize', async ({ page, browserName }) => {
  await enter(page, 'classical');
  await turn(page, 'top-song');
  const cover = page.locator('.cover-glass > .glass-material');
  const canPaint = browserName !== 'webkit' || await workerWebGL(page);
  if (!canPaint) test.info().annotations.push({ type: 'fallback', description: 'Offscreen WebGL unavailable' });
  for (const width of [390, 1100]) {
    await page.setViewportSize({ width, height: 844 });
    await frames(page);
    await concentric(cover, '.cover-glass');
    if (canPaint) await paintedCorners(cover);
    else await expect(cover).not.toHaveClass(/is-live/);
  }
  await action(page, 'menu-open').click();
  const sheet = page.locator('.sheet[data-screen="menu"]');
  const material = sheet.locator(':scope > .glass-material');
  await expect(sheet).toBeVisible();
  for (const width of [1100, 720, 719, 390, 720]) {
    await page.setViewportSize({ width, height: 844 });
    await frames(page);
    await sheet.evaluate(async el => { await Promise.allSettled(el.getAnimations().map(a => a.finished)); });
    const radius = await sheet.evaluate(el => getComputedStyle(el).borderTopLeftRadius);
    await expect(sheet).toHaveCSS('border-bottom-left-radius', width < 720 ? '0px' : radius);
    await concentric(material, '.sheet');
    const rim = await sheet.evaluate(el => getComputedStyle(el, '::before').borderRadius);
    await expect(material).toHaveCSS('border-radius', rim);
    if (canPaint) await paintedCorners(material);
    else await expect(material).not.toHaveClass(/is-live/);
  }
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
});
