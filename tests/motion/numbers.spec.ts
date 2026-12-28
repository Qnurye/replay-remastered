import { action, enter, expect, frames, saveFrames, test, turn } from './report';

test('the minute counter waits for the entry notice and exposes only the real total', async ({ page }) => {
  await page.goto('/?demo=crate');
  const minutes = page.locator('.copy .minutes');
  const button = action(page, 'entry-continue');
  await expect(button).toBeVisible();
  await expect(page.locator('.copy .lead')).toHaveText('今年你听了');
  await expect(page.locator('header.copy')).not.toContainText('收听时长');
  await page.evaluate(async () => { await document.fonts.ready; });
  await frames(page);
  const initial = await minutes.textContent();
  expect(initial).toMatch(/^[0-9,]+$/);
  const preview = await minutes.locator('[data-reel]').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('data-reel')?.at(0)).join(''));
  expect(preview).toBe(initial!.replace(/\D/g, ''));
  const states = await button.evaluate(async node => {
    const sample = () => Array.from(document.querySelectorAll('.minutes .roll-strip'), strip => {
      const animation = strip.getAnimations()[0];
      return [animation?.playState, animation?.currentTime, strip.closest('[aria-hidden]')?.getAttribute('aria-hidden')];
    });
    const waiting = sample();
    (node as HTMLElement).click();
    await Promise.resolve();
    await Promise.resolve();
    return { waiting, started: sample() };
  });
  await saveFrames('minute-roll', states);
  expect(states.waiting.length).toBeGreaterThan(1);
  expect(states.waiting.every(([state, time, hidden]) => state === 'paused' && time === 0 && hidden === 'true')).toBe(true);
  expect(states.started.every(([state]) => state === 'running')).toBe(true);
  await expect(minutes.locator('[data-reel]')).toHaveCount(0);
  expect(await minutes.textContent()).toBe(initial);
});

test('clock digits reverse in place and stop instantly for reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  await expect(page.locator('[data-reel]')).toHaveCount(0);
  await turn(page, 'listening-clock');
  const dial = page.locator('.dial');
  const start = page.getByRole('slider', { name: '开始时间' });
  const end = page.getByRole('slider', { name: '结束时间' });
  const label = dial.locator('.readout strong');
  await expect(label).toHaveText('下午 2 至 3 点');
  await expect(dial.locator('[data-reel]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await frames(page);
  const trace = await dial.evaluate(async node => {
    const [start, end] = node.querySelectorAll('[role=slider]');
    const move = async (handle: Element, key: string) => {
      handle.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key }));
      await Promise.resolve();
      await Promise.resolve();
    };
    const sample = (progress: number) => {
      const root = node.querySelector('.readout strong')!;
      const strips = Array.from(root.querySelectorAll<HTMLElement>('.roll-strip'));
      const digits = strips.map(strip => {
        const animation = strip.getAnimations()[0];
        animation.pause();
        animation.currentTime = Number(animation.effect!.getTiming().duration) * progress;
        const { top, height } = strip.getBoundingClientRect();
        return { top, height, reel: strip.dataset.reel };
      });
      return { label: root.textContent, top: root.getBoundingClientRect().top, digits };
    };
    await move(start, 'ArrowRight');
    const forward = sample(0);
    const up = sample(0.16);
    await move(end, 'ArrowLeft');
    const reverse = sample(0);
    const down = sample(0.28);
    return { start: forward, up, reverse, down };
  });
  await saveFrames('clock-reversal', trace);
  expect(trace.start.label).toBe('下午 3 至 4 点');
  expect(trace.reverse.label).toBe('下午 2 至 3 点');
  expect(trace.start.digits).toHaveLength(2);
  for (const [index, digit] of trace.up.digits.entries()) {
    expect(digit.reel).toBe(trace.reverse.digits[index].reel);
    expect(digit.top).toBeLessThan(trace.start.digits[index].top - digit.height * 0.2);
    expect(Math.abs(digit.top - trace.reverse.digits[index].top)).toBeLessThan(0.5);
    expect(trace.down.digits[index].top).toBeGreaterThan(digit.top);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('[data-reel]')).toHaveCount(0);
  await start.press('End');
  await end.press('Home');
  await end.press('ArrowRight');
  await expect(label).toHaveText('晚上11点至凌晨1点');
  expect(Math.abs((await label.boundingBox())!.y - trace.start.top)).toBeLessThan(1);
  await expect(page.locator('[data-reel]')).toHaveCount(0);
});

test('turning between pages 9 and 10 rolls both places without shifting the progress bar', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  await turn(page, 'year-pulse');
  await turn(page, 'genre-seasons');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await frames(page);
  const trace = await page.locator('.dock-current').evaluate(async current => {
    const track = document.querySelector('.dock-track')!;
    const sample = () => {
      const { x, y } = track.getBoundingClientRect();
      const reels = Array.from(current.querySelectorAll<HTMLElement>('[data-reel]'), node => node.dataset.reel);
      return { x, y, reels, value: current.textContent };
    };
    const samples = [sample()];
    for (const key of ['ArrowRight', 'ArrowLeft']) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
      samples.push(sample());
      await Promise.allSettled(current.getAnimations({ subtree: true }).map(animation => animation.finished));
      await new Promise(requestAnimationFrame);
      samples.push(sample());
    }
    return samples;
  });
  await saveFrames('page-counter', trace);
  expect(trace.map(sample => sample.value)).toEqual(['9', '10', '10', '9', '9']);
  expect(trace.map(sample => sample.reels.length)).toEqual([0, 2, 0, 2, 0]);
  for (const sample of trace) {
    expect(Math.abs(sample.x - trace[0].x)).toBeLessThan(0.5);
    expect(Math.abs(sample.y - trace[0].y)).toBeLessThan(0.5);
  }
});
