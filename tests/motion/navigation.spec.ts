import type { Page } from '@playwright/test';
import { SITE_ORIGIN } from '../../src/lib/season';
import { openLogin } from './apple';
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

async function dockLayout(page: Page, root = '.dock-pager') {
  return page.locator(root).evaluate(pager => {
    const box = pager.getBoundingClientRect();
    const place = (node: Element) => {
      const { left, top, right, bottom } = node.getBoundingClientRect();
      return { left: left - box.left, top: top - box.top, right: right - box.left, bottom: bottom - box.top };
    };
    const find = (selector: string) => pager.querySelector(selector);
    const digit = find('.dock-current .roll-cell:not(.empty)') ?? find('.dock-current')!;
    const fill = find('.dock-track > span');
    const edge = getComputedStyle(find('.dock-edge')!);
    const turns = Array.from(pager.querySelectorAll('.dock-turn'), node => {
      const rect = node.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.bottom - 1);
      return node.contains(hit);
    });
    return {
      width: box.width,
      height: box.height,
      track: place(find('.dock-track')!),
      fill: fill && place(fill),
      number: { ...place(find('.dock-count')!), left: place(digit).left },
      fontSize: parseFloat(getComputedStyle(find('.dock-count')!).fontSize),
      arrows: Array.from(pager.querySelectorAll('svg[width="23"]'), place),
      clipped: edge.overflow === 'hidden' && parseFloat(edge.borderTopLeftRadius) >= box.height / 2,
      turns,
    };
  });
}

function expectOnEdge({ track, width, height, clipped }: Awaited<ReturnType<typeof dockLayout>>) {
  expect(track.left).toBeCloseTo(0, 1);
  expect(track.right).toBeCloseTo(width, 1);
  expect(track.bottom).toBeCloseTo(height, 1);
  expect(track.bottom - track.top).toBeLessThanOrEqual(4);
  expect(clipped).toBe(true);
}

for (const viewport of viewports) {
  test(`progress runs along the pager's bottom edge with the number level with the arrows at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(page);
    const fills: number[] = [];
    for (const index of [1, 2, 9, 10, reportScreens.length]) {
      await turn(page, index);
      const layout = await dockLayout(page);
      const { width, height, number, arrows, track } = layout;
      expectOnEdge(layout);
      expect(layout.fontSize).toBeGreaterThanOrEqual(15);
      expect(Math.abs((number.left + number.right - width) / 2)).toBeLessThan(0.75);
      expect(Math.abs((number.top + number.bottom - height) / 2)).toBeLessThan(0.75);
      expect(number.top).toBeGreaterThan(0);
      expect(number.bottom).toBeLessThan(track.top);
      expect(arrows).toHaveLength(index === 1 || index === reportScreens.length ? 1 : 2);
      for (const arrow of arrows) {
        expect(Math.abs((arrow.top + arrow.bottom - height) / 2)).toBeLessThan(0.75);
        expect(arrow.right < number.left || arrow.left > number.right).toBe(true);
      }
      expect(layout.turns.every(Boolean)).toBe(true);
      fills.push(layout.fill!.right);
      await expect(page.locator('.dock-count')).toHaveText(new RegExp(`^\\s*${index}\\s*/\\s*${reportScreens.length}\\s*$`));
      await page.locator('.dock-pager').screenshot({ path: test.info().outputPath(`pager-${index}.png`) });
    }
    expect(fills).toEqual([...fills].sort((a, b) => a - b));
    const { width, height, track } = await dockLayout(page);
    const radius = height / 2;
    const curve = radius - Math.sqrt(radius ** 2 - (radius - (track.bottom - track.top)) ** 2);
    expect(fills[0] - curve).toBeGreaterThan(8);
    expect(fills.at(-1)!).toBeGreaterThanOrEqual(width - curve - 0.1);
  });
}

test('the top strip keeps its touch area clear of stale controls after a turn', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/?demo=soundtrack');
  await continueFromNotice(page);
  await turn(page, 'top-song');
  await expect(page.locator('.thread-wave')).toHaveCount(0);
  await turn(page, 'top-songs');
  await expect(page.locator('.pack .block.is-last')).toHaveCount(1);
  await expect(page.locator('.s03-flight')).toHaveCount(0);
  await frames(page, 3);
  const strip = page.locator('.thread');
  expect(await strip.evaluate(node => node.contains(document.elementFromPoint(160, 28)))).toBe(true);
  const png = await page.screenshot({ scale: 'css' });
  const sharpEdges = await page.evaluate(async src => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const { data, width } = ctx.getImageData(0, 6, 220, 13);
    let count = 0;
    for (let i = width * 4; i < data.length; i += 4) {
      if (Math.abs(data[i + 1] - data[i - width * 4 + 1]) > 24) count++;
    }
    return count;
  }, 'data:image/png;base64,' + png.toString('base64'));
  expect(sharpEdges).toBe(0);
});

test('a slow chapter keeps the edge progress and centres the cancel button', async ({ page }) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/Slide02TopSong(-[\w-]+\.js|\.svelte)$/, async route => {
    await pending;
    await route.continue();
  });
  try {
    await enter(page);
    const before = await dockLayout(page);
    await action(page, 'slide-next').tap();
    await page.clock.fastForward(3100);
    const cancel = action(page, 'slide-cancel');
    await expect(cancel).toBeVisible();
    const during = await page.locator('.dock-pager').evaluate(pager => {
      const box = pager.getBoundingClientRect();
      const track = pager.querySelector('.dock-track')!.getBoundingClientRect();
      const button = pager.querySelector('.dock-cancel')!;
      const target = button.getBoundingClientRect();
      return {
        track: { left: track.left - box.left, top: track.top - box.top, right: track.right - box.left, bottom: track.bottom - box.top },
        offset: (target.left + target.right - box.left - box.right) / 2,
        spill: button.scrollWidth - button.clientWidth,
      };
    });
    expect(during.track).toEqual(before.track);
    expect(Math.abs(during.offset)).toBeLessThan(0.75);
    expect(during.spill).toBeLessThanOrEqual(0);
  } finally {
    release();
  }
  await expect(page.locator('.dock-pill')).toHaveAttribute('aria-valuenow', '2');
});

test('the loading pager matches the report pager it turns into', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLogin(page);
  const skeleton = await dockLayout(page, '.launch .dock-pager');
  await page.evaluate(() => window.dispatchEvent(new Event('accept-login')));
  await expect(page.locator('.launch')).toHaveCount(0);
  await continueFromNotice(page);
  const report = await dockLayout(page);
  expectOnEdge(skeleton);
  expect([skeleton.width, skeleton.height, skeleton.fontSize]).toEqual([report.width, report.height, report.fontSize]);
  expect(skeleton.track).toEqual(report.track);
  expect(skeleton.arrows).toEqual(report.arrows);
  const middle = ({ number }: typeof report) => (number.left + number.right) / 2;
  expect(Math.abs(middle(skeleton) - middle(report))).toBeLessThan(0.75);
  expect(Math.abs(skeleton.number.top - report.number.top)).toBeLessThan(0.75);
  expect(Math.abs(skeleton.number.bottom - report.number.bottom)).toBeLessThan(0.75);
});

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
