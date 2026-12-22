import { action, enter, expect, saveFrames, test, turn } from './report';

test('the painted rim follows both edges through a resize and a reversal', async ({ page, browserName }) => {
  await enter(page);
  await turn(page, 'artists-albums');
  const button = action(page, 'artists-toggle');
  await button.evaluate(node => node.scrollIntoView({ block: 'center' }));
  const material = page.locator('.glass-panel:has([data-action="artists-toggle"]) > .glass-material');
  const webgl = await page.evaluate(() => {
    if (typeof OffscreenCanvas === 'undefined' || !HTMLCanvasElement.prototype.transferControlToOffscreen) return false;
    const scratch = new OffscreenCanvas(1, 1);
    const gl = scratch.getContext('webgl2') ?? scratch.getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(gl);
  });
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
      return { height: box.height, top: top - pad, bottom: size - 1 - bottom - pad };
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
  expect(Math.max(...trace.flatMap(frame => [Math.abs(frame.top), Math.abs(frame.bottom)]))).toBeLessThanOrEqual(2);
  await expect(button).toHaveAttribute('aria-expanded', 'false');
});
