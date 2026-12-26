import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { SITE_ORIGIN } from '../lib/season';
import { guides, languages, pagePath, tools } from './pages';
import { renderPage } from './render';

export function publicPages(): Plugin {
  const entries = new Map<string, string>();
  const paths = new Map<string, string>();
  for (const language of languages) {
    for (const id of ['index', ...guides, ...tools] as const) {
      const path = pagePath(id, language);
      const html = renderPage(id, language);
      paths.set(path, html);
      entries.set(resolve('.' + path + 'index.html'), html);
    }
  }

  const files = new Map([
    ['/robots.txt', `User-agent: *
Allow: /
Disallow: /token
Disallow: /artwork-proxy
Disallow: /c$

Sitemap: ${SITE_ORIGIN}/sitemap.xml
`],
    ['/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['/', ...paths.keys()].map(path => `  <url><loc>${SITE_ORIGIN}${path}</loc></url>`).join('\n')}
</urlset>
`],
  ]);

  return {
    name: 'replay-public-pages',
    enforce: 'pre',
    config: () => ({ build: { rollupOptions: { input: ['index.html', ...entries.keys()] } } }),
    resolveId: id => entries.has(id) ? id : null,
    load: id => entries.get(id),
    generateBundle() {
      for (const [path, source] of files) this.emitFile({ type: 'asset', fileName: path.slice(1), source });
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split('?')[0] ?? '';
        const file = files.get(path);
        if (file) {
          res.setHeader('Content-Type', path.endsWith('.xml') ? 'application/xml' : 'text/plain');
          res.end(file);
          return;
        }
        const html = paths.get(path);
        if (!html) return next();
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(await server.transformIndexHtml(path, html));
      });
    },
  };
}
