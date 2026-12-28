import { action, continueFromNotice, enter, expect, saveFrames, test, turn } from './report';

test('the poster switch stays below the wordmark when neither header action is available', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?demo=soundtrack');
  await continueFromNotice(page);
  await page.keyboard.press('End');
  await expect(page.locator('.poster .lens-seg')).toBeVisible();
  await expect(page.locator('.chrome-actions button')).toHaveCount(0);
  await expect(page.locator('.slide-frame')).toHaveCount(1);
  const wordmark = (await page.locator('.chrome-left > .wordmark').boundingBox())!;
  const controls = (await page.locator('.poster .lens-seg').boundingBox())!;
  expect(controls.y).toBeGreaterThanOrEqual(wordmark.y + wordmark.height);
});

test('the annual winner cover stays centered in its column independently of the caption', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  await turn(page, 'top-song');
  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }, { width: 1440, height: 850 }]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.locator('.sleeve-row').evaluate(row => {
      const box = row.getBoundingClientRect();
      const cover = row.querySelector('figure')!.getBoundingClientRect();
      return Math.abs((box.left + box.right - cover.left - cover.right) / 2);
    })).toBeLessThan(1);
  }
});

test('a triple winner names each entity and leaves room for the song note on a short phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/?demo=soundtrack');
  await continueFromNotice(page);
  await turn(page, 'top-song');
  await expect(page.locator('.title-block .rank-kicker')).toHaveText('单曲、专辑、艺人榜首都是');
  await expect(page.locator('.title-block .title')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.title-block dt')).toHaveText(['单曲', '专辑']);
  await expect(page.locator('.title-block .winner')).toHaveCount(2);
  const link = page.locator('.title-block .winner').first().locator('[data-action="song-link"]');
  await expect(link).toBeInViewport({ ratio: 1 });
  const cover = page.locator('.slide .sleeve');
  await expect(cover).toBeInViewport({ ratio: 1 });
  const note = page.locator('.slide .note');
  await expect(note).toBeInViewport({ ratio: 1 });
  const gaps = await note.evaluate(node => {
    const box = node.getBoundingClientRect();
    return {
      above: box.top - document.querySelector('.slide .sleeve')!.getBoundingClientRect().bottom,
      below: document.querySelector('.dock-bar')!.getBoundingClientRect().top - box.bottom,
    };
  });
  expect(gaps.above).toBeGreaterThanOrEqual(0);
  expect(gaps.below).toBeGreaterThanOrEqual(0);
});

test('long classical titles end inside the monthly panel on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await enter(page, 'classical');
  await turn(page, 'release-era');
  await expect(page.locator('.explain-host .sr-only')).toHaveText('听得最多的一首');
  await turn(page, 'year-pulse');
  await expect(page.locator('.month-result .winner')).toHaveCount(0);
  await page.locator('.lens-opt[value=songs]').click();
  const titles = page.locator('.month-result .winner');
  await expect(titles).toHaveCount(12);
  const long = await titles.evaluateAll(nodes => nodes.map(node => {
    const panel = node.closest('.month-result')!.getBoundingClientRect();
    const text = node.getBoundingClientRect();
    const entry = node.closest('.entry')!;
    return {
      cut: node.clientWidth < node.scrollWidth, overflow: getComputedStyle(node).textOverflow,
      inside: text.left > panel.left && text.right < panel.right,
      named: entry.querySelector('[role=radio]')!.getAttribute('aria-label')!.includes(node.textContent!)
        && node.closest('.leader')!.getAttribute('title') === node.textContent,
    };
  }));
  expect(long.some(title => title.cut)).toBe(true);
  expect(long.every(title => title.inside && title.named && title.overflow === 'ellipsis')).toBe(true);
});

test('the classical portrait explains its title and keeps the card brief while the poster uses the genre alone', async ({ page }) => {
  await enter(page, 'classical');
  await turn(page, 'identity');
  await expect(page.locator('.genre-mark')).toHaveAccessibleName('Classical');
  await expect(page.locator('.genre-mark')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.page-title')).toHaveText('听歌画像');
  await expect(page.getByRole('heading', { name: '先看是谁演奏的' })).toBeVisible();
  await expect(page.locator('.portrait')).toHaveText('不知道巴赫自己听会更喜欢谁的版本。');
  await expect(page.locator('.fact')).toHaveText('巴赫有 17 首上榜，由 3 组艺人演奏。');
  const face = page.locator('.readout .is-shown');
  await expect(face.locator('.readout-artist')).toHaveText('Glenn Gould');
  await expect(face.locator('.readout-name')).toHaveText('Goldberg Variations: Variation 1');
  await expect(face.locator('.readout-year')).toHaveCount(0);
  await expect(page.locator('.is-shown .record-rank')).toHaveText('年度单曲榜第 1 名');
  await turn(page, 'share-poster');
  const poster = page.locator('.sheet[aria-hidden="false"] canvas');
  await expect(poster).toHaveAttribute('aria-label', /Classical/);
  await expect(poster).not.toHaveAttribute('aria-label', /先看是谁/);
});

test('an album pick keeps the rank and changes the caption on the other side', async ({ page }) => {
  await page.goto('/?demo=kpop');
  await continueFromNotice(page);
  await page.keyboard.press('End');
  await expect(page.locator('.slide-frame[data-slide="share-poster"]')).toBeVisible();
  await expect(page.locator('.slide-frame')).toHaveCount(1);
  await page.keyboard.press('ArrowLeft');
  const flip = action(page, 'identity-flip');
  await expect(flip).toBeVisible();
  await expect(flip).not.toHaveClass(/is-airborne|is-tucked|is-revealing/);
  await expect(page.locator('.is-shown .record-rank')).toHaveText('年度单曲榜第 2 名');
  await expect(page.locator('.portrait')).toHaveText('要是店里突然放到《Lemon Soda》，我会假装还没逛完。');
  await flip.press('Enter');
  await expect(flip).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.is-shown .record-rank')).toHaveText('年度单曲榜第 5 名');
  await expect(page.locator('.portrait')).toContainText('K-Pop');
});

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
