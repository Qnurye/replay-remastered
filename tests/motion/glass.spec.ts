import type { Locator } from '@playwright/test';
import { action, enter, expect, saveFrames, test, turn, workerWebGL } from './report';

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
