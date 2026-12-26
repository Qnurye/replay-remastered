import { action, expect, test } from './report';

test.use({ locale: 'en-US', reducedMotion: 'reduce' });

test('Traditional catalog faces stay off the landing page and load independently without system fonts', async ({ page }) => {
  const files: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith('.woff2')) files.push(path);
  });
  await page.goto('/');
  await expect(action(page, 'connect').first()).toBeVisible();
  const loaded = () => page.evaluate(() => Array.from(document.fonts)
    .filter(face => face.family.includes('Replay Extended'))
    .map(face => face.family));
  expect(await loaded()).toEqual([]);

  for (const [role, weight, family] of [
    ['display', 400, 'Replay Extended Serif TC'],
    ['body', 600, 'Replay Extended TC'],
    ['heavy', 900, 'Replay Extended Black TC'],
  ] as const) {
    await page.evaluate(({ role, weight }) => {
      const sample = document.createElement('p');
      sample.lang = 'zh-Hant';
      sample.textContent = '張國榮 㐵𠀾';
      sample.style.fontFamily = getComputedStyle(document.documentElement).getPropertyValue('--font-tc-' + role)
        .split(',').filter(name => name.includes('Replay ')).join(',');
      sample.style.fontWeight = String(weight);
      document.body.append(sample);
    }, { role, weight });
    await page.waitForFunction(name => Array.from(document.fonts).some(face =>
      face.family.includes(name) && face.status === 'loaded'), family, { timeout: 10_000 });
    await page.evaluate(async () => { await document.fonts.ready; });
    if (role === 'display') expect(await loaded()).not.toContainEqual(expect.stringContaining('Replay Extended TC'));
    if (role !== 'heavy') expect(await loaded()).not.toContainEqual(expect.stringContaining('Replay Extended Black TC'));
  }
  expect(files.filter(path => /\/(regular|serif|black)-\d{2}-/.test(path))).toHaveLength(6);
});
