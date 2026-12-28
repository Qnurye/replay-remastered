import type { Page } from '@playwright/test';
import { SITE_ORIGIN } from '../../src/lib/season';
import { action, continueFromNotice, enter, expect, frames, reportScreens, test, turn } from './report';

const arrow = '.dock-next svg';
const field = '.mesh-field';
const viewports = [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1440, height: 900 }];

const running = (page: Page, selector: string) =>
  page.locator(selector).evaluate(node => node.getAnimations().length);

async function watchArrow(page: Page) {
  await page.addInitScript(selector => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      if (this.matches(selector)) {
        const root = document.documentElement;
        root.dataset.nudges = String(Number(root.dataset.nudges ?? 0) + 1);
        animation.pause();
      }
      return animation;
    };
  }, arrow);
}

const nudges = (page: Page) => page.evaluate(() => Number(document.documentElement.dataset.nudges ?? 0));

async function dockLayout(page: Page) {
  return page.locator('.dock-pager').evaluate(pager => {
    const box = pager.getBoundingClientRect();
    const middle = box.top + box.height / 2;
    const part = (selector: string) => pager.querySelector(selector)?.getBoundingClientRect();
    const track = part('.dock-track')!;
    const count = part('.dock-count')!;
    const first = part('.dock-current .roll-cell:not(.empty)')!;
    const last = part('.dock-total')!;
    const arrows = ['.dock-prev svg', '.dock-next svg'].map(part).filter(rect => rect !== undefined);
    const glyphInset = 23 / 24 * 3;
    const left = Math.min(track.left, ...arrows.map(rect => rect.left + glyphInset));
    const right = Math.max(track.right, ...arrows.map(rect => rect.right - glyphInset));
    return {
      gap: count.top - track.bottom,
      countOffset: count.left + count.width / 2 - track.left - track.width / 2,
      digitsOffset: (first.left + last.right - track.left - track.right) / 2,
      groupOffset: (track.top + count.bottom) / 2 - middle,
      arrowOffsets: arrows.map(rect => rect.top + rect.height / 2 - middle),
      sideOffset: left - box.left - (box.right - right),
      inside: count.bottom <= box.bottom && track.top >= box.top,
    };
  });
}

for (const viewport of viewports) {
  test(`the page number sits below a centred progress bar at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(page);
    for (const index of [1, 2, reportScreens.length]) {
      await turn(page, index);
      const layout = await dockLayout(page);
      expect(layout.inside).toBe(true);
      expect(layout.gap).toBeGreaterThanOrEqual(4);
      expect(Math.abs(layout.countOffset)).toBeLessThan(0.75);
      expect(Math.abs(layout.digitsOffset)).toBeLessThan(0.75);
      expect(Math.abs(layout.groupOffset)).toBeLessThanOrEqual(1);
      for (const offset of layout.arrowOffsets) expect(Math.abs(offset)).toBeLessThan(0.75);
      expect(Math.abs(layout.sideOffset)).toBeLessThanOrEqual(1);
      await expect(page.locator('.dock-count')).toHaveText(new RegExp(`^\\s*${index}\\s*/\\s*${reportScreens.length}\\s*$`));
    }
  });
}

test('an idle first page nudges the next arrow to the right once', async ({ page }) => {
  await watchArrow(page);
  await enter(page);
  const next = action(page, 'slide-next');
  const target = await next.boundingBox();
  await expect.poll(() => nudges(page)).toBe(1);
  await expect(page.locator('.dock-bar')).not.toContainText('左滑');
  const path = await page.locator(arrow).evaluate(node => {
    const [bounce] = node.getAnimations();
    const { endTime } = bounce.effect!.getComputedTiming();
    const steps = Array.from({ length: 81 }, (_, i) => {
      bounce.currentTime = Number(endTime) * i / 80;
      const { e, f, a } = new DOMMatrix(getComputedStyle(node).transform);
      return { x: e, y: f, scale: a };
    });
    bounce.play();
    bounce.currentTime = Number(endTime) - 1;
    return steps;
  });
  expect(Math.min(...path.map(step => step.x))).toBeGreaterThanOrEqual(0);
  expect(Math.max(...path.map(step => step.x))).toBeGreaterThan(5);
  expect(Math.max(...path.map(step => step.x))).toBeLessThan(9);
  expect(path.every(step => step.y === 0 && step.scale === 1)).toBe(true);
  expect([path[0].x, path.at(-1)!.x]).toEqual([0, 0]);
  expect(await next.boundingBox()).toEqual(target);
  await expect.poll(() => running(page, arrow)).toBe(0);
  await next.tap();
  await expect(page.locator('.dock-pill')).toHaveAttribute('aria-valuenow', '2');
  await turn(page, 1);
  await page.waitForTimeout(2800);
  expect(await nudges(page)).toBe(1);
});

for (const method of ['keyboard', 'swipe', 'tap'] as const) {
  test(`turning the page by ${method} retires the pending nudge`, async ({ page }) => {
    await watchArrow(page);
    await page.clock.install();
    await page.goto('/?demo=crate');
    await expect(action(page, 'entry-continue')).toBeInViewport({ ratio: 0.98 });
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 5000));
    await continueFromNotice(page);
    await expect(page.locator('[aria-modal="true"]')).toHaveCount(0);
    await page.clock.runFor(1200);
    if (method === 'keyboard') {
      await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
      await page.keyboard.press('ArrowRight');
    } else if (method === 'tap') await action(page, 'slide-next').tap();
    else {
      await page.mouse.move(280, 108);
      await page.mouse.down();
      await page.mouse.move(90, 108, { steps: 8 });
      await page.mouse.up();
    }
    await expect(page.locator('.dock-pill')).toHaveAttribute('aria-valuenow', '2');
    expect(await nudges(page)).toBe(0);
    await page.clock.resume();
    await turn(page, 1);
    await page.clock.fastForward(6000);
    await frames(page, 4);
    expect(await nudges(page)).toBe(0);
  });
}

test('playing the nudge is counted once as the first page hint', async ({ page }) => {
  const sent: string[] = [];
  await page.route(SITE_ORIGIN + '/**', route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname === '/c') {
      sent.push(...(request.postData() ?? '').match(/"feature":"[^"]+"/g) ?? []);
      return route.fulfill({ status: 204 });
    }
    if (request.method() !== 'GET' || !(pathname === '/' || pathname.startsWith('/assets/'))) return route.abort();
    return route.fulfill({ path: pathname === '/' ? 'dist/index.html' : 'dist' + pathname });
  });
  await watchArrow(page);
  await page.goto(SITE_ORIGIN + '/?demo=crate');
  await continueFromNotice(page);
  await expect.poll(() => nudges(page)).toBe(1);
  await turn(page, 2);
  await turn(page, 1);
  await expect.poll(() => sent, { timeout: 40_000 }).toEqual(['"feature":"swipe-hint"']);
});

test('the nudge waits for an open menu to close', async ({ page }) => {
  await watchArrow(page);
  await page.clock.install();
  await enter(page);
  await action(page, 'menu-open').click();
  await page.clock.fastForward(6000);
  await frames(page, 4);
  expect(await nudges(page)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.sheet')).toHaveCount(0);
  await expect.poll(() => nudges(page)).toBe(1);
});

test('the background holds its breath behind an open sheet and resumes from the same pose', async ({ page }) => {
  await enter(page);
  const breath = () => page.locator(field).evaluate(async node => {
    const [animation] = node.getAnimations();
    await animation.ready;
    return { state: animation.playState, time: Number(animation.currentTime) };
  });
  await expect.poll(async () => (await breath()).time).toBeGreaterThan(300);
  await action(page, 'menu-open').click();
  const held = await breath();
  expect(held.state).toBe('paused');
  await frames(page, 10);
  expect(await breath()).toEqual(held);
  await page.keyboard.press('Escape');
  await expect(page.locator('.sheet')).toHaveCount(0);
  const resumed = await breath();
  expect(resumed.state).toBe('running');
  expect(resumed.time).toBeGreaterThanOrEqual(held.time);
});

test('reduced motion keeps the arrow and the background still', async ({ page }) => {
  await watchArrow(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await enter(page);
  await page.clock.fastForward(6000);
  await frames(page, 4);
  expect(await nudges(page)).toBe(0);
  expect(await running(page, field)).toBe(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(() => running(page, field)).toBe(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => running(page, field)).toBe(0);
  await expect(page.locator(field)).toHaveCSS('transform', 'none');
});

for (const viewport of viewports) {
  test(`the breathing gradient always covers a ${viewport.width}px screen and leaves the page still`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await enter(page);
    await turn(page, 'top-song');
    const trace = await page.evaluate(async selector => {
      const mesh = document.querySelector<HTMLElement>(selector)!;
      const [breath] = mesh.getAnimations();
      const { duration } = breath.effect!.getComputedTiming();
      const foreground = ['.canvas', '.chrome', '.dock-bar', '.slide-frame'].map(name => document.querySelector(name)!);
      const place = () => foreground.map(node => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return [x, y, width, height];
      });
      breath.pause();
      const samples = [];
      for (let i = 0; i <= 96; i++) {
        breath.currentTime = Number(duration) * i / 96;
        const { left, top, right, bottom } = mesh.getBoundingClientRect();
        const { a, e, f } = new DOMMatrix(getComputedStyle(mesh).transform);
        samples.push({ left, top, right, bottom, scale: a, x: e, y: f });
      }
      breath.currentTime = 0;
      const start = place();
      breath.currentTime = Number(duration) * 0.75;
      const properties = new Set((breath.effect as KeyframeEffect).getKeyframes().flatMap(frame => Object.keys(frame)));
      return { samples, start, swell: place(), animated: [...properties], width: innerWidth, height: innerHeight, duration: Number(duration) };
    }, field);
    for (const { left, top, right, bottom } of trace.samples) {
      expect(left).toBeLessThanOrEqual(0.01);
      expect(top).toBeLessThanOrEqual(0.01);
      expect(right).toBeGreaterThanOrEqual(trace.width - 0.01);
      expect(bottom).toBeGreaterThanOrEqual(trace.height - 0.01);
    }
    expect(trace.samples[0]).toMatchObject({ scale: 1, x: 0, y: 0 });
    const scales = trace.samples.map(sample => sample.scale);
    expect(Math.max(...scales)).toBeGreaterThan(1.05);
    expect(Math.max(...scales)).toBeLessThan(1.15);
    expect(trace.duration).toBeGreaterThanOrEqual(12_000);
    expect(trace.animated.filter(name => !['offset', 'computedOffset', 'easing', 'composite'].includes(name))).toEqual(['transform']);
    expect(trace.swell).toEqual(trace.start);
  });
}

test('the background keeps breathing in step while a page turn changes its colour', async ({ page }) => {
  await enter(page);
  const colour = () => page.locator('.mesh-layer').first().evaluate(node => getComputedStyle(node).backgroundColor);
  const before = await colour();
  const start = await page.locator(field).evaluate(async node => (await node.getAnimations()[0].ready).startTime);
  await turn(page, 'top-song');
  await expect.poll(colour).not.toBe(before);
  expect(await page.locator(field).evaluate(node => node.getAnimations().map(animation => animation.startTime))).toEqual([start]);
});
