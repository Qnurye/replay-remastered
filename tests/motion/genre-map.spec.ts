import type { Page } from '@playwright/test';
import { importOfflineHistory } from './apple';
import { action, continueFromNotice, enter, expect, frames, saveFrames, test, turn } from './report';
import { REPORT_YEAR } from '../../src/lib/season';

const openRow = (page: Page) => page.locator('.genres .glass-row.is-active');

async function flight(page: Page, index: number, reverseAt?: number) {
  return action(page, 'genre-select').nth(index).evaluate(async (button, reverseAt) => {
    const row = button.closest('li')!;
    const sleeves = [...row.querySelectorAll('.sleeve')];
    const slots = [...row.querySelectorAll('.cover-slot')];
    const box = (node: Element) => {
      const origin = row.getBoundingClientRect();
      const rect = node.getBoundingClientRect();
      return { x: rect.x - origin.x, y: rect.y - origin.y, size: rect.width };
    };
    const start = sleeves.map(box);
    const targets = slots.map(box);
    const last = sleeves.length - 1;
    const reach = targets[last].y - start[last].y;
    const paint = () => new Promise<number>(requestAnimationFrame);
    const trace = [start];
    (button as HTMLElement).click();
    const began = await paint();
    let reversed = false;
    let still = 0;
    let now = began;
    while (still < 6 && now - began < 6000) {
      now = await paint();
      const pose = sleeves.map(box);
      still = Math.abs(pose[last].y - trace.at(-1)![last].y) < 0.05 && trace.length > 4 ? still + 1 : 0;
      trace.push(pose);
      if (reverseAt && !reversed && Math.abs(pose[last].y - start[last].y) > Math.abs(reach) * reverseAt) {
        (button as HTMLElement).click();
        reversed = true;
      }
    }
    return {
      start, targets, trace, reach, reversed,
      kept: sleeves.every((node, i) => node === row.querySelectorAll('.sleeve')[i]),
      covers: sleeves.length, songs: slots.length,
    };
  }, reverseAt);
}

function expectAt(actual: Array<{ x: number; y: number; size: number }>, wanted: typeof actual) {
  expect(actual).toHaveLength(wanted.length);
  for (const [i, box] of actual.entries()) {
    expect(Math.abs(box.x - wanted[i].x), `cover ${i} x`).toBeLessThan(1.5);
    expect(Math.abs(box.y - wanted[i].y), `cover ${i} y`).toBeLessThan(1.5);
    expect(Math.abs(box.size - wanted[i].size), `cover ${i} size`).toBeLessThan(1);
  }
}

test('stacked covers travel to their own song and turn back when interrupted', async ({ page }) => {
  await enter(page);
  await turn(page, 'genre-map');
  const interrupted = await flight(page, 1, 0.35);
  await saveFrames('interrupted', interrupted);
  expect(interrupted.reversed).toBe(true);
  expectAt(interrupted.trace.at(-1)!, interrupted.start);

  const opened = await flight(page, 1);
  await saveFrames('opened', opened);
  expect(opened.covers).toBe(3);
  expect(opened.songs).toBe(3);
  expect(opened.kept).toBe(true);
  expectAt(opened.trace.at(-1)!, opened.targets);
  const heights = opened.trace.map(pose => pose[2].y);
  const between = heights.filter(y => y > opened.start[2].y + 2 && y < opened.targets[2].y - 2);
  expect(new Set(between.map(Math.round)).size).toBeGreaterThan(3);
  expect(heights.every((y, i) => !i || y >= heights[i - 1] - 1)).toBe(true);

  for (const width of [320, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => openRow(page).evaluate(row => {
      const slots = [...row.querySelectorAll('.cover-slot')];
      return Math.max(...[...row.querySelectorAll('.sleeve')].map((sleeve, i) => {
        const a = sleeve.getBoundingClientRect();
        const b = slots[i].getBoundingClientRect();
        return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
      }));
    })).toBeLessThan(1.5);
  }
});

test('reduced motion places the covers without a flight', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page);
  await turn(page, 'genre-map');
  const { trace, start, targets } = await flight(page, 2);
  expectAt(trace.at(-1)!, targets);
  const moving = trace.filter(pose => pose[2].y > start[2].y + 2 && pose[2].y < targets[2].y - 2);
  expect(moving).toEqual([]);
});

test('a genre shares one color and one selection between the map and the list', async ({ page }) => {
  await enter(page);
  await turn(page, 'genre-map');
  const plates = action(page, 'genre-key');
  const rows = action(page, 'genre-select');
  const paint = (selector: string) => page.locator(selector).evaluateAll(async nodes => {
    await Promise.allSettled(nodes.flatMap(node => node.getAnimations().map(effect => effect.finished)));
    return nodes.map(node => getComputedStyle(node).backgroundColor);
  });
  await expect(rows).toHaveCount(await plates.count());
  expect(await paint('.genres .key')).toEqual(await paint('.map .plate'));

  await expect(page.locator('.genres .meta')).toHaveText(Array.from({ length: await rows.count() }, () => /^\d+%$/));
  await plates.nth(2).click();
  await expect(plates.nth(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(rows.nth(2)).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.row-frame.is-focus')).toHaveCount(1);
  await expect(openRow(page).locator('.row-frame')).toHaveCSS('opacity', '1');
  await expect.poll(async () => (await paint('.genres .key')).join() === (await paint('.map .plate')).join()).toBe(true);
  await rows.nth(1).click();
  await expect(plates.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(plates.nth(2)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.glass-row.is-active')).toHaveCount(1);
});

test('expanded songs show their title, artist and cover with the title as the only link', async ({ page }) => {
  await enter(page);
  await turn(page, 'genre-map');
  await flight(page, 0);
  const songs = openRow(page).locator('.samples li');
  await expect(songs).toHaveCount(3);
  await expect(page.locator('.slide-frame').getByText(/#\d/)).toHaveCount(0);
  await expect(page.locator('.genres :is(a, button) :is(a, button)')).toHaveCount(0);
  for (let i = 0; i < 3; i++) {
    const link = songs.nth(i).getByRole('link');
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAccessibleName((await songs.nth(i).locator('.track-name').textContent())!);
    await expect(link).toHaveAttribute('href', /^https:\/\/music\.apple\.com\//);
    const target = await songs.nth(i).evaluate(row => {
      row.scrollIntoView({ block: 'center', behavior: 'instant' });
      const slot = row.querySelector('.cover-slot')!.getBoundingClientRect();
      const hit = document.elementFromPoint(slot.x + slot.width / 2, slot.y + slot.height / 2);
      return { action: hit?.closest('a, button')?.getAttribute('data-action'), height: row.getBoundingClientRect().height };
    });
    expect(target.action).toBe('song-link');
    expect(target.height).toBeGreaterThanOrEqual(44);
  }
  await action(page, 'genre-select').first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(action(page, 'genre-select').nth(1)).toBeFocused();
});

test('genre shares include older and untagged recordings and fit a long genre name', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await importOfflineHistory(page, [
    'Date Played,Play Duration Milliseconds,Track Description,Play Count,Genre',
    ...Array.from({ length: 12 }, (_, i) => [
      REPORT_YEAR * 10000 + (i + 1) * 100 + 15, 240000, `Artist ${i} - Song ${i}`, 2,
      i < 9 ? 'Contemporary Singer/Songwriter' : 'Jazz',
    ].join(',')),
    `${REPORT_YEAR - 1}0101,240000,Artist A - Trio,1,Jazz`,
    `${REPORT_YEAR - 2}0101,240000,Artist B - Quartet,1,Jazz`,
    `${REPORT_YEAR - 3}0101,240000,Artist C - Unknown,1,`,
  ].join('\n'));
  await continueFromNotice(page);
  const meter = page.locator('.stage [role="progressbar"][aria-valuemax]');
  const count = Number(await meter.getAttribute('aria-valuemax'));
  const slide = page.locator('.slide-frame');
  for (let i = 2; i <= count && await slide.getAttribute('data-slide') !== 'genre-map'; i++) await turn(page, i);
  const heading = slide.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText(/你最喜爱的音乐流派是\s*Contemporary Singer\/\u200b?Songwriter\s*占听过歌曲的 60%/);
  await expect(heading).not.toContainText('榜单');
  for (const heavy of [false, true]) {
    await page.locator('.stage').evaluate((stage, on) => stage.toggleAttribute('data-heavy', on), heavy);
    await expect.poll(() => heading.locator('.genre-name').evaluate(node => {
      const text = node.firstChild!;
      const range = document.createRange();
      return ['Contemporary', 'Singer/', 'Songwriter'].map(word => {
        const start = text.textContent!.indexOf(word);
        range.setStart(text, start);
        range.setEnd(text, start + word.length);
        const rects = [...range.getClientRects()].filter(rect => rect.width > 1);
        return new Set(rects.map(rect => Math.round(rect.top))).size === 1 && rects.every(rect => rect.right <= innerWidth);
      });
    }), heavy ? 'heavy genre name' : 'serif genre name').toEqual([true, true, true]);
  }
  await frames(page, 4);
  const spill = await heading.evaluate(node => Math.max(
    document.documentElement.scrollWidth - innerWidth,
    ...[node, ...node.querySelectorAll<HTMLElement>('*')].map(part => part.scrollWidth - part.clientWidth - 1),
  ));
  expect(spill).toBeLessThanOrEqual(1);
});
