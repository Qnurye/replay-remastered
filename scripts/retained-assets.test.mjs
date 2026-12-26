import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { selectReleases } from './retain-assets.mjs';

let root;
const bundle = fileURLToPath(new URL('./package-edgeone.mjs', import.meta.url));

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'replay-deploy-'));
  await cp('edgeone', join(root, 'edgeone'), { recursive: true });
});

afterEach(() => rm(root, { recursive: true, force: true }));

async function build(number, directory) {
  const version = String(number).padStart(8, '0');
  const assets = join(directory, 'assets');
  await mkdir(join(assets, 'fonts'), { recursive: true });
  await writeFile(join(directory, 'index.html'), `<script src="/assets/index-${version}.js"></script><link data-app-style>`);
  for (const file of ['index-*.js', 'render-page-*.js', 'report-*.css', 'fonts/serif-*.woff2', 'sample-*.png']) {
    await writeFile(join(assets, file.replace('*', version)), version);
  }
  if (number === 1) {
    for (const file of ['config.json', 'mutable.js', 'private-12345678.js.map']) await writeFile(join(assets, file), version);
  }
  return directory;
}

async function release(number, { preview = false, history = [] } = {}) {
  const dist = join(root, 'dist');
  await rm(dist, { recursive: true, force: true });
  await build(number, dist);
  execFileSync(process.execPath, [bundle, ...history], {
    cwd: root,
    env: {
      REPLAY_ASSET_STORE: join(root, 'store'),
      EDGEONE_STAGING_WORKER: preview ? 'https://pr-7-am-rereplayed.qnurye.workers.dev' : '',
    },
  });
}

const deployed = file => readFile(join(root, 'dist-edgeone', file), 'utf8');

it('keeps unique deployed builds including manual releases that later merged', () => {
  const main = ['merge', 'earlier'];
  const merged = new Set([...main, 'manual', 'unreleased']);
  const runs = ['merge', 'other-branch', 'manual', 'manual', 'earlier'];
  expect(selectReleases(runs, main, merged)).toEqual(['earlier', 'manual', 'merge']);
  expect(selectReleases([], main, merged)).toEqual(['earlier', 'merge']);
});

it('seeds the twenty newest builds in deployment order', () => {
  const main = Array.from({ length: 25 }, (_, index) => String(25 - index));
  const runs = ['24', '25', '24', '23'];
  const releases = selectReleases(runs, main, new Set(main));
  expect(releases).toHaveLength(20);
  expect(releases.at(0)).toBe('6');
  expect(releases.slice(-3)).toEqual(['23', '25', '24']);
});

it('serves deferred chunks and their assets to old tabs with only the latest entry document', async () => {
  await release(1);
  await release(2);
  expect(await deployed('index.html')).toContain('index-00000002.js');
  expect(await deployed('assets/render-page-00000002.js')).toBe('00000002');
  for (const file of ['index-00000001.js', 'render-page-00000001.js', 'report-00000001.css', 'fonts/serif-00000001.woff2', 'sample-00000001.png']) {
    expect(await deployed('assets/' + file)).toBe('00000001');
  }
  for (const file of ['config.json', 'mutable.js', 'private-12345678.js.map']) {
    await expect(deployed('assets/' + file)).rejects.toMatchObject({ code: 'ENOENT' });
  }
  await expect(readFile(join(root, 'dist/assets/render-page-00000001.js'))).rejects.toMatchObject({ code: 'ENOENT' });
});

it('seeds twenty previous builds, counts a retry once and excludes previews', async () => {
  const history = [];
  for (let i = 1; i <= 20; i++) history.push(await build(i, join(root, String(i))));
  await release(21, { history });
  await release(30, { preview: true });
  await expect(deployed('assets/render-page-00000001.js')).rejects.toMatchObject({ code: 'ENOENT' });
  await release(21);
  expect(await deployed('assets/render-page-00000001.js')).toBe('00000001');
  await expect(deployed('assets/render-page-00000030.js')).rejects.toMatchObject({ code: 'ENOENT' });
  await release(22);
  await expect(deployed('assets/render-page-00000001.js')).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await deployed('assets/render-page-00000002.js')).toBe('00000002');
});
