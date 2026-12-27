import type { Locator, Page } from '@playwright/test';
import { action, expect, frames, test } from './report';

async function showHat(page: Page) {
  await page.goto('/?theme=christmas');
  const hat = action(page, 'hat-toss');
  await expect(action(page, 'christmas-toggle')).toHaveAttribute('aria-pressed', 'false');
  await expect(hat).toHaveCount(0);
  await action(page, 'christmas-toggle').tap();
  await expect(hat).toBeVisible();
  await hat.evaluate(async node => {
    await document.fonts.ready;
    await Promise.allSettled(node.parentElement!.getAnimations().map(animation => animation.finished));
  });
  return hat;
}

async function center(hat: Locator) {
  const rect = (await hat.boundingBox())!;
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

test('a tap sends the hat above the screen, then it can be caught and tossed again', async ({ page }) => {
  const hat = await showHat(page);
  const title = page.getByRole('heading', { level: 1 });
  const heading = await title.boundingBox();
  const home = await hat.boundingBox();
  await hat.tap();
  const positions = await hat.evaluate(node => {
    const animation = node.getAnimations()[0];
    animation.pause();
    const at = (progress: number) => {
      animation.currentTime = Number(animation.effect!.getTiming().duration) * progress;
      const { top, bottom } = node.getBoundingClientRect();
      return { top, bottom };
    };
    return { rising: at(0.09), gone: at(0.3), falling: at(0.66) };
  });
  expect(positions.rising.top).toBeLessThan(home!.y);
  expect(positions.gone.bottom).toBeLessThan(0);
  expect(positions.falling.top).toBeGreaterThan(0);
  expect(positions.falling.top).toBeLessThan(home!.y);
  await hat.tap();
  await hat.evaluate(async node => {
    const [flight] = node.getAnimations();
    await flight.finished;
  });
  expect(await hat.boundingBox()).toEqual(home);
  expect(await title.boundingBox()).toEqual(heading);
});

test('the hat follows a mouse drag and releases cleanly on Escape, drop and toggle off', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const hat = await showHat(page);
  const home = await center(hat);
  const drag = async () => {
    await page.mouse.move(home.x, home.y);
    await page.mouse.down();
    await page.mouse.move(home.x + 160, home.y + 85, { steps: 5 });
    const held = await center(hat);
    expect(held.x).toBeCloseTo(home.x + 160, 0);
    expect(held.y).toBeCloseTo(home.y + 85, 0);
  };
  await drag();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await center(hat)).toEqual(home);
  await drag();
  await page.mouse.up();
  await hat.evaluate(async node => {
    const [flight] = node.getAnimations();
    await flight.finished;
  });
  expect(await center(hat)).toEqual(home);
  await hat.press('Space');
  expect(await hat.evaluate(node => node.getAnimations().length)).toBe(1);
  await action(page, 'christmas-toggle').click();
  await expect(hat).toHaveCount(0);
  await action(page, 'menu-open').click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('reduced motion stops a toss and keeps the hat in place on the next tap', async ({ page }) => {
  const hat = await showHat(page);
  const home = await hat.boundingBox();
  await hat.press('Enter');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await frames(page);
  expect(await hat.boundingBox()).toEqual(home);
  await hat.tap();
  expect(await hat.evaluate(node => node.parentElement!.getAnimations({ subtree: true })
    .some(a => (a.effect as KeyframeEffect).getKeyframes().some(key => 'transform' in key)))).toBe(false);
  expect(await hat.boundingBox()).toEqual(home);
});
