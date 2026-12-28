import type { Page } from '@playwright/test';
import { checkPaintedLabels, checkRefraction } from './lens';
import { action, enter, expect, frames, reportScreens, saveFrames, test, turn, workerWebGL } from './report';

const charts: Partial<Record<typeof reportScreens[number], string>> = {
  'genre-seasons': '.band',
  'year-pulse': '.bar',
  'listening-clock': '.spoke',
};

async function captureTurn(page: Page, selector?: string) {
  return page.evaluate(async chart => {
    const canvas = document.querySelector('main.canvas')!;
    const before = canvas.querySelector('.slide-frame')!;
    const dock = document.querySelector('.dock-pill')!;
    const dockY = dock.getBoundingClientRect().bottom;
    const y = before.getBoundingClientRect().top;
    const palette = before.querySelector('.slide-palette')!;
    const background = getComputedStyle(palette).getPropertyValue('--bg');
    function glassAt(frame: HTMLElement) {
      const layer = frame.querySelector('.lg-card > .glass-material');
      if (!layer) return null;
      const box = getComputedStyle(layer.parentElement!);
      const fallback = getComputedStyle(layer, '::after');
      const bitmap = layer.querySelector('canvas');
      const coverage = Number(fallback.opacity) + (bitmap ? Number(getComputedStyle(bitmap).opacity) : 0);
      return { coverage, background: box.backgroundImage, shadow: box.boxShadow, fallback: fallback.content };
    }
    const samples = [];
    const start = performance.now();
    do {
      await new Promise(requestAnimationFrame);
      const layers = [...canvas.querySelectorAll<HTMLElement>('.slide-frame')];
      const visible = layers.reduce((alpha, node) => alpha + Number(getComputedStyle(node).opacity), 0);
      const active = layers.filter(node => !node.inert);
      const marks = chart && active[0] && active[0] !== before ? [...active[0].querySelectorAll(chart)] : [];
      const ink = marks.map(mark => Number(getComputedStyle(mark).opacity));
      const glass = active[0] && active[0] !== before ? glassAt(active[0]) : null;
      const dy = before.isConnected ? before.getBoundingClientRect().top - y : 0;
      const dockDrift = dock.getBoundingClientRect().bottom - dockY;
      const recolored = before.isConnected && getComputedStyle(palette).getPropertyValue('--bg') !== background;
      samples.push({ visible, active: active.length, layers: layers.length, ink, glass, dy, dockDrift, recolored, ms: performance.now() - start });
    } while ((before.isConnected || samples.length < 3) && performance.now() - start < 5000);
    return samples;
  }, selector);
}

test('the dock keeps each arrow in place and only offers available directions', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  const progress = page.getByRole('progressbar', { name: '报告进度' });
  const previous = page.getByRole('button', { name: '上一页', exact: true });
  const next = page.getByRole('button', { name: '下一页' });
  await expect(action(page, 'slide-prev')).toHaveCount(0);
  const meter = (await progress.boundingBox())!;
  const target = (await next.boundingBox())!;
  expect(target.x).toBeGreaterThanOrEqual(meter.x + meter.width);
  expect(target.y).toBeCloseTo(meter.y);
  expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
  const tapNext = () => page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
  for (const [index, screen] of reportScreens.entries()) {
    await expect(progress).toHaveAttribute('aria-valuenow', String(index + 1));
    await expect(page.locator('.slide-frame:not([inert])')).toHaveAttribute('data-slide', screen);
    if (index === reportScreens.length - 1) break;
    await expect(next).toBeInViewport({ ratio: 1 });
    expect(await next.boundingBox()).toEqual(target);
    await tapNext();
  }
  await expect(action(page, 'slide-next')).toHaveCount(0);
  const back = (await previous.boundingBox())!;
  expect(back.x + back.width).toBeLessThanOrEqual((await progress.boundingBox())!.x);
  expect(back.y).toBeCloseTo(target.y);
  expect(Math.min(back.width, back.height)).toBeGreaterThanOrEqual(44);
  const tapPrevious = () => page.touchscreen.tap(back.x + back.width / 2, back.y + back.height / 2);
  await tapNext();
  for (let index = reportScreens.length - 1; index > 0; index--) {
    await expect(progress).toHaveAttribute('aria-valuenow', String(index + 1));
    await expect(previous).toBeInViewport({ ratio: 1 });
    expect(await previous.boundingBox()).toEqual(back);
    await tapPrevious();
  }
  await expect(action(page, 'slide-prev')).toHaveCount(0);
  await tapPrevious();
  await expect(progress).toHaveAttribute('aria-valuenow', '1');
  await next.press('Enter');
  await expect(progress).toHaveAttribute('aria-valuenow', '2');
  await previous.press('Enter');
  await expect(progress).toHaveAttribute('aria-valuenow', '1');
  await expect(progress).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(progress).toHaveAttribute('aria-valuenow', '1');
});

test('swiping to a tall chapter keeps the dock in view before the first scroll', async ({ page }) => {
  await enter(page);
  await turn(page, 'top-song');
  await page.addStyleTag({ content: 'html { overflow-y: auto; }' });
  const progress = page.locator('.dock-pill');
  const menu = action(page, 'menu-open');
  const meter = await progress.boundingBox();
  const button = (await menu.boundingBox())!;
  await page.mouse.move(280, 108);
  await page.mouse.down();
  await page.mouse.move(90, 108, { steps: 8 });
  await page.mouse.up();
  await expect(progress).toHaveAttribute('aria-valuenow', '3');
  await expect(page.locator('.slide-frame')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)).toBe(true);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(await progress.boundingBox()).toEqual(meter);
  expect(await menu.boundingBox()).toEqual(button);
  await page.touchscreen.tap(button.x + button.width / 2, button.y + button.height / 2);
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('.sheet')).toHaveCount(0);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await frames(page);
  const last = (await action(page, 'song-select').last().boundingBox())!;
  expect(last.y + last.height).toBeLessThan(button.y);
  expect(await menu.boundingBox()).toEqual(button);
});

test('cancelling a slow turn from the last chapter restores the previous button', async ({ page }) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const chapter = '**/assets/Slide09Identity-*.js';
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(chapter, async route => {
    await pending;
    await route.continue();
  });
  const previous = action(page, 'slide-prev');
  const progress = page.getByRole('progressbar', { name: '报告进度' });
  const response = page.waitForResponse(chapter);
  try {
    await enter(page);
    await page.keyboard.press('End');
    await expect(progress).toHaveAttribute('aria-valuenow', String(reportScreens.length));
    await previous.tap();
    await expect(previous).toBeDisabled();
    await expect(action(page, 'slide-next')).toHaveCount(0);
    await page.clock.fastForward(3100);
    await action(page, 'slide-cancel').tap();
    await expect(previous).toBeEnabled();
    await expect(previous).toBeFocused();
  } finally {
    release();
  }
  await (await response).finished();
  await frames(page);
  await expect(progress).toHaveAttribute('aria-valuenow', String(reportScreens.length));
  await previous.tap();
  await expect(progress).toHaveAttribute('aria-valuenow', String(reportScreens.length - 1));
});

test('the next button cannot skip a chapter while it is loading', async ({ page }) => {
  await page.clock.install();
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/assets/Slide02TopSong-*.js', async route => {
    await pending;
    await route.continue();
  });
  const next = action(page, 'slide-next');
  const progress = page.locator('.dock-pill[role="progressbar"]');
  try {
    await page.goto('/?demo=crate', { waitUntil: 'domcontentloaded' });
    await expect(next).toBeDisabled({ timeout: 15_000 });
    await action(page, 'entry-continue').click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await next.press('Enter');
    await expect(next).toBeDisabled();
    await expect(next).toBeFocused();
    await page.keyboard.press('Space');
    const box = (await next.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(progress).toHaveAttribute('aria-valuenow', '1');
    await page.clock.fastForward(3100);
    const cancel = action(page, 'slide-cancel');
    await cancel.focus();
    await expect(cancel).toBeFocused();
  } finally {
    release();
  }
  await expect(progress).toHaveAttribute('aria-valuenow', '2');
  await expect(next).toBeEnabled();
  await expect(next).toBeFocused();
  await expect(page.locator('.slide-frame')).toHaveCount(1);
  await expect(page.locator('.slide-frame')).toHaveAttribute('data-slide', 'top-song');
});

test('a stalled page turn can be cancelled without losing the current chapter or its export', async ({ page }) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 568 });
  const chapter = '**/assets/Slide02TopSong-*.js';
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route(chapter, async route => {
    await waiting;
    await route.continue();
  });
  const response = page.waitForResponse(chapter);
  const next = action(page, 'slide-next');
  const save = action(page, 'poster-save');
  const cancel = page.getByRole('button', { name: '取消加载' });
  try {
    await page.goto('/?demo=crate', { waitUntil: 'domcontentloaded' });
    await action(page, 'entry-continue').click();
    await next.click();
    await expect(next).toBeDisabled();
    await expect(save).toBeDisabled();
    await expect(cancel).toHaveCount(0);
    await page.clock.fastForward(3100);
    await expect(cancel).toBeInViewport({ ratio: 1 });
    await cancel.tap();
    await expect(next).toBeEnabled();
    await expect(next).toBeFocused();
    await expect(save).toBeEnabled();
  } finally {
    release();
  }
  await (await response).finished();
  await frames(page);
  await expect(page.locator('.slide-frame')).toHaveAttribute('data-slide', 'color-ribbon');
  await expect(page.locator('dialog.reload')).not.toBeVisible();
  await next.tap();
  await expect(page.locator('.slide-frame')).toHaveAttribute('data-slide', 'top-song');
});

test('chapters open with their layout while another stylesheet is pending', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  const href = '/assets/pending-fonts.css';
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**' + href, async route => {
    await pending;
    await route.fulfill({ contentType: 'text/css', body: '' });
  });
  try {
    const requested = page.waitForRequest('**' + href);
    await page.evaluate(url => {
      const sheet = document.createElement('link');
      sheet.rel = 'stylesheet';
      sheet.href = url;
      document.head.append(sheet);
    }, href);
    await requested;
    const layouts = [];
    for (const screen of reportScreens) {
      if (screen !== reportScreens[0]) await page.keyboard.press('ArrowRight');
      const root = page.locator(`.slide-frame[data-slide="${screen}"] :is(article.slide, section.poster)`);
      const layout = await root.evaluate(node => getComputedStyle(node).display);
      layouts.push({ screen, layout });
    }
    await saveFrames('chapter-layouts', layouts);
    expect(layouts.filter(({ layout }) => !['flex', 'grid'].includes(layout))).toEqual([]);
  } finally {
    release();
  }
});

test('a late font does not shift text that is already laid out', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  await turn(page, 'top-songs');
  await frames(page, 4);
  const samples = await page.locator('.report-lead, .story-line').evaluateAll(async nodes => {
    const source = performance.getEntriesByType('resource').find(entry => new URL(entry.name).pathname.endsWith('.woff2'));
    if (!source) throw new Error('Expected a font in the production build');
    const font = new FontFace('Late test font', `url("${source.name}")`);
    const read = () => nodes.map(node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const { x, y, width, height } = range.getBoundingClientRect();
      return { x, y, width, height, rendering: getComputedStyle(node).textRendering };
    });
    const trace = [read()];
    document.fonts.add(font);
    try {
      await font.load();
      await document.fonts.ready;
      for (let i = 0; i < 6; i++) {
        await new Promise(requestAnimationFrame);
        trace.push(read());
      }
      return trace;
    } finally {
      document.fonts.delete(font);
    }
  });
  await saveFrames('font-refresh', samples);
  expect(samples[0]).toHaveLength(2);
  for (const sample of samples.slice(1)) expect(sample).toEqual(samples[0]);
});

test('every chapter arrives without an empty frame, stale layer or clipped viewport', async ({ page }) => {
  await enter(page);
  for (const screen of reportScreens) {
    await test.step(screen, async () => {
      if (screen !== reportScreens[0]) {
        if (screen === 'artists-albums' || screen === 'new-vs-old') {
          await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
          await frames(page);
        }
        const chart = charts[screen];
        const [trace] = await Promise.all([captureTurn(page, chart), turn(page, screen)]);
        await saveFrames(screen, trace);
        expect(trace.some(frame => frame.layers === 2)).toBe(true);
        expect(trace.every(frame => frame.active === 1)).toBe(true);
        expect(Math.min(...trace.map(frame => frame.visible))).toBeGreaterThan(0.55);
        expect(trace.at(-1)!.layers).toBe(1);
        expect(Math.max(...trace.map(f => Math.abs(f.dy))), 'leaving page moved vertically').toBeLessThanOrEqual(1);
        expect(Math.max(...trace.map(f => Math.abs(f.dockDrift))), 'dock shifted').toBeLessThanOrEqual(1);
        expect(trace.some(f => f.recolored), 'leaving frame changed palette').toBe(false);
        if (screen === 'genre-map' || screen === 'year-pulse' || screen === 'identity') {
          const cards = trace.flatMap(frame => frame.glass ? [frame.glass] : []);
          expect(cards.length).toBeGreaterThan(0);
          for (const card of cards) {
            expect(card.background).toBe('none');
            expect(card.shadow).toBe('none');
            expect(card.fallback).not.toBe('none');
            expect(card.coverage).toBeCloseTo(1, 1);
          }
        }
        if (chart) {
          const marks = page.locator('main.canvas ' + chart);
          const n = await marks.count();
          if (screen === 'genre-seasons') expect(n).toBeGreaterThan(1);
          else expect(n).toBe(screen === 'year-pulse' ? 12 : 24);
          const entry = trace.map(f => f.ink).filter(values => values.length === n);
          expect(entry.some(values => values.some(value => value > 0 && value < 1))).toBe(true);
          expect(entry.every((values, i) => !i || values.every((value, j) => value >= entry[i - 1][j] - 0.01))).toBe(true);
          const final = await marks.evaluateAll(async nodes => {
            await Promise.allSettled(nodes.flatMap(node => node.getAnimations().map(a => a.finished)));
            return nodes.map(node => Number(getComputedStyle(node).opacity));
          });
          expect(final.every(value => value === 1)).toBe(true);
        }
      }
      const scene = page.locator('main.canvas > .slide-frame');
      await expect(scene).toHaveAttribute('data-slide', screen);
      await expect(scene).toHaveCSS('opacity', '1');
      if (screen === 'top-songs') {
        await expect(scene.locator('.lineup header')).toHaveCount(0);
        await expect(action(page, 'song-select')).toHaveCount(10);
      }
      if (screen === 'top-songs' || screen === 'new-vs-old') {
        const cards = scene.locator(screen === 'top-songs' ? '.glass-panel' : '.cards .card');
        await expect(cards).toHaveCount(2);
        await expect(cards.locator(':scope > .glass-material > canvas:not(:only-child)')).toHaveCount(0);
      }
      const rect = await scene.evaluate(node => ({
        x: node.getBoundingClientRect().x,
        h: node.getBoundingClientRect().height,
        overflow: document.documentElement.scrollWidth - innerWidth,
      }));
      expect(rect.h).toBeGreaterThan(100);
      expect(Math.abs(rect.x)).toBeLessThan(1);
      expect(rect.overflow).toBeLessThanOrEqual(1);
      await expect(page.locator('.dock-pill').first()).toBeInViewport();
    });
  }
});

test('a turn can be reversed and immediately retaken', async ({ page }) => {
  await enter(page);
  await turn(page, 'composers');
  const progress = page.locator('.stage [role="progressbar"][aria-valuemax]');
  const start = Number(await progress.getAttribute('aria-valuenow'));
  for (const offset of [1, 0, 1]) {
    await page.keyboard.press(offset ? 'ArrowRight' : 'ArrowLeft');
    await expect(progress).toHaveAttribute('aria-valuenow', String(start + offset));
    await frames(page, 3);
  }
  await expect(page.locator('.slide-frame')).toHaveCount(1);
  await expect(page.locator('.slide-frame')).toHaveCSS('opacity', '1');
  await expect(action(page, 'genre-select').first()).toBeVisible();
  await expect(page.locator('.ios-promotion-booster')).toHaveCount(0);
});

test('player, song flights and album stack keep a single selection', async ({ page }) => {
  await enter(page);
  const player = page.locator('.now-playing');
  const dial = page.locator('[data-gesture="ribbon-dial"]');
  const initial = await dial.getAttribute('aria-valuetext');
  const before = await player.boundingBox();
  await action(page, 'player-forward').click();
  await expect(dial).not.toHaveAttribute('aria-valuetext', initial!);
  await action(page, 'player-back').click();
  await expect(dial).toHaveAttribute('aria-valuetext', initial!);
  const after = await player.boundingBox();
  expect(Math.abs(after!.height - before!.height)).toBeLessThan(1);
  await turn(page, 'top-songs');
  const slotRadius = await page.locator('.slot.is-long').evaluate(el => getComputedStyle(el).borderRadius);
  await action(page, 'mix-replay').click();
  await expect(page.locator('.slot:not(.is-filled)').first()).toHaveCSS('border-radius', slotRadius);
  await expect(page.locator('.s03-flight-face').first()).toHaveCSS('border-radius', slotRadius);
  await expect(page.locator('.s03-flight-shadow').first()).toHaveCSS('border-radius', slotRadius);
  await expect(page.locator('.slot.is-filled')).toHaveCount(2);
  await expect(page.locator('.s03-flight')).toHaveCount(0);
  await action(page, 'song-select').nth(2).click();
  await expect(action(page, 'song-select').nth(2)).toHaveAttribute('aria-current', 'true');
  await turn(page, 'artists-albums');
  await action(page, 'crate-open').click();
  await action(page, 'crate-track').nth(1).click();
  await expect(action(page, 'crate-track').nth(1)).toHaveAttribute('aria-current', 'true');
  await action(page, 'crate-close').click();
  await expect(action(page, 'crate-open')).toHaveAttribute('aria-expanded', 'false');
});

test('tap, drag past the edge and reverse on each shared tab bar', async ({ page, browserName }) => {
  await enter(page);
  const webgl = await workerWebGL(page);
  const canvases = await page.evaluateHandle(() => new Set<Element>());
  for (const screen of ['release-era', 'composers', 'year-pulse', 'share-poster'] as const) {
    await turn(page, screen);
    const tab = page.locator('.lens-seg');
    if (browserName === 'chromium' || webgl) await expect(tab).toHaveClass(/active/);
    else await expect(tab).not.toHaveClass(/active/);
    if (screen === 'composers') await expect(tab.locator('button[value=credit]')).toHaveAttribute('aria-pressed', 'true');
    await checkPaintedLabels(tab, screen + '-initial');
    if (webgl) {
      await tab.locator('.lens-canvas').evaluate((canvas, seen) => { seen.add(canvas); }, canvases);
      if (screen !== 'year-pulse') await checkRefraction(tab, screen);
    }
    const choice = tab.locator('button[aria-pressed=true]');
    const initial = await choice.getAttribute('value');
    await tab.locator('button[aria-pressed=false]').last().click();
    await expect(choice).not.toHaveAttribute('value', initial!);
    await expect(choice).toHaveCount(1);
    const box = (await tab.boundingBox())!;
    const start = (await choice.boundingBox())!;
    const direction = start.x < box.x + box.width / 2 ? 1 : -1;
    const y = box.y + box.height / 2;
    await page.mouse.move(start.x + start.width / 2, y);
    await page.mouse.down();
    for (const x of [0.9, -0.22, 0.4]) {
      await page.mouse.move(box.x + box.width * (0.5 + direction * x), y, { steps: 5 });
    }
    await checkPaintedLabels(tab, screen + '-pressed');
    await page.mouse.up();
    await expect(choice).toHaveAttribute('value', initial!);
    await expect(choice).toHaveCount(1);
    await expect(page.locator('.slide-frame')).toHaveCount(1);
    await checkPaintedLabels(tab, screen + '-reversed');
  }
  if (webgl) expect(await canvases.evaluate(seen => seen.size)).toBe(1);
  await canvases.dispose();
  await action(page, 'poster-enlarge').click();
  await expect(page.locator('dialog[open] .zoomed')).toBeVisible();
  await expect(action(page, 'poster-close').locator('.dismiss-icon')).toHaveAttribute('data-glass-tone', 'dark');
  await action(page, 'poster-close').locator('.dismiss-icon').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('a worker without WebGL keeps the labels and panel content visible', async ({ page }) => {
  const scripts = new Set<string>();
  await page.route(/\/assets\/(liquid-lens|ribbon)\.worker-.*\.js$/, async route => {
    const url = new URL(route.request().url());
    const response = await route.fetch();
    scripts.add(url.pathname.split('/').pop()!.split('.')[0]);
    const disable = `
      const getContext = OffscreenCanvas.prototype.getContext;
      OffscreenCanvas.prototype.getContext = function (type, ...args) {
        return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
      };
    `;
    await route.fulfill({ response, body: disable + await response.text() });
  });
  await page.goto('/');
  await expect(page.locator('.landing .question')).toBeVisible();
  const repo = page.getByRole('link', { name: /GitHub/ });
  await expect(repo).toHaveAttribute('href', 'https://github.com/Qnurye/replay-remastered');
  await expect(repo).toHaveAttribute('target', '_blank');
  await expect(repo.locator('svg[aria-hidden="true"]')).toBeInViewport();
  await expect.poll(() => scripts.has('ribbon')).toBe(true);
  await enter(page);
  await turn(page, 'artists-albums');
  await action(page, 'artists-toggle').click();
  await expect(action(page, 'artist-select').first()).toBeInViewport();
  await turn(page, 'release-era');
  const tab = page.locator('.lens-seg');
  const choice = tab.locator('button[aria-pressed=false]').first();
  const next = await choice.getAttribute('value');
  await choice.click();
  await expect(tab.locator('button[aria-pressed=true]')).toHaveAttribute('value', next!);
  await expect(tab).not.toHaveClass(/active/);
  await checkPaintedLabels(tab, 'no-webgl');
  expect(scripts.has('liquid-lens')).toBe(true);
});

test('comparison, monthly leaders, clock and vinyl respond without moving their controls', async ({ page }) => {
  await enter(page);
  await turn(page, 'new-vs-old');
  for (const id of ['compare-right', 'compare-left'] as const) {
    await action(page, id).click();
    await expect(action(page, id)).toHaveAttribute('aria-pressed', 'true');
  }
  await turn(page, 'year-pulse');
  const months = action(page, 'month-select');
  const data = await months.evaluateAll(async buttons => {
    const results = [];
    for (const month of buttons) {
      (month as HTMLButtonElement).click();
      await new Promise(requestAnimationFrame);
      const box = document.querySelector('.month-result')!.getBoundingClientRect();
      const label = month.querySelector('.month-label')!.getBoundingClientRect();
      const bar = month.querySelector('.bar')!.getBoundingClientRect();
      const hours = month.querySelector('.duration')!.getBoundingClientRect();
      results.push({
        height: box.height, y: box.top + scrollY, active: month.getAttribute('aria-checked'),
        month: month.getAttribute('data-month'), top: label.top + scrollY, left: bar.left,
        aligned: label.right <= bar.left && bar.right <= hours.left && hours.right <= box.right
          && !month.querySelector('img, .winner'),
      });
    }
    return results;
  });
  expect(data).toHaveLength(12);
  expect(data.every(row => row.active === 'true')).toBe(true);
  expect(data.every((row, i) => row.month === String(i) && row.aligned && (!i || row.top > data[i - 1].top))).toBe(true);
  for (const key of ['y', 'height', 'left'] as const) {
    const values = data.map(row => row[key]);
    expect(Math.max(...values) - Math.min(...values)).toBeLessThan(1);
  }
  await months.nth(2).click();
  await page.locator('.lens-opt[value=artists]').click();
  await expect(page.locator('.month-result .month-cover')).toHaveCount(12);
  await expect(page.locator('.month-result .bar, .month-result .duration')).toHaveCount(0);
  await expect(months.nth(2)).toBeChecked();
  await months.nth(2).press('ArrowDown');
  await expect(months.nth(3)).toBeChecked();
  await expect(months.nth(3)).toBeFocused();
  await page.locator('.lens-opt[value=time]').click();
  await expect(page.locator('.month-result .bar')).toHaveCount(12);
  await expect(months.nth(3)).toBeChecked();
  await turn(page, 'listening-clock');
  const dial = page.locator('.dial');
  const hours = page.locator('.hours select');
  const place = await page.locator('.hours').boundingBox();
  await hours.first().selectOption({ label: '晚上11点' });
  for (const [label, count] of [['午夜', 1], ['凌晨1点', 2], ['凌晨2点', 3], ['凌晨1点', 2]] as const) {
    await hours.last().selectOption({ label });
    await expect(dial.locator('.spoke.chosen')).toHaveCount(count);
    expect(await page.locator('.hours').boundingBox()).toEqual(place);
  }
  await expect(dial.locator('.readout strong')).toHaveText('晚上11点至凌晨1点');
  await turn(page, 'identity');
  const flip = action(page, 'identity-flip');
  await expect(page.locator('.vinyl-disc').first()).toHaveText('');
  for (const flipped of [true, false]) {
    await flip.click();
    await expect(flip).toHaveAttribute('aria-pressed', String(flipped));
    await expect(page.locator('.readout .face[aria-hidden=false]')).toHaveCount(1);
  }
});
