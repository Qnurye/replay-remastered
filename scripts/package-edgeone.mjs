import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import config from '../edgeone/config.mjs';
import { retainAssets } from './retain-assets.mjs';

const destination = 'dist-edgeone';
const preview = process.env.EDGEONE_STAGING_WORKER;
if (preview && !/^https:\/\/pr-\d+-am-rereplayed\.qnurye\.workers\.dev$/.test(preview)) {
  throw new Error('Expected a Replay Worker preview origin');
}
const html = await readFile('dist/index.html', 'utf8');
if (!html.includes('/assets/index-') || !html.includes('data-app-style')) throw new Error('Missing production build');
const source = await readFile('edgeone/relay.mjs', 'utf8');
const relay = preview ? source.replace('const preview = backend;', 'const preview = ' + JSON.stringify(preview) + ';') : source;
await rm(destination, { recursive: true, force: true });
await cp('dist', destination, { recursive: true, filter: name => name !== 'dist/_headers' && name !== 'dist/_redirects' });
if (!preview && process.env.REPLAY_ASSET_STORE) {
  await retainAssets(destination, process.env.REPLAY_ASSET_STORE, process.argv.slice(2));
}
await writeFile(destination + '/edgeone.json', JSON.stringify(config, null, 2));
await writeFile(destination + '/package.json', JSON.stringify({ private: true, type: 'module' }));
await mkdir(destination + '/edge-functions');
for (const route of ['token', 'artwork-proxy', 'c', '26']) {
  await writeFile(destination + '/edge-functions/' + route + '.js', relay);
}
