import { APP_EDITION, APP_NAME, APP_TITLE, GITHUB_REPO, SITE_ORIGIN } from '../lib/season';
import { historyGuide, posterGuide, replayGuide } from './articles';
import { ageTool, timeTool } from './tool-pages';
import { guides, languages, locales, pagePath, pages, tools, type Language, type PageId } from './pages';

const navigation = {
  zh: {
    guides: '听歌指南', tools: '音乐工具', breadcrumb: '页面位置',
    home: '年度报告首页', credit: 'Remastered 是第三方工具。',
    image: '专辑封面组成的飘带环绕 Replay ’26 Remastered 字标',
  },
  'zh-TW': {
    guides: '聽歌指南', tools: '音樂工具', breadcrumb: '頁面位置',
    home: '年度回顧首頁', credit: 'Remastered 是第三方工具。',
    image: '專輯封面組成的飄帶環繞 Replay ’26 Remastered 字樣',
  },
  en: {
    guides: 'Guides', tools: 'Tools', breadcrumb: 'Breadcrumb',
    home: 'Report home', credit: 'Remastered is independent of Apple.',
    image: 'A ribbon of album covers around the Replay ’26 Remastered wordmark',
  },
};

function trackList(ids: readonly Exclude<PageId, 'index'>[], language: Language) {
  return ids.map(id => {
    const item = pages[id][language];
    return `<li><a href="${pagePath(id, language)}">
      <strong>${item.label}</strong>
      <span>${item.hint}</span>
    </a></li>`;
  }).join('');
}

function directory(language: Language) {
  const labels = navigation[language];
  const { label } = pages.index[language];
  return `
    <div class="cover">
      <h1><em>Apple Music Replay</em> ${label}</h1>
      <div class="record" aria-hidden="true"></div>
    </div>
    <div class="sides">
      <section>
        <h2>${labels.guides}</h2>
        <ol class="tracks">${trackList(guides, language)}</ol>
      </section>
      <section>
        <h2>${labels.tools}</h2>
        <ol class="tracks">${trackList(tools, language)}</ol>
      </section>
    </div>`;
}

const content = { replay: replayGuide, history: historyGuide, poster: posterGuide, time: timeTool, age: ageTool };

function breadcrumbs(id: Exclude<PageId, 'index'>, language: Language) {
  const crumbs = (['index', id] as const).map((part, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name: pages[part][language].label,
    item: SITE_ORIGIN + pagePath(part, language),
  }));
  const data = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs };
  return `<script type="application/ld+json">${JSON.stringify(data)}</script>
    <nav aria-label="${navigation[language].breadcrumb}">
      <a href="${pagePath('index', language)}">${pages.index[language].label}</a>
      <span aria-current="page">${pages[id][language].label}</span>
    </nav>`;
}

export function renderPage(id: PageId, language: Language) {
  const locale = locales[language];
  const labels = navigation[language];
  const calculator = id === 'age' || id === 'time';
  const copy = pages[id][language];
  const url = SITE_ORIGIN + pagePath(id, language);
  const title = `${copy.title} | ${APP_TITLE}`.replaceAll('&', '&amp;');
  const description = copy.summary.replaceAll('&', '&amp;');
  const english = SITE_ORIGIN + pagePath(id, 'en');
  const alternates = languages.map(key =>
    `<link rel="alternate" hreflang="${locales[key].hreflang}" href="${SITE_ORIGIN}${pagePath(id, key)}">`
  ).join('\n  ');
  const switches = languages.filter(key => key !== language).map(key =>
    `<a href="${pagePath(id, key)}" lang="${locales[key].lang}">${locales[key].label}</a>`
  ).join('');
  return `<!doctype html>
<html lang="${locale.lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${url}">
  ${alternates}
  <link rel="alternate" hreflang="x-default" href="${english}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${APP_TITLE}">
  <meta property="og:locale" content="${locale.og}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${SITE_ORIGIN}/og.png?v=cd073a8d">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${labels.image}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="#11100f">
  <link rel="icon" type="image/png" href="/favicon.png">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="stylesheet" href="/src/guides/guide.css">
  ${calculator ? '<script type="module" src="/src/guides/calculator.ts"></script>' : ''}
</head>
<body>
  <header>
    <a class="brand" href="/" lang="en"><strong>${APP_NAME}</strong> <span>${APP_EDITION}</span></a>
    <div class="languages">${switches}</div>
  </header>
  <main>
    ${id === 'index' ? directory(language) : `
      ${breadcrumbs(id, language)}
      <article>
        <h1>${copy.title.replace('Apple Music', 'Apple&nbsp;Music')}</h1>
        ${content[id](language)}
      </article>`}
  </main>
  <footer>
    <a href="/">${labels.home}</a>
    <a href="${GITHUB_REPO}" lang="en">GitHub</a>
    <span>${labels.credit}</span>
  </footer>
</body>
</html>`;
}
