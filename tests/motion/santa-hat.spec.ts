import type { Locator, Page } from '@playwright/test';
import { action, expect, frames, test } from './report';

async function openLanding(page: Page) {
  await page.goto('/?theme=christmas');
  const tree = action(page, 'christmas-toggle');
  const branch = tree.locator('.tree-hat');
  const hat = action(page, 'hat-return');
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  await expect(tree.locator('[data-glass-lens]')).toHaveCount(0);
  await expect(branch).toBeVisible();
  await expect(hat).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  return { tree, branch, hat };
}

async function land(hat: Locator) {
  await expect(hat).toBeVisible();
  await hat.evaluate(async node => {
    await Promise.allSettled(node.getAnimations().map(animation => animation.finished));
  });
  await frames(hat.page());
}

async function center(target: Locator) {
  const rect = (await target.boundingBox())!;
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

test('the tree drops its hat on Apple and tapping the hat turns the scene off for good', async ({ page }) => {
  const { tree, branch, hat } = await openLanding(page);
  const title = page.getByRole('heading', { level: 1 });
  const heading = await title.boundingBox();
  const snow = () => tree.evaluate(node => getComputedStyle(node, '::after').animationName);
  expect(await snow()).toBe('none');
  await tree.tap();
  await land(hat);
  await expect(tree).toHaveAttribute('aria-pressed', 'true');
  await expect(branch).toBeHidden();
  expect(await snow()).toContain('snow');
  const a = await title.locator('.apple').evaluate(node => {
    const range = new Range();
    const text = document.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode()!;
    range.setStart(text, 0);
    range.setEnd(text, 1);
    return { letter: range.toString(), ...range.getBoundingClientRect().toJSON() };
  });
  expect(a.letter).toBe('A');
  const home = (await hat.boundingBox())!;
  expect(a.x + a.width / 2).toBeGreaterThan(home.x);
  expect(a.x + a.width / 2).toBeLessThan(home.x + home.width);
  expect(home.y).toBeLessThan(a.y);
  expect(home.y + home.height).toBeGreaterThan(a.y);
  await hat.tap();
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  expect(await snow()).toBe('none');
  await expect(hat).toBeHidden();
  await expect(branch).toBeVisible();
  expect(await title.boundingBox()).toEqual(heading);
  for (const element of [tree, hat]) {
    expect(await element.evaluate(node => node.getAnimations({ subtree: true }).length)).toBe(0);
  }
});

test('a mouse drag follows the pointer and returns the hat to the tree on release', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { tree, branch, hat } = await openLanding(page);
  await tree.click();
  await land(hat);
  const home = await center(hat);
  const grab = async () => {
    await page.mouse.move(home.x, home.y);
    await page.mouse.down();
    await page.mouse.move(home.x + 160, home.y + 85, { steps: 5 });
    const held = await center(hat);
    expect(held.x).toBeCloseTo(home.x + 160, 0);
    expect(held.y).toBeCloseTo(home.y + 85, 0);
  };
  await grab();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await center(hat)).toEqual(home);
  await grab();
  await page.mouse.up();
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  await expect(hat).toBeHidden();
  await expect(branch).toBeVisible();
  await action(page, 'menu-open').click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('toggling mid-flight redirects the same hat from its current position', async ({ page }) => {
  const { tree, branch, hat } = await openLanding(page);
  await tree.tap();
  await land(hat);
  const turn = await tree.evaluate(async button => {
    if (!(button instanceof HTMLButtonElement)) throw new Error('Missing tree button');
    const cap = document.querySelector<HTMLElement>('[data-action="hat-return"]')!;
    const position = () => cap.getBoundingClientRect().top;
    const home = position();
    button.click();
    await Promise.resolve();
    const returning = cap.getAnimations()[0];
    returning.pause();
    returning.currentTime = Number(returning.effect!.getTiming().duration) / 2;
    const halfway = position();
    button.click();
    await Promise.resolve();
    const drop = cap.getAnimations()[0];
    drop.pause();
    drop.currentTime = 0;
    const start = position();
    drop.play();
    return { home, halfway, start };
  });
  expect(turn.halfway).toBeLessThan(turn.home);
  expect(turn.start).toBeCloseTo(turn.halfway, 0);
  await land(hat);
  await tree.tap();
  await expect(hat).toBeHidden();
  await expect(branch).toBeVisible();
});

test('reduced motion uses instant switches and returns keyboard focus to the tree', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { tree, branch, hat } = await openLanding(page);
  await tree.press('Space');
  await expect(hat).toBeVisible();
  expect(await hat.evaluate(node => node.getAnimations().length)).toBe(0);
  await hat.press('Enter');
  await expect(tree).toBeFocused();
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  await expect(hat).toBeHidden();
  await expect(branch).toBeVisible();
});

test('closing before the first download finishes leaves the hat on the tree', async ({ page }) => {
  const { tree, branch, hat } = await openLanding(page);
  const script = /\/SantaHat-[\w-]+\.js$/;
  let release!: () => void;
  const download = new Promise<void>(resolve => { release = resolve; });
  await page.route(script, async route => {
    await download;
    await route.continue();
  });
  await Promise.all([page.waitForRequest(script), tree.tap()]);
  await tree.tap();
  release();
  await expect(hat).toBeAttached();
  await frames(page);
  await expect(hat).toBeHidden();
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  await expect(branch).toBeVisible();
  expect(await hat.evaluate(node => node.getAnimations().length)).toBe(0);
});

test('the static hat still closes the scene if the motion script fails to load', async ({ page }) => {
  const { tree, branch, hat } = await openLanding(page);
  await page.route(/\/SantaHat-[\w-]+\.js$/, route => route.abort());
  await tree.tap();
  await expect(hat).toBeVisible();
  await expect(branch).toBeHidden();
  await hat.tap();
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  await expect(branch).toBeVisible();
});
