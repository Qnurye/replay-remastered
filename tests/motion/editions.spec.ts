import { action, enter, expect, saveFrames, test, turn } from './report';

test('reversing a record and its poster keeps one visible title and a painted sheet', async ({ page }) => {
  await enter(page);
  await turn(page, 'identity');
  const flip = action(page, 'identity-flip');
  await expect(flip).not.toHaveClass(/is-airborne|is-tucked|is-revealing/);
  const faces = await flip.evaluate(async button => {
    if (!(button instanceof HTMLButtonElement)) throw new Error('Missing record control');
    const titles = [...document.querySelectorAll('.readout .face')];
    const trace = [];
    button.click();
    let reversed = false;
    const start = performance.now();
    do {
      await new Promise(requestAnimationFrame);
      const split = button.classList.contains('is-split');
      const visible = titles.filter(node => getComputedStyle(node).visibility === 'visible');
      trace.push({
        split,
        titles: visible.length,
        alpha: visible.length ? Number(getComputedStyle(visible[0]).opacity) : 0,
        fronts: button.querySelectorAll('.sleeve-card.is-front').length,
      });
      if (split && !reversed && performance.now() - start >= 32) {
        button.click();
        reversed = true;
      }
    } while ((!reversed || button.matches('.is-split, .is-settle')) && performance.now() - start < 2500);
    return { trace, reversed };
  });
  await saveFrames('record-turn', faces);
  expect(faces.reversed).toBe(true);
  expect(faces.trace.every(f => f.titles === 1 && f.alpha > 0.5 && f.fronts === 1)).toBe(true);
  await expect(flip).toHaveAttribute('aria-pressed', 'false');
  await expect(flip).not.toHaveClass(/is-split|is-settle/);

  await turn(page, 'share-poster');
  const print = page.locator('.poster .print');
  await expect(action(page, 'poster-enlarge')).toBeEnabled();
  await expect(print.locator('.sheet canvas')).toHaveCSS('opacity', '1');
  const sheets = await print.evaluate(async node => {
    const tab = document.querySelector('.poster .lens-seg')!;
    const selected = tab.querySelector<HTMLButtonElement>('button[aria-pressed=true]')!;
    const other = tab.querySelector<HTMLButtonElement>('button[aria-pressed=false]')!;
    const trace = [];
    const start = performance.now();
    other.click();
    let reversed = false;
    do {
      await new Promise(requestAnimationFrame);
      const stack = [...node.querySelectorAll('.sheet')];
      const backing = stack[0]?.querySelector('canvas');
      const clip = stack[1] && getComputedStyle(stack[1]).clipPath;
      const hidden = clip?.match(/([\d.]+)%/);
      const progress = hidden && 1 - Number(hidden[1]) / 100;
      trace.push({
        count: stack.length,
        active: stack.filter(sheet => sheet.getAttribute('aria-hidden') === 'false').length,
        painted: backing ? Number(getComputedStyle(backing).opacity) : 0,
        progress,
      });
      if (!reversed && progress && progress < 1) {
        selected.click();
        reversed = true;
      }
    } while ((!reversed || trace.at(-1)!.count > 1) && performance.now() - start < 4000);
    return { trace, reversed, selected: selected.getAttribute('aria-pressed') };
  });
  await saveFrames('poster-wipe', sheets);
  expect(sheets.reversed).toBe(true);
  expect(sheets.trace.every(f => f.count <= 2 && f.active === 1 && f.painted === 1)).toBe(true);
  expect(sheets.trace.at(-1)!.count).toBe(1);
  expect(sheets.selected).toBe('true');
  await expect(action(page, 'poster-enlarge')).toBeEnabled();
});
