import type { Locator } from '@playwright/test';
import { action, enter, expect, frames, saveFrames, test, turn } from './report';

async function drag(control: Locator, from: number, to: number) {
  await control.scrollIntoViewIfNeeded();
  const mouse = control.page().mouse;
  const rect = (await control.boundingBox())!;
  const y = rect.y + rect.height / 2;
  await control.evaluate(node => {
    node.addEventListener('pointerdown', event => {
      node.dataset.pointer = String((event as PointerEvent).pointerId);
    }, { capture: true, once: true });
  });
  await mouse.move(rect.x + rect.width * from, y);
  await mouse.down();
  await mouse.move(rect.x + rect.width * to, y, { steps: 6 });
  await expect(control).toHaveAttribute('data-pointer', /\d+/);
}

test.describe('desktop progress strip', () => {
  test.use({ isMobile: false, hasTouch: false, viewport: { width: 1100, height: 860 }, deviceScaleFactor: 1 });

  test('keeps covers open near the edge without stealing clicks from the download button', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(page);
    await turn(page, 'new-vs-old');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const strip = page.locator('[data-gesture=thread]');
    const box = (await strip.boundingBox())!;
    const x = box.x + box.width / 2;
    await strip.evaluate(node => {
      new MutationObserver(() => {
        node.dataset.changes = (node.dataset.changes ?? '') + (node.classList.contains('is-engaged') ? '+' : '-');
      }).observe(node, { attributes: true, attributeFilter: ['class'] });
    });
    await page.mouse.move(x, box.y + 1);
    await expect(strip).toHaveClass(/is-engaged/);
    await page.mouse.move(x, box.y + 91);
    await frames(page, 16);
    await expect(strip).toHaveClass(/is-engaged/);
    await page.mouse.move(x, box.y + 38);
    await page.mouse.move(x, box.y + 8);
    await page.mouse.move(x, box.y + 180);
    await expect(strip).not.toHaveClass(/is-engaged/);
    await expect(strip).not.toHaveAttribute('style', /--reveal-engage/);
    await expect(strip).toHaveAttribute('data-changes', '+-');
    await page.mouse.move(x, box.y + 1);
    await expect(strip).toHaveClass(/is-engaged/);
    await action(page, 'poster-save').click();
    await expect(action(page, 'save-photo')).toBeVisible();
    await expect(strip).not.toHaveClass(/is-engaged/);
  });
});

test('long titles unwrap in place and reverse with exactly one copy visible', async ({ page }) => {
  await enter(page, 'classical');
  const expand = action(page, 'player-expand');
  for (let i = 0; i < 15 && !await expand.count(); i++) {
    await action(page, 'player-forward').click();
    await frames(page, 3);
  }
  await expect(expand).toBeVisible();
  const trace = await expand.evaluate(async button => {
    if (!(button instanceof HTMLButtonElement)) throw new Error('Expected a title disclosure');
    const card = button.closest('.now-playing')!;
    const stack = card.querySelector('.meta-stack')!;
    const controls = card.querySelector('.transport')!;
    const lanes = [...stack.querySelectorAll('.lane')];
    const read = () => {
      const height = stack.getBoundingClientRect().height;
      const gap = controls.getBoundingClientRect().top - stack.getBoundingClientRect().bottom;
      const copies = lanes.map(lane => [...lane.querySelectorAll('.line, .wrapped')]
        .filter(node => getComputedStyle(node).visibility === 'visible').length);
      return { height, gap, copies };
    };
    const samples = [read()];
    let changes = 0;
    let changedAt = performance.now();
    button.click();
    while (performance.now() - changedAt < 2200) {
      await new Promise(requestAnimationFrame);
      const sample = read();
      samples.push(sample);
      const growth = sample.height - samples[0].height;
      if (changes === 3 && growth === 0) break;
      const reverse = changes === 0 && growth >= 3;
      const reopen = changes === 1 && growth <= 0.5;
      const collapse = changes === 2 && growth >= 10 && !stack.getAnimations({ subtree: true })
        .some(a => 'transitionProperty' in a && a.transitionProperty === 'height');
      if (reverse || reopen || collapse) {
        button.click();
        changes++;
        changedAt = performance.now();
      }
    }
    return { changes, samples };
  });
  await saveFrames('player-title', trace);
  expect(trace.changes).toBe(3);
  const { samples } = trace;
  expect(new Set(samples.map(row => Math.round(row.height))).size).toBeGreaterThan(3);
  expect(samples.every(row => row.copies.length === 2 && row.copies.every(n => n === 1))).toBe(true);
  expect(samples.at(-1)!.height).toBe(samples[0].height);
  expect(Math.max(...samples.map(row => Math.abs(row.gap - samples[0].gap)))).toBeLessThan(1);
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
});

test('canceling a seek returns the thumb smoothly without changing songs', async ({ page }) => {
  await enter(page);
  const dial = page.locator('[data-gesture=ribbon-dial]');
  const start = await dial.getAttribute('aria-valuetext');
  const seek = page.locator('[data-gesture=player-seek]');
  await expect(seek).toHaveAttribute('aria-disabled', 'false');
  await drag(seek, 0.18, 0.85);
  const samples = await seek.evaluate(async node => {
    const read = () => Number((node as HTMLElement).style.getPropertyValue('--progress'));
    const samples = [read()];
    node.dispatchEvent(new PointerEvent('pointercancel', { pointerId: Number(node.getAttribute('data-pointer')), bubbles: true }));
    const start = performance.now();
    do {
      await new Promise(requestAnimationFrame);
      samples.push(read());
    } while (samples.at(-1)! > 0.001 && performance.now() - start < 1800);
    return samples;
  });
  await page.mouse.up();
  await saveFrames('seek-cancel', samples);
  expect(samples[0]).toBeGreaterThan(0.5);
  expect(samples.some(value => value < samples[0] - 0.02 && value > 0.02)).toBe(true);
  expect(Math.abs(samples.at(-1)!)).toBeLessThan(0.01);
  await expect(dial).toHaveAttribute('aria-valuetext', start!);
});

test('a canceled rail or sleeve drag restores the prior selection', async ({ page }) => {
  await enter(page);
  const dial = page.locator('[data-gesture=ribbon-dial]');
  const initial = await dial.getAttribute('aria-valuetext');
  for (const [gesture, from, to] of [['ribbon-rail', 0.2, 0.82], ['ribbon-cover', 0.78, 0.31]] as const) {
    const surface = page.locator('[data-gesture=' + gesture + ']');
    await drag(surface, from, to);
    await expect(dial).not.toHaveAttribute('aria-valuetext', initial!);
    await surface.evaluate(node => node.dispatchEvent(new PointerEvent('pointercancel', {
      pointerId: Number(node.dataset.pointer), pointerType: 'mouse', bubbles: true,
    })));
    await page.mouse.up();
    await expect(dial).toHaveAttribute('aria-valuetext', initial!);
    await expect(dial).not.toHaveClass(/is-dragging/);
  }
});

for (const width of [320, 1100]) {
  test(`year list stays in place while scrubbing and reversing at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
    if (width === 1100) await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(page, 'classical');
    await turn(page, 'release-era');
    const rail = page.locator('[data-gesture="era-rail"]');
    const card = page.locator('.year-readout');
    await rail.press('Home');
    await page.locator('.slide-frame').evaluate(async node => {
      const entering = node.getAnimations({ subtree: true }).filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime));
      await Promise.allSettled(entering.map(animation => animation.finished));
    });
    await rail.evaluate(node => node.scrollIntoView({ block: 'center' }));
    await frames(page);
    const cells = await rail.locator('.year-cell').evaluateAll(nodes => nodes.map(node => {
      const box = node.getBoundingClientRect();
      return box.left + box.width / 2;
    }));
    const box = (await rail.boundingBox())!;
    const move = (index: number) => page.mouse.move(cells[index], box.y + box.height / 2);
    const initial = (await card.boundingBox())!;
    await move(0);
    await page.mouse.down();
    const samples = [];
    for (const index of [0, 1, 2, cells.length - 1, 0, cells.length - 4, 1]) {
      await move(index);
      await frames(page, 1);
      samples.push(await card.evaluate(node => {
        const bounds = node.getBoundingClientRect();
        const titles = node.querySelectorAll('.year-track-title');
        const first = titles[0].getBoundingClientRect();
        return {
          year: node.querySelector('.year-number')!.textContent,
          count: titles.length,
          top: bounds.top,
          height: bounds.height,
          left: first.left,
          first: first.top,
          second: titles[1].getBoundingClientRect().top,
        };
      }));
    }
    const selected = await rail.getAttribute('aria-valuenow');
    await page.mouse.up();
    await saveFrames('year-scrub', samples);
    expect(new Set(samples.map(sample => sample.year)).size).toBeGreaterThan(3);
    expect(new Set(samples.map(sample => sample.count)).size).toBeGreaterThan(1);
    expect(Math.abs(samples[0].height - initial.height)).toBeLessThan(1);
    for (const key of ['top', 'height', 'left', 'first', 'second'] as const) {
      const positions = samples.map(sample => sample[key]);
      expect(Math.max(...positions) - Math.min(...positions), key).toBeLessThan(1);
    }
    await expect(rail).toHaveAttribute('aria-valuenow', selected!);
    await card.evaluate(async node => {
      await Promise.allSettled(node.getAnimations().map(animation => animation.finished));
    });
    expect((await card.boundingBox())!.height).toBeLessThan(initial.height);
    await expect(card.locator('.year-track-title').first()).toHaveCSS('white-space', 'normal');
    await drag(rail, 0.02, 0.98);
    await expect(rail).not.toHaveAttribute('aria-valuenow', selected!);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.mouse.up();
    await expect(rail).toHaveAttribute('aria-valuenow', selected!);
    await expect(card).not.toHaveClass(/is-previewing/);
  });
}

test('locking page scroll during a comparison drag keeps the dock in place', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 450 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  await turn(page, 'new-vs-old');
  const dock = page.locator('.dock-bar');
  const before = await dock.boundingBox();
  await drag(page.locator('[data-gesture=compare-grip]'), 0.5, -0.35);
  await expect(page.locator('.frame.is-dragging')).toHaveCount(1);
  expect(await dock.boundingBox()).toEqual(before);
  await page.mouse.up();
  expect(await dock.boundingBox()).toEqual(before);
});

test('losing focus releases both kinds of lenses without a late selection', async ({ page }) => {
  await enter(page);
  await turn(page, 'release-era');
  const tab = page.locator('.lens-seg');
  const choice = tab.locator('button[aria-pressed=true]');
  const initial = await choice.getAttribute('value');
  await drag(tab, 0.25, 0.84);
  await expect(tab).toHaveClass(/is-pressed/);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(tab).not.toHaveClass(/is-pressed/);
  await page.mouse.up();
  await expect(choice).toHaveAttribute('value', initial!);
  await turn(page, 'new-vs-old');
  const slider = page.locator('[data-gesture=compare-slider]');
  const grip = page.locator('[data-gesture=compare-grip]');
  await slider.scrollIntoViewIfNeeded();
  await expect(slider).not.toHaveAttribute('aria-valuenow', '100');
  await slider.locator('.seam-rail').evaluate(async rail => {
    await Promise.allSettled(rail.getAnimations().map(animation => animation.finished));
  });
  const position = await slider.getAttribute('aria-valuenow');
  await drag(grip, 0.5, -0.35);
  await expect(slider.locator('.lens-handle')).toHaveClass(/is-dragging/);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(slider.locator('.lens-handle')).not.toHaveClass(/is-dragging/);
  await page.mouse.up();
  await expect(slider).toHaveAttribute('aria-valuenow', position!);
});

test('switching composer views mid-animation never leaves an empty spotlight', async ({ page }) => {
  await enter(page);
  await turn(page, 'composers');
  const active = page.locator('.switch .lens-opt[value=credit]');
  await expect(active).toHaveAttribute('aria-pressed', 'true');
  const samples = await page.locator('.spotlight').evaluate(async node => {
    const tiles = [...node.querySelectorAll('.mosaic .tile')];
    const name = node.querySelector('.credit-name')!;
    const select = (value: string) => node.querySelector<HTMLButtonElement>('[value="' + value + '"]')!.click();
    const start = performance.now();
    const trace = [];
    let reversed = false;
    select('performers');
    do {
      await new Promise(requestAnimationFrame);
      const tile = Math.max(...tiles.map(t => Number(getComputedStyle(t).opacity)));
      const label = Number(getComputedStyle(name).opacity);
      trace.push({ tile, label, height: node.getBoundingClientRect().height });
      if (!reversed && tile > 0.35) {
        select('credit');
        reversed = true;
      }
    } while (performance.now() - start < 1100);
    return trace;
  });
  await saveFrames('composer-reversal', samples);
  expect(samples.some(f => f.tile > 0.35)).toBe(true);
  expect(Math.min(...samples.map(f => Math.max(f.tile, f.label)))).toBeGreaterThan(0.4);
  expect(samples.at(-1)!.label).toBe(1);
  expect(Math.max(...samples.map(f => Math.abs(f.height - samples[0].height)))).toBeLessThan(1);
  await expect(active).toHaveAttribute('aria-pressed', 'true');
});
