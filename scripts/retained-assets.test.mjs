import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

let root;
let assets;
const bundle = new URL('./package-edgeone.mjs', import.meta.url).pathname;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'replay-deploy-'));
  assets = join(root, 'dist/assets');
  await cp('edgeone', join(root, 'edgeone'), { recursive: true });
});

afterEach(() => rm(root, { recursive: true, force: true }));

async function release(number, preview = false) {
  const version = String(number).padStart(8, '0');
  await rm(assets, { recursive: true, force: true });
  await mkdir(join(assets, 'fonts'), { recursive: true });
  await writeFile(join(root, 'dist/index.html'), `<script src="/assets/index-${version}.js"></script><link data-app-style>`);
  for (const file of ['index-*.js', 'render-page-*.js', 'report-*.css', 'fonts/serif-*.woff2', 'sample-*.png']) {
    await writeFile(join(assets, file.replace('*', version)), version);
  }
  for (const file of ['config.json', 'mutable.js', 'private-12345678.js.map']) {
    await writeFile(join(assets, file), version);
  }
  execFileSync(process.execPath, [bundle], {
    cwd: root,
    env: {
      REPLAY_ASSET_STORE: join(root, 'store'),
      EDGEONE_STAGING_WORKER: preview ? 'https://pr-7-am-rereplayed.qnurye.workers.dev' : '',
    },
  });
}

const deployed = file => readFile(join(root, 'dist-edgeone', file), 'utf8');

it('serves deferred chunks and their assets to old tabs with only the latest entry document', async () => {
  await release(1);
  await release(2);
  expect(await deployed('index.html')).toContain('index-00000002.js');
  expect(await deployed('assets/render-page-00000002.js')).toBe('00000002');
  for (const file of ['index-00000001.js', 'render-page-00000001.js', 'report-00000001.css', 'fonts/serif-00000001.woff2', 'sample-00000001.png']) {
    expect(await deployed('assets/' + file)).toBe('00000001');
  }
  expect(await deployed('assets/mutable.js')).toBe('00000002');
  await expect(readFile(join(assets, 'render-page-00000001.js'))).rejects.toMatchObject({ code: 'ENOENT' });
});

it('keeps eight previous releases, counts a retry once and excludes previews', async () => {
  await release(1);
  await release(20, true);
  await expect(deployed('assets/render-page-00000001.js')).rejects.toMatchObject({ code: 'ENOENT' });
  for (const number of [2, 3, 4, 5, 6, 7, 8, 9, 9]) await release(number);
  expect(await deployed('assets/render-page-00000001.js')).toBe('00000001');
  await expect(deployed('assets/render-page-00000020.js')).rejects.toMatchObject({ code: 'ENOENT' });
  await release(10);
  await expect(deployed('assets/render-page-00000001.js')).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await deployed('assets/render-page-00000002.js')).toBe('00000002');
});
