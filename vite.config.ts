import { defineConfig, type IndexHtmlTransformContext, type PreviewServer, type ViteDevServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { publicPages } from './src/guides/plugin';
import { linkPaths } from './src/lib/short-links';

const reportComponents = new Set([
  'StoryShell', 'NowPlayingCard', 'CoverPlayButton', 'GlassList', 'GlassDisclosure', 'InsightSlide',
  'LiquidLensSegmented', 'LiquidLensHandle', 'PosterDownload', 'DownloadSheet', 'PosterSavePreview', 'ReportEntryNotice', 'FactsSheet',
]);

const proxy = {
  '/token': 'http://127.0.0.1:8787',
  '/artwork-proxy': 'http://127.0.0.1:8787',
};

function serveShortLinks(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((req, _res, next) => {
    const url = req.url ?? '';
    const path = url.split('?')[0];
    if (linkPaths.includes(path) && (req.method === 'GET' || req.method === 'HEAD')) {
      req.url = '/index.html' + url.slice(path.length);
    }
    next();
  });
}

function moduleAssets({ bundle = {} }: IndexHtmlTransformContext, entry: string) {
  const paths = new Set<string>();
  function visit(path: string) {
    const chunk = bundle[path];
    if (chunk?.type !== 'chunk' || chunk.isEntry || paths.has(path)) return;
    paths.add(path);
    for (const css of chunk.viteMetadata?.importedCss ?? []) paths.add(css);
    chunk.imports.forEach(visit);
  }
  for (const chunk of Object.values(bundle)) {
    if (chunk.type === 'chunk' && chunk.name === entry && chunk.isDynamicEntry) visit(chunk.fileName);
  }
  return [...paths].map(path => '/' + path);
}

export default defineConfig({
  appType: 'mpa',
  plugins: [
    publicPages(),
    {
      name: 'replay-short-links',
      configureServer: serveShortLinks,
      configurePreviewServer: serveShortLinks,
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: '_redirects',
          source: linkPaths.map(path => path + ' / 200').join('\n') + '\n',
        });
      },
    },
    svelte(),
    {
      name: 'landing-assets',
      apply: 'build',
      enforce: 'post',
      transformIndexHtml: {
        order: 'post',
        handler(html, context) {
          if (context.path !== '/index.html') return html;
          const entries = { report: 'StoryShell', musickit: 'musickit' };
          return {
            html: html.replace(
              /<link rel="stylesheet"([^>]+href="\/assets\/[^"]+"[^>]*)>/g,
              '<link rel="preload" as="style"$1><template data-app-style>$&</template>',
            ),
            tags: Object.entries(entries).map(([group, entry]) => {
              const files = moduleAssets(context, entry).filter(path => !html.includes(`href="${path}"`));
              return { tag: 'meta', attrs: { name: group + '-assets', content: files.join(' ') }, injectTo: 'head' };
            }),
          };
        },
      },
      generateBundle(_, bundle) {
        const immutable = new Set(['assets/fonts/*']);
        for (const path of Object.keys(bundle)) {
          if (/^assets\/[^/]+-[\w-]{8}\.(?:js|css)$/.test(path)) immutable.add(path);
        }
        this.emitFile({
          type: 'asset',
          fileName: '_headers',
          source: 'https://:preview.qnurye.workers.dev/*\n  X-Robots-Tag: noindex\n' +
            [...immutable].map(path => `/${path}\n  Cache-Control: public, max-age=31536000, immutable\n`).join(''),
        });
      },
    },
  ],
  build: {
    modulePreload: { polyfill: false },
    assetsInlineLimit: file => /\.woff2?$/.test(file) ? false : undefined,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.endsWith('.css') || id.includes('/node_modules/')) return;
          if (id.includes('/fonts/catalog-tc/') || id.includes('/src/guides/')) return;
          const component = id.match(/\/([^/]+)\.svelte\?/)?.[1];
          return id.includes('/components/slides/') || id.endsWith('/ui/sheet-actions.css') || (component && reportComponents.has(component)) ? 'report' : 'ui';
        },
        assetFileNames: asset => asset.names.some(name => /\.woff2?$/.test(name))
          ? 'assets/fonts/[name]-[hash][extname]'
          : 'assets/[name]-[hash][extname]',
      },
    },
  },
  define: {
    'import.meta.env.VITE_BUILD_SHA': JSON.stringify(process.env.GITHUB_SHA?.match(/^[a-f0-9]{12}/)?.[0] ?? ''),
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    proxy,
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    proxy,
  },
  test: {
    environment: 'node',
    setupFiles: ['src/lib/i18n/__tests__/catalog.ts'],
    include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'],
  },
});
