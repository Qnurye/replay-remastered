import { readFile, readdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { appChunks } from '../src/lib/metric-fields.ts';

const html = await readFile('dist/index.html', 'utf8');
const tags = html.match(/<(?:script|link)\b[^>]*>/g) ?? [];
const scripts = new Set(tags.flatMap(tag => {
  const path = tag.match(/(?:src|href)="(\/assets\/[^"]+\.js)"/)?.[1];
  return path ? [path] : [];
}));
if (!scripts.size) throw new Error('No entry script found in dist/index.html');

const sizes = await Promise.all([...scripts].map(async path => gzipSync(await readFile('dist' + path)).length));
const size = sizes.reduce((total, bytes) => total + bytes, 0);
const limit = 100_000;
console.log('Startup JavaScript', size, 'gzip bytes across', scripts.size, 'files');
if (size > limit) throw new Error('Startup JavaScript exceeds ' + limit + ' gzip bytes');

const missing = (await readdir('dist/assets'))
  .filter(file => file.endsWith('.js'))
  .map(file => file.replace(/-[\w-]{8}\.js$/, ''))
  .filter(name => !appChunks.includes(name));
if (missing.length) throw new Error('Missing appChunks entries for ' + missing.join(', '));
