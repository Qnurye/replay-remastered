import { SITE_ORIGIN } from '../../src/lib/season';
import { action, expect, test } from './report';

const pages = ['/guides/', '/guides/apple-music-replay/', '/guides/apple-music-history/', '/guides/replay-poster/', '/tools/listening-time/', '/tools/listening-age/'];
const guideLinks = '[href*="/guides"], [href*="/tools"]';
const variants = [
  { prefix: '/en', lang: 'en', alternate: 'en' },
  { prefix: '/zh-hant', lang: 'zh-TW', alternate: 'zh-Hant' },
  { prefix: '', lang: 'zh-CN', alternate: 'zh-Hans' },
];

test.describe('public HTML without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the sitemap lists the home page and every page reachable from the guides directory', async ({ page, request }) => {
    const robots = await request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    expect(robots.headers()['content-type']).toContain('text/plain');
    expect(await robots.text()).toContain('Sitemap: ' + SITE_ORIGIN + '/sitemap.xml');

    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    expect(sitemap.headers()['content-type']).toContain('xml');
    const listed = await page.evaluate(xml => {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      return [...doc.getElementsByTagNameNS('http://www.sitemaps.org/schemas/sitemap/0.9', 'loc')].map(node => node.textContent);
    }, await sitemap.text());
    const expected = ['/', ...variants.flatMap(({ prefix }) => pages.map(path => prefix + path))];
    expect(listed.sort()).toEqual(expected.map(path => SITE_ORIGIN + path).sort());

    const reached = new Set(['/', '/guides/']);
    const titles = new Set<string>();
    const descriptions = new Set<string>();
    for (const path of reached) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      expect(new URL(page.url()).pathname).toBe(path);
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', SITE_ORIGIN + path);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', SITE_ORIGIN + path);
      await expect(page.locator('meta[name="robots"][content*="noindex" i]')).toHaveCount(0);
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
      const viewport = await page.locator('meta[name=viewport]').getAttribute('content');
      expect(viewport).not.toMatch(/maximum-scale|user-scalable\s*=\s*(no|0)/i);
      const title = await page.title();
      const description = await page.locator('meta[name=description]').getAttribute('content');
      expect(title).toContain('Replay');
      expect(description).toBeTruthy();
      titles.add(title);
      descriptions.add(description!);
      if (path === '/') {
        await expect(page.locator(guideLinks)).toHaveCount(0);
      } else {
        const current = variants.find(({ prefix }) => path.startsWith(prefix + '/'))!;
        const local = path.slice(current.prefix.length);
        await expect(page.locator('html')).toHaveAttribute('lang', current.lang);
        for (const { alternate, prefix } of variants) {
          await expect(page.locator(`link[hreflang="${alternate}"]`)).toHaveAttribute('href', SITE_ORIGIN + prefix + local);
        }
        await expect(page.locator('link[hreflang="x-default"]')).toHaveAttribute('href', SITE_ORIGIN + '/en' + local);
        if (local !== '/guides/') {
          const data = JSON.parse(await page.locator('script[type="application/ld+json"]').innerText());
          expect(data['@type']).toBe('BreadcrumbList');
          expect(data.itemListElement.map((crumb: { item: string }) => crumb.item)).toEqual([
            SITE_ORIGIN + current.prefix + '/guides/', SITE_ORIGIN + path,
          ]);
        }
        expect(await page.locator('main').innerText()).toBeTruthy();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(1);
      }
      for (const href of await page.locator('a[href]').evaluateAll(links => links.map(link => link.getAttribute('href')))) {
        if (href?.startsWith('/') && !/[?#]/.test(href)) reached.add(href);
      }
    }
    expect([...reached].sort()).toEqual(expected.sort());
    expect(titles.size).toBe(expected.length);
    expect(descriptions.size).toBe(expected.length);
    expect((await request.get('/guides/unknown/')).status()).toBe(404);
  });
});

test('the home page keeps the guide and tool links out of the report interface', async ({ page }) => {
  await page.goto('/?utm_source=test');
  await expect(action(page, 'history-open')).toBeVisible();
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', SITE_ORIGIN + '/');
  await expect(page.locator(guideLinks)).toHaveCount(0);
});

test('the directory opens the localized tool and language links keep the same tool', async ({ page }) => {
  await page.goto('/zh-hant/guides/');
  await page.locator('a[href="/zh-hant/tools/listening-time/"]').click();
  await page.getByRole('button', { name: '用範例試算' }).click();
  await expect(page.locator('output')).toContainText('26 天 7 小時 35 分鐘');
  await expect(page.locator('output')).toContainText('103.8 分鐘');
  await page.getByRole('button', { name: '清除' }).click();
  await expect(page.locator('#minutes')).toBeEmpty();
  await expect(page.locator('#days')).toHaveValue('365');
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page).toHaveURL(/\/en\/tools\/listening-time\/$/);
  await page.getByRole('link', { name: '简体' }).click();
  await expect(page).toHaveURL(/\/tools\/listening-time\/$/);
  await expect(page.locator('h1')).toHaveText('听歌时长换算器');
});

test('open the import sheet straight from the history guide', async ({ page }) => {
  await page.goto('/guides/');
  await page.locator('a[href="/guides/apple-music-history/"]').first().click();
  await page.locator('a[href="/#import"]').first().click();
  await expect(action(page, 'history-open')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('dialog')).toContainText('导入播放历史');
});

test('listening time uses the selected number of days and never submits inputs', async ({ page }) => {
  await page.goto('/en/tools/listening-time/');
  const requests: string[] = [];
  page.on('request', request => {
    if (['fetch', 'xhr', 'ping', 'document'].includes(request.resourceType())) requests.push(request.url());
  });
  await page.locator('#minutes').fill('1,501');
  await page.locator('#days').fill('10');
  await expect(page.locator('output')).toContainText('1 day 1 hour 1 minute');
  await expect(page.locator('output')).toContainText('150.1');
  await page.locator('#days').fill('0');
  await expect(page.locator('#days')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('output')).not.toContainText('150.1');
  await page.locator('#days').fill('1');
  await page.locator('#minutes').fill('６０');
  await page.locator('#days').fill('60');
  await expect(page.locator('output')).toContainText('1 hour total, 1 minute per day');
  await page.locator('#minutes').fill('1');
  await expect(page.locator('output')).toContainText('< 0.1 minutes per day');
  for (const minutes of ['-1', '1.2', '1,00', '1e2', '9007199254740992']) {
    await page.locator('#minutes').fill(minutes);
    await expect(page.locator('#minutes')).toHaveAttribute('aria-invalid', 'true');
  }
  await page.locator('#minutes').fill('0');
  await page.locator('#minutes').press('Enter');
  await expect(page.locator('output')).toContainText('0 minutes');
  expect(requests).toEqual([]);
});

test('listening age handles pasted years, old recordings and invalid dates', async ({ page }) => {
  await page.goto('/tools/listening-age/');
  const years = page.locator('#years');
  await years.fill('1998，2004 2010\n2016、2022');
  await expect(page.locator('output')).toContainText('34 岁');
  await expect(page.locator('output')).toContainText('2010');
  await years.fill('1901 1901 1901 1901 1901');
  await expect(page.locator('output')).toContainText('95 岁');
  for (const input of ['1901 1902', '1901 1901 1901 1901 1901 2100', '1901 1901 1901 1901 1901 2005abc']) {
    await years.fill(input);
    await expect(years).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('output')).not.toContainText('95 岁');
  }
});
