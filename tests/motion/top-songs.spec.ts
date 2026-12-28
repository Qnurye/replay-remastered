import type { Page } from '@playwright/test';
import { REPORT_YEAR } from '../../src/lib/season';
import { importOfflineHistory } from './apple';
import { action, continueFromNotice, enter, expect, test, turn } from './report';

test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

async function openImported(page: Page, songs: readonly (readonly [description: string, milliseconds: number])[]) {
  await page.goto('/');
  await importOfflineHistory(page, [
    'Date Played,Track Identifier,Track Description,Play Count,Track Duration Milliseconds',
    ...songs.map(([description, duration], index) =>
      [`${REPORT_YEAR}0101`, 1000 + index, `"${description}"`, 90 - index, duration].join(',')),
  ].join('\n'));
  await continueFromNotice(page);
  await turn(page, 'top-songs');
}

const comparisonLines = (page: Page) => page.locator('.story-line').evaluate(node => {
  const box = node.getBoundingClientRect();
  const lineHeight = parseFloat(getComputedStyle(node).lineHeight);
  const lines: { text: string; right: number }[] = [];
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    for (let index = 0; index < text.length; index++) {
      range.setStart(text, index);
      range.setEnd(text, index + 1);
      const { top, bottom, right } = range.getBoundingClientRect();
      const line = lines[Math.floor(((top + bottom) / 2 - box.top) / lineHeight)] ??= { text: '', right: 0 };
      line.text += text.data[index].replace('\u00a0', ' ');
      line.right = Math.max(line.right, right);
    }
  }
  return lines.map(({ text, right }) => ({ text, fill: (right - box.left) / box.width }));
});

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('the selected song opens in its own row with a title link and separate play and select controls', async ({ page }) => {
  await enter(page);
  await turn(page, 'top-songs');
  const active = page.locator('.glass-row.is-active');
  const link = action(page, 'song-link');
  const play = active.locator('[data-action="preview-toggle"]');
  await expect(active).toHaveCount(1);
  await expect(link).toHaveText('Feather');
  await expect(page.getByText('Nujabes', { exact: true })).toHaveCount(1);
  expect(await page.locator('.glass-row').evaluateAll(rows =>
    rows.some(row => row.querySelector(':is(a, button) :is(a[href], button)')))).toBe(false);

  await action(page, 'song-select').nth(2).click();
  await expect(active).toHaveCount(1);
  await expect(link).toHaveText('20210310');
  await expect(link).toHaveAttribute('href', /^https:\/\/music\.apple\.com\//);
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(page.locator('.glass-row .cover')).toHaveCount(1);
  const [row, cover, title] = await Promise.all([active, play, link].map(async part => (await part.boundingBox())!));
  expect(cover.y).toBeGreaterThanOrEqual(row.y);
  expect(cover.y + cover.height).toBeLessThanOrEqual(row.y + row.height);
  expect(title.x).toBeGreaterThan(cover.x + cover.width);
  expect(Math.min(cover.width, cover.height)).toBeGreaterThanOrEqual(44);

  await play.click();
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  await expect(link).toHaveText('20210310');
  await play.click();
  await expect(play).toHaveAttribute('aria-pressed', 'false');
});

test('each comparison bar keeps its own name and length on one shared time scale', async ({ page }) => {
  await enter(page);
  await turn(page, 'top-songs');
  await expect(page.locator('.slot.is-long .slot-label')).toHaveText(/^20210310\s*7:31$/);
  await expect(page.locator('.slot.is-short .slot-label')).toHaveText(/^Feather\s*2:22$/);
  await expect(page.locator('.block')).toHaveCount(3);
  await expect(page.locator('.track').locator('.slot-label')).toHaveCount(0);
  const layout = await page.locator('.pack').evaluate(pack => {
    const box = (selector: string) => pack.querySelector(selector)!.getBoundingClientRect();
    const blocks = [...pack.querySelectorAll('.block')].map(node => node.getBoundingClientRect());
    return {
      pack: pack.getBoundingClientRect(),
      replay: box('.replay'),
      whole: box('.whole'),
      story: document.querySelector('.story-line')!.getBoundingClientRect(),
      blocks,
    };
  });
  const [first, second] = layout.blocks;
  expect(first.x).toBeCloseTo(layout.whole.x, 0);
  expect((second.x - first.x) / layout.whole.width).toBeCloseTo(142 / 451, 2);
  for (const [index, block] of layout.blocks.slice(1).entries()) {
    expect(block.left - layout.blocks[index].right).toBeCloseTo(3, 1);
    expect(block.left - first.left).toBeCloseTo(Math.round(block.left - first.left), 1);
  }
  expect(layout.story.bottom).toBeLessThan(layout.pack.y);
  expect(layout.replay.y - layout.pack.y).toBeCloseTo(layout.pack.right - layout.replay.right, 0);
  expect(layout.replay.bottom).toBeLessThanOrEqual(layout.whole.y);
  await expect(action(page, 'mix-replay')).toHaveText('');
  await expect(action(page, 'mix-replay')).toHaveAccessibleName('重播');
});

for (const [width, lines] of [
  [320, ['《20210310》7 分 31 秒，可以循环', '《Feather》3 次。']],
  [390, ['《20210310》7 分 31 秒，可以循环《Feather》3 次。']],
  [1100, ['《20210310》7 分 31 秒，可以循环《Feather》3 次。']],
] as const) {
  test('the comparison fills each line before it wraps at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await enter(page);
    await turn(page, 'top-songs');
    await expect.poll(async () => (await comparisonLines(page)).map(({ text }) => text)).toEqual(lines);
    const [first] = await comparisonLines(page);
    if (width < 1100) expect(first.fill).toBeGreaterThan(0.8);
    expect(first.fill).toBeLessThanOrEqual(1);
    const colors = await page.locator('.story').evaluate(story => {
      const ink = getComputedStyle(story).color;
      return [...story.querySelectorAll('.report-lead, .story-line')].map(node => getComputedStyle(node).color === ink);
    });
    expect(colors).toEqual([true, true]);
    expect(await overflow(page)).toBeLessThanOrEqual(1);
  });
}

test('the comparison refits when the page width changes', async ({ page }) => {
  await enter(page);
  await turn(page, 'top-songs');
  for (const [width, count] of [[320, 2], [390, 1], [320, 2]]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(async () => (await comparisonLines(page)).length).toBe(count);
  }
});

test('names too long for one line wrap inside the chart, the comparison and the open row', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await openImported(page, [
    ['Artist - The Extremely Long and Winding Title of a Song That Never Quite Wants to End (Anniversary Edition)', 601000],
    ['艺人 - 一首名字特别特别长的歌叫做在漫长的夜里等一班不会来的末班电车', 62000],
    ...Array.from({ length: 8 }, (_, index) => [`Artist - Song ${index}`, 180000] as const),
  ]);
  const lines = await comparisonLines(page);
  expect(lines.length).toBeGreaterThan(3);
  for (const { text, fill } of lines) {
    expect(fill).toBeLessThanOrEqual(1);
    expect(text).not.toMatch(/^[》，。]|《$/);
  }
  for (const { fill } of lines.slice(0, -1)) expect(fill).toBeGreaterThan(0.75);
  expect(lines.at(-1)!.text).toMatch(/电车》9 次。$/);
  expect(await overflow(page)).toBeLessThanOrEqual(1);
  const collisions = await page.locator('.glass-row').evaluateAll(rows => rows.filter(row => {
    const text = document.createRange();
    text.selectNodeContents(row.querySelector('.name')!);
    return text.getBoundingClientRect().right > row.querySelector('.time')!.getBoundingClientRect().left;
  }).length);
  expect(collisions).toBe(0);
  const [label, replay] = await Promise.all(['.is-long .slot-time', '.replay'].map(async selector =>
    (await page.locator(selector).boundingBox())!));
  expect(label.x + label.width).toBeLessThanOrEqual(replay.x);
});

test('similar lengths leave the lead, the total and the list without a comparison', async ({ page }) => {
  await openImported(page, Array.from({ length: 10 }, (_, index) => [`Artist - Song ${index}`, 180000 + index * 1000] as const));
  await expect(page.locator('.report-lead')).toHaveText('播放最多的十首单曲');
  await expect(page.locator('.pack, .story-line')).toHaveCount(0);
  await expect(page.locator('.total .duration')).toHaveText('30:45');
  const dial = page.locator('[data-gesture="song-dial"]');
  await dial.focus();
  await page.keyboard.press('ArrowRight');
  await expect(action(page, 'song-link')).toHaveText('Song 1');
  await expect(dial).toHaveAttribute('aria-valuetext', '#2 Song 1, 3:01');
});

test('songs leave the open row for the chart without being stretched', async ({ page }) => {
  await enter(page);
  await turn(page, 'top-songs');
  await expect(page.locator('.block')).toHaveCount(3);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const flights = await page.evaluate(async () => {
    document.querySelector<HTMLElement>('[data-action="mix-replay"]')!.click();
    const seen: { name: string; stretch: number; doubled: boolean }[] = [];
    do {
      await new Promise(requestAnimationFrame);
      for (const card of document.querySelectorAll('.s03-flight')) {
        const { a, d } = new DOMMatrixReadOnly(getComputedStyle(card).transform);
        const name = card.querySelector('.slot-name')!.textContent!;
        const doubled = [...document.querySelectorAll('.slot.is-filled .slot-name')].some(label => label.textContent === name);
        seen.push({ name, stretch: Math.abs(a / d - 1), doubled });
      }
    } while (document.querySelector('.slot:not(.is-filled), .s03-flight'));
    return seen;
  });
  expect([...new Set(flights.map(({ name }) => name))]).toEqual(['20210310', 'Feather']);
  expect(Math.max(...flights.map(({ stretch }) => stretch))).toBeLessThan(0.01);
  expect(flights.some(frame => frame.doubled)).toBe(false);
});
