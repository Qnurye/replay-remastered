import type { Locator } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { stretchBar } from '../../src/lib/ui/rida-physics';
import { expect, saveFrames, test } from './report';

const labelContrast = 24;
const minLabelPixels = 16;
const imageSource = (png: Buffer) => 'data:image/png;base64,' + png.toString('base64');

export async function checkPaintedLabels(tab: Locator, name: string) {
  const page = tab.page();
  await tab.scrollIntoViewIfNeeded();
  const box = (await tab.boundingBox())!;
  const png = await page.screenshot({ clip: box });
  const edges = await tab.evaluate(async (node, { src, contrast }) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement('canvas');
    const w = canvas.width = image.naturalWidth;
    const h = canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    const buttons = node.querySelectorAll('button');
    return Array.from(buttons, (_, index) => {
      const left = Math.ceil(w * (index + 0.15) / buttons.length);
      const right = w * (index + 0.85) / buttons.length;
      let strokes = 0;
      for (let y = Math.ceil(h * 0.3); y < h * 0.7; y++) {
        for (let x = left; x < right; x++) {
          const i = (w * y + x) * 4;
          if (Math.abs(pixels[i + 1] - pixels[i + 5]) > contrast) strokes++;
        }
      }
      return strokes;
    });
  }, { src: imageSource(png), contrast: labelContrast });
  await writeFile(test.info().outputPath(name + '.png'), png);
  await saveFrames(name, { box, edges, class: await tab.getAttribute('class') });
  expect(edges.length).toBeGreaterThan(1);
  expect(Math.min(...edges), 'missing tab label on ' + name).toBeGreaterThanOrEqual(minLabelPixels);
}

export async function checkRefraction(tab: Locator, name: string) {
  const breathing = await tab.page().locator('.mesh-field').evaluateHandle(field => {
    const animations = field.getAnimations().filter(animation => animation.playState === 'running');
    animations.forEach(animation => animation.pause());
    return animations;
  });
  try {
    await measureRefraction(tab, name);
  } finally {
    await breathing.evaluate(animations => animations.forEach(animation => animation.play()));
    await breathing.dispose();
  }
}

async function measureRefraction(tab: Locator, name: string) {
  const page = tab.page();
  const choice = tab.locator('button[aria-pressed=true]');
  await tab.scrollIntoViewIfNeeded();
  const selected = await tab.evaluate(node => [...node.querySelectorAll('button')].findIndex(b => b.getAttribute('aria-pressed') === 'true'));
  const box = (await tab.boundingBox())!;
  const held = stretchBar(box.width, box.height, 1, 0, 0);
  const clip = { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.ceil(box.width), height: Math.ceil(box.height) };
  const capture = async (state: 'rest' | 'pressed', painted?: (src: string) => Promise<boolean>) => {
    let png = await page.screenshot({ clip });
    let stable = 0;
    await expect.poll(async () => {
      const next = await page.screenshot({ clip });
      stable = png.equals(next) ? stable + 1 : 0;
      png = next;
      if (stable !== 2) return false;
      await writeFile(test.info().outputPath(name + '-lens-' + state + '.png'), png);
      return !painted || painted(imageSource(png));
    }, { intervals: [100, 120, 150], message: name + ' did not paint and settle while ' + state }).toBe(true);
    return imageSource(png);
  };
  const rest = await capture('rest');
  const measure = (pressed: string) => tab.evaluate(async (node, { rest, pressed, box, clip, held, contrast }) => {
    async function decode(src: string) {
      const image = new Image();
      image.src = src;
      await image.decode();
      const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
      return (x: number, y: number) => pixels[4 * (Math.floor(y) * image.width + Math.floor(x)) + 1];
    }
    const [original, lifted] = await Promise.all([decode(rest), decode(pressed)]);
    const dpr = devicePixelRatio;
    const cx = (box.x - clip.x + box.width / 2) * dpr;
    const cy = (box.y - clip.y + box.height / 2) * dpr;
    const tone = new OffscreenCanvas(1, 1).getContext('2d')!;
    const buttons = node.querySelectorAll('button');
    return Array.from(buttons, (button, index) => {
      const offset = (box.width - 6) * ((index + 0.5) / buttons.length - 0.5) * dpr;
      let changed = 0;
      const samples: { x: number; y: number; ink: number }[] = [];
      for (let y = -6 * dpr; y <= 6 * dpr; y++) {
        for (let x = -14 * dpr; x <= 14 * dpr; x++) {
          const sx = Math.floor(cx + offset + x);
          const sy = Math.floor(cy + y);
          const ink = original(sx, sy);
          if (Math.abs(lifted(sx, sy) - ink) > contrast) changed++;
          samples.push({ x: sx + 0.5 - cx - offset, y: sy + 0.5 - cy, ink });
        }
      }
      const n = samples.length;
      const text = button.getAttribute('aria-pressed') === 'true' ? '--text-primary' : '--text-secondary';
      tone.fillStyle = getComputedStyle(button).getPropertyValue(text).trim();
      tone.fillRect(0, 0, 1, 1);
      const ink = tone.getImageData(0, 0, 1, 1).data[1];
      const background = original(cx + offset, cy - 12 * dpr);
      const excess = Math.max(...samples.map(p => p.ink)) - Math.max(ink, background);
      const mean = samples.reduce((sum, p) => sum + p.ink, 0) / n;
      const variance = samples.reduce((sum, p) => sum + (p.ink - mean) ** 2, 0);
      function correlate(scale: number, dx: number, dy: number) {
        let dot = 0;
        let sum = 0;
        let squares = 0;
        for (const { x, y, ink } of samples) {
          const next = lifted(cx + (offset + x * scale) * held.width / box.width + dx, cy + y * scale * held.height / box.height + dy);
          dot += (ink - mean) * next;
          sum += next;
          squares += next * next;
        }
        return dot / Math.sqrt(variance * (squares - sum * sum / n) || 1);
      }
      let best = { zoom: 0, correlation: -1 };
      for (let percent = 94; percent <= 120; percent += 2) {
        const zoom = percent / 100;
        for (let dx = -2; dx <= 2; dx++) {
          for (let dy = -2; dy <= 2; dy++) {
            const correlation = correlate(zoom, dx, dy);
            if (correlation > best.correlation) best = { zoom, correlation };
          }
        }
      }
      return { ...best, ink, background, excess, changed };
    });
  }, { rest, pressed, box, clip, held, contrast: labelContrast });

  const center = (await choice.boundingBox())!;
  await page.mouse.move(center.x + center.width / 2, center.y + center.height / 2);
  await page.mouse.down();
  let scores: Awaited<ReturnType<typeof measure>> = [];
  try {
    await expect(tab).toHaveClass(/is-pressed/);
    await capture('pressed', async frame => {
      scores = await measure(frame);
      await saveFrames(name + '-refraction', { box, selected, scores });
      return scores.every(label => label.changed >= minLabelPixels);
    });
  } finally {
    await page.mouse.up();
  }
  expect(Math.max(...scores.map(s => s.excess)), 'bright outline on translucent glyph edges').toBeLessThan(16);
  expect(Math.min(...scores.map(s => s.correlation))).toBeGreaterThan(0.65);
  for (const [index, label] of scores.entries()) {
    if (index === selected) continue;
    expect(scores[selected].zoom - label.zoom).toBeGreaterThan(0.045);
    expect(Math.abs(label.zoom - 1)).toBeLessThan(0.055);
  }
}
