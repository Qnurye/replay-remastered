import type { Locator } from '@playwright/test';
import { action, enter, expect, frames, saveFrames, test, turn } from './report';

async function expand(trigger: Locator, reverse = false, scope = '') {
  await trigger.evaluate(button => button.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await frames(trigger.page());
  const result = await trigger.evaluate(async (button, interrupt) => {
    if (!(button instanceof HTMLButtonElement)) throw new Error('Expected a disclosure button');
    if (button.closest('[inert]')) throw new Error('Cannot interact with a hidden list');
    const region = document.getElementById(button.getAttribute('aria-controls')!)!;
    const block = button.closest('.glass-row, .glass-panel, .lang-picker, .caption-frame') ?? region;
    const next = block.nextElementSibling ?? (block.matches('.caption-frame') ? document.querySelector('.leaders') : null);
    const wasOpen = button.getAttribute('aria-expanded') === 'true';
    const name = region.querySelector('.glass-row.is-summary .name') ?? region.querySelector('.glass-row .name');
    const label = button.querySelector('.leader-name');
    const neighbors = label ? [...region.querySelectorAll<HTMLElement>('.glass-row:not(.is-summary) .name')] : [];
    const height = () => region.getBoundingClientRect().height;
    const visibility = (node: Element | null) => {
      if (!node) return 0;
      const range = new Range();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      let { top, bottom } = rect;
      let alpha = 1;
      for (let el: Element | null = node; el && el !== block; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (style.visibility !== 'visible') return 0;
        alpha *= Number(style.opacity);
        if (style.overflowY !== 'visible') {
          const bounds = el.getBoundingClientRect();
          top = Math.max(top, bounds.top);
          bottom = Math.min(bottom, bounds.bottom);
        }
      }
      return alpha * Math.max(0, bottom - top) / Math.max(1, rect.height);
    };
    const start = await new Promise<number>(requestAnimationFrame);
    const read = (time: number) => {
      const rect = block.getBoundingClientRect();
      const boxes = neighbors.map(node => node.getBoundingClientRect());
      return {
        ms: time - start,
        height: height(),
        panel: rect.height,
        gap: next ? next.getBoundingClientRect().top - rect.bottom : 0,
        ink: visibility(region.querySelector('.is-summary .name, .detail-drawer') ?? region.querySelector('li')),
        duplicate: label && label.textContent === name?.textContent ? Math.min(visibility(label), visibility(name)) : 0,
        title: label ? Math.max(visibility(label), visibility(name)) : 1,
        smallestScale: Math.min(1, ...boxes.map((box, i) => box.width / neighbors[i].offsetWidth)),
        overlap: Math.max(0, ...boxes.slice(1).map((box, i) => boxes[i].bottom - box.top)),
        y: scrollY,
      };
    };
    const samples = [read(start)];
    button.click();
    await Promise.resolve();
    samples.push(read(start));
    let reversed = false;
    let settled = 0;
    const nextPaint = () => new Promise<number>(resolve => requestAnimationFrame(time => {
      const observer = new ResizeObserver(() => {
        observer.disconnect();
        resolve(time);
      });
      observer.observe(button);
    }));
    do {
      const time = await nextPaint();
      const current = read(time);
      samples.push(current);
      if (interrupt && !reversed && current.height > 1 && current.height < samples[0].height * 0.8) {
        button.click();
        await Promise.resolve();
        samples.push(read(time));
        reversed = true;
      }
      const target = wasOpen === interrupt ? region.firstElementChild!.getBoundingClientRect().height : 0;
      const done = !interrupt || reversed;
      settled = done && Math.abs(target - current.height) < 0.01 && !region.getAnimations().length ? settled + 1 : 0;
    } while ((settled < 3 || performance.now() - start < 470)
      && (performance.now() - start < 3000 || samples.length < 36)
      && performance.now() - start < 9000);
    const natural = region.firstElementChild!.getBoundingClientRect().height;
    return { samples, natural, wasOpen, reversed, inert: region.inert, mounted: region.isConnected };
  }, reverse);

  const { samples, wasOpen, natural } = result;
  const open = wasOpen === reverse;
  const from = samples[0];
  const end = samples.at(-1)!;
  const full = wasOpen ? from.height : natural;
  const name = await trigger.getAttribute('data-action');
  await saveFrames(scope + name + (reverse ? '-reverse' : open ? '-open' : '-close'), result);
  expect(result.reversed).toBe(reverse);
  expect(result.mounted).toBe(true);
  expect(result.inert).toBe(!open);
  expect(full).toBeGreaterThan(20);
  expect(Math.abs(end.height - (open ? natural : 0))).toBeLessThan(1);
  if (open) expect(end.height).toBeGreaterThan(20);
  expect(Math.abs(samples[1].panel - from.panel), 'layout jumped on click').toBeLessThan(1);
  const intermediate = samples.filter(f => f.height > 1 && f.height < full - 1);
  expect(new Set(intermediate.map(f => Math.round(f.height))).size).toBeGreaterThan(reverse ? 1 : 4);
  expect(Math.min(...samples.map(f => f.smallestScale)), 'text shrank with the panel').toBeGreaterThan(0.97);
  expect(Math.max(...samples.map(f => f.overlap)), 'list titles collided').toBeLessThan(1);
  for (const [i, f] of samples.entries()) {
    expect(Math.abs(f.gap - from.gap), 'sibling drift').toBeLessThan(1);
    expect(f.duplicate, 'same name readable twice').toBeLessThan(0.35);
    expect(f.title, 'summary name clipped or missing').toBeGreaterThan(0.65);
    if (f.height > full / 3) expect(f.ink, 'empty space before collapse').toBeGreaterThan(0.1);
    if (!i) continue;
    const prev = samples[i - 1];
    const delta = f.height - prev.height;
    if (!reverse) expect(open ? delta : -delta, 'height reversed without input').toBeGreaterThan(-1);
    expect(Math.abs(delta) / full, 'single-frame jump').toBeLessThan(Math.min(0.21, 0.07 + (f.ms - prev.ms) / 90));
  }
}

test('a multiline selection moves between its row and summary without shrinking the other titles', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await enter(page, 'classical');
  await turn(page, 'artists-albums');
  const toggle = action(page, 'albums-toggle');
  await expand(toggle);
  const choice = action(page, 'album-select').nth(2);
  await choice.click();
  await expect(choice).toHaveAttribute('aria-current', 'true');
  await expect(toggle.locator('.leader-name')).toHaveText((await choice.locator('.name').textContent())!);
  await expand(toggle, true, 'selected-');
  await expand(toggle, false, 'selected-');
  await expand(toggle, false, 'selected-');
});

for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
  test('lists resize with visible content at ' + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport);
    await enter(page);
    await turn(page, 'artists-albums');
    for (const button of [action(page, 'artists-toggle'), action(page, 'albums-toggle'), page.locator('.show-tracks')]) {
      await expand(button);
      await expand(button, true);
      await expand(button);
    }
    await turn(page, 'composers');
    await expect(page.locator('.switch .lens-opt[value=credit]')).toHaveAttribute('aria-pressed', 'true');
    await expand(action(page, 'credit-select').first());
    await expand(action(page, 'credit-select').first());
    await expand(action(page, 'credit-tracks'));
    await expand(action(page, 'credit-tracks'), true);
    await expand(action(page, 'credit-tracks'));
    await turn(page, 'genre-map');
    await expand(action(page, 'genre-select').first());
    await expand(action(page, 'genre-select').first());
  });
}

test('the language picker keeps focus outside hidden options', async ({ page }) => {
  await enter(page);
  await action(page, 'menu-open').click();
  const language = action(page, 'language-open');
  await expect(language).toBeVisible();
  await expand(language);
  await expand(language, true);
  await action(page, 'language-select').first().click();
  await expect(language).toBeFocused();
  await expect(language).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-action="language-select"]:focus')).toHaveCount(0);
});

test('a wrapping list follows width changes and a switch to reduced motion', async ({ page }) => {
  await enter(page, 'classical');
  await turn(page, 'artists-albums');
  const button = action(page, 'albums-toggle');
  const region = page.locator('[id="' + await button.getAttribute('aria-controls') + '"]');
  const size = () => region.evaluate(node => ({
    height: node.getBoundingClientRect().height,
    natural: node.firstElementChild!.getBoundingClientRect().height,
    inert: node.hasAttribute('inert'),
  }));
  await button.click();
  await expect.poll(async () => (await size()).height).toBeGreaterThan(40);
  const trace = [];
  for (const width of [320, 430, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await frames(page, 5);
    trace.push({ width, ...await size() });
  }
  await expect.poll(async () => {
    const { height, natural } = await size();
    return Math.abs(height - natural);
  }).toBeLessThan(0.1);
  await saveFrames('wrap-and-resize', trace);
  expect(trace.every(s => !s.inert && s.height > 0)).toBe(true);
  expect(trace[0].natural).toBeGreaterThan(trace[1].natural);
  await button.click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await frames(page, 3);
  expect(await size()).toMatchObject({ height: 0, inert: true });
  for (let i = 0; i < 5; i++) await button.evaluate(node => (node as HTMLButtonElement).click());
  await frames(page, 2);
  const final = await size();
  expect(final.height).toBeGreaterThan(40);
  expect(final.height).toBe(final.natural);
  expect(final.inert).toBe(false);
});

test('reduced motion settles without an intermediate height', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  await turn(page, 'artists-albums');
  const button = action(page, 'artists-toggle');
  for (const open of [true, false]) {
    await button.click();
    await frames(page);
    const state = await button.evaluate(trigger => {
      const panel = document.getElementById(trigger.getAttribute('aria-controls')!)!;
      return { h: panel.clientHeight, full: panel.firstElementChild!.clientHeight, inert: panel.inert };
    });
    if (open) expect(state.full).toBeGreaterThan(20);
    expect(state.h).toBe(open ? state.full : 0);
    expect(state.inert).toBe(!open);
  }
});
