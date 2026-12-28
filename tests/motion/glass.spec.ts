import type { Locator, Page } from '@playwright/test';
import { hexToRgb } from '../../src/lib/color';
import { openLogin } from './apple';
import { action, continueFromNotice, enter, expect, saveFrames, test, turn, workerWebGL } from './report';

const demoControls = ['.dock-pager', '.dock-menu', '.download'];
const floatingControls = [...demoControls, '.listen-toggle'];

async function floatingGlass(page: Page, name: string, controls = floatingControls) {
  const png = await page.screenshot({ path: test.info().outputPath(name + '.png') });
  return page.evaluate(async ({ src, controls }) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const scale = image.width / innerWidth;
    return controls.map(selector => {
      const box = document.querySelector(selector)!.getBoundingClientRect();
      function brightness(offset: number, width = 4, height = 1) {
        const x = Math.round((box.left + (box.width - width) / 2) * scale);
        const y = Math.round((box.bottom + offset) * scale);
        const pixels = ctx.getImageData(x, y, Math.round(width * scale), Math.round(height * scale)).data;
        let sum = 0;
        for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i + 1] + pixels[i + 2];
        return sum / (pixels.length / 4 * 3);
      }
      const face = brightness(-box.height * 0.75, box.width * 0.7, box.height * 0.5);
      return { selector, face, contrast: brightness(6) - brightness(1) };
    });
  }, { src: 'data:image/png;base64,' + png.toString('base64'), controls });
}

test('opening the download sheet dims the floating glass without turning the controls black', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 900 });
  await enter(page);
  await expect(page.locator('.listen-toggle')).toHaveCount(0);
  const before = await floatingGlass(page, 'controls-before', demoControls);
  await action(page, 'poster-save').click();
  await expect(action(page, 'save-photo')).toBeEnabled();
  await expect(page.locator('.sheet-backdrop')).toHaveCSS('opacity', '1');
  const open = await floatingGlass(page, 'controls-dimmed', demoControls);
  for (const [index, { selector, face }] of open.entries()) {
    expect(face, selector).toBeGreaterThan(before[index].face * 0.4);
    expect(face, selector).toBeLessThan(before[index].face * 0.95);
  }
});

for (const fallback of [false, true]) {
  test('floating glass separates from bright covers and sheds its shadow on dark covers' + (fallback ? ' without WebGL' : ''), async ({ page }) => {
    if (fallback) await page.addInitScript(() => {
      Object.defineProperty(window, 'OffscreenCanvas', { value: undefined });
    });
    const coverColors = ['ffffff', 'f5f2eb', '223344', 'ffffff'];
    await openLogin(page, { coverColors, previews: true });
    await expect(page.locator('.landing')).toHaveCount(0);
    await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
    await continueFromNotice(page);
    const layers = page.locator('.stage .glass.refractive .glass-material.is-live');
    if (fallback || await workerWebGL(page)) await expect(layers).toHaveCount(fallback ? 0 : floatingControls.length);
    const sleeve = page.getByRole('slider', { name: '唱片架' });
    await sleeve.press('Home');
    for (const [i, color] of coverColors.entries()) {
      if (i) await action(page, 'player-forward').tap();
      await expect(sleeve).toHaveAttribute('aria-valuenow', String(i + 1));
      const { r, g, b } = hexToRgb(color);
      await expect(page.locator('.mesh-layer').first()).toHaveCSS('background-color', `rgb(${r}, ${g}, ${b})`);
      const samples = await floatingGlass(page, i + '-' + color);
      for (const { selector, contrast } of samples) {
        const label = selector + ' on #' + color;
        if (color === '223344') expect.soft(Math.abs(contrast), label).toBeLessThan(4);
        else {
          expect.soft(contrast, label).toBeGreaterThan(7);
          expect.soft(contrast, label).toBeLessThan(40);
        }
      }
    }
  });
}

async function continuousGlass(card: Locator, offset: number) {
  await card.evaluate((node, fraction) => {
    node.scrollIntoView({ block: 'center', behavior: 'instant' });
    const y = node.getBoundingClientRect().y;
    node.style.top = Math.floor(y) + fraction - y + 'px';
  }, offset);
  const material = card.locator(':scope > .glass-material');
  await expect(material).toHaveClass(/is-live/);
  const surface = material.locator('canvas[data-glass-renderer="surface"]');
  await expect(surface).toHaveCSS('opacity', '1');
  const gapAt = await surface.evaluate((canvas: HTMLCanvasElement) => {
    const panel = canvas.parentElement!.getBoundingClientRect();
    const frame = canvas.getBoundingClientRect();
    const scale = canvas.height / frame.height;
    const top = Math.ceil((panel.top - frame.top + 1) * scale);
    const bottom = Math.floor((panel.bottom - frame.top - 1) * scale);
    const stripe = new OffscreenCanvas(1, bottom - top);
    const ctx = stripe.getContext('2d')!;
    ctx.drawImage(canvas, -Math.floor(canvas.width / 2), -top);
    const pixels = ctx.getImageData(0, 0, 1, stripe.height).data;
    const blank = pixels.findIndex((value, i) => i % 4 === 3 && value === 0);
    return blank < 0 ? null : (top + Math.floor(blank / 4)) / scale + frame.top - panel.top;
  });
  expect.soft(gapAt, `first uncovered row in CSS pixels on ${card}`).toBeNull();
}

test.describe('three device pixels per CSS pixel', () => {
  test.use({ deviceScaleFactor: 3, viewport: { width: 420, height: 746 } });

  test('player and expandable lists have no internal glass seams at fractional positions', async ({ page, browserName }) => {
    await enter(page, 'classical');
    test.skip(browserName === 'webkit' && !await workerWebGL(page), 'Offscreen WebGL unavailable');
    await continuousGlass(page.locator('.now-playing'), 0.5);
    await turn(page, 'artists-albums');
    for (const toggle of ['artists-toggle', 'albums-toggle'] as const) {
      await continuousGlass(page.locator('.glass-panel').filter({ has: action(page, toggle) }), 0.5625);
    }
  });
});

test('the painted rim follows both edges through a resize and a reversal', async ({ page, browserName }) => {
  await enter(page);
  await turn(page, 'artists-albums');
  const button = action(page, 'artists-toggle');
  await button.evaluate(node => node.scrollIntoView({ block: 'center' }));
  const material = page.locator('.glass-panel:has([data-action="artists-toggle"]) > .glass-material');
  const webgl = await workerWebGL(page);
  if (!webgl && browserName === 'webkit') {
    await button.click();
    await expect(action(page, 'artist-select').first()).toBeInViewport();
    await expect(material).not.toHaveClass(/is-live/);
    test.info().annotations.push({ type: 'fallback', description: 'Offscreen WebGL unavailable' });
    return;
  }
  await expect(material).toHaveClass(/is-live/);
  await expect(material.locator('canvas').first()).toHaveCSS('opacity', '1');
  const trace = await button.evaluate(async trigger => {
    if (!(trigger instanceof HTMLButtonElement)) throw new Error('Expected a disclosure button');
    const layer = trigger.closest('.glass-panel')!.querySelector(':scope > .glass-material')!;
    const stripe = document.createElement('canvas');
    stripe.width = 1;
    stripe.height = 512;
    const ctx = stripe.getContext('2d', { willReadFrequently: true })!;
    const read = () => {
      const box = layer.getBoundingClientRect();
      const pad = 16;
      const size = Math.round(box.height) + pad * 2;
      ctx.clearRect(0, 0, 1, stripe.height);
      for (const surface of layer.querySelectorAll('canvas')) {
        const rect = surface.getBoundingClientRect();
        if (!rect.height) continue;
        ctx.globalAlpha = Number(getComputedStyle(surface).opacity);
        ctx.drawImage(surface, Math.floor(surface.width / 2), 0, 1, surface.height, 0, pad + rect.y - box.y, 1, rect.height);
      }
      const pixels = ctx.getImageData(0, 0, 1, size).data;
      const ink = (i: number) => pixels[4 * i + 3] > 30;
      let top = 0;
      let bottom = size - 1;
      while (top < size && !ink(top)) top++;
      while (bottom >= 0 && !ink(bottom)) bottom--;
      const gap = pixels.some((value, i) => i % 4 === 3 && i > top * 4 && i < bottom * 4 && value === 0);
      return { height: box.height, top: top - pad, bottom: size - 1 - bottom - pad, gap };
    };
    const samples = [];
    const minimum = read().height;
    for (const interrupt of [false, false, true]) {
      trigger.click();
      let reversed = false;
      const start = performance.now();
      do {
        await new Promise(requestAnimationFrame);
        const frame = read();
        samples.push(frame);
        if (interrupt && !reversed && frame.height > minimum + 40) {
          trigger.click();
          reversed = true;
        }
      } while (performance.now() - start < 620);
    }
    return samples;
  });
  await saveFrames('painted-edges', trace);
  const heights = trace.map(frame => frame.height);
  expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(150);
  expect(trace.some(frame => frame.gap)).toBe(false);
  expect(Math.max(...trace.flatMap(frame => [Math.abs(frame.top), Math.abs(frame.bottom)]))).toBeLessThanOrEqual(2);
  await expect(button).toHaveAttribute('aria-expanded', 'false');
});
