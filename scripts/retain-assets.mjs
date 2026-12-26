import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const previousReleases = 24;

export function selectReleases(deployed, main, merged) {
  const recent = new Set([...deployed, ...main].filter(sha => merged.has(sha)));
  return [...recent].slice(0, previousReleases).reverse();
}

async function hashedFiles(root) {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries.filter(file => file.isFile())
    .map(file => relative(root, join(file.parentPath, file.name)))
    .filter(path => /^(?:fonts\/)?[\w.-]+-[\w-]{8}\.(?:js|css|woff2?|png)$/.test(path));
}

async function snapshot(directory, cache) {
  const assets = join(directory, 'assets');
  const html = await readFile(join(directory, 'index.html'), 'utf8');
  const entry = html.match(/src="\/assets\/(index-[\w-]{8}\.js)"/)?.[1];
  const files = await hashedFiles(assets);
  if (!entry || !files.includes(entry)) throw new Error('Missing versioned entry script');
  for (const file of files) await copyFile(join(assets, file), join(cache, file));
  return { entry, files };
}

export async function retainAssets(destination, store, previous) {
  const output = join(destination, 'assets');
  const cache = join(store, 'assets');
  const index = join(store, 'releases.json');
  await mkdir(join(cache, 'fonts'), { recursive: true });
  await mkdir(join(output, 'fonts'), { recursive: true });
  const history = new Map(JSON.parse(await readFile(index, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '[]';
    throw error;
  })));
  for (const directory of previous) {
    const { entry, files } = await snapshot(directory, cache);
    history.set(entry, files);
  }
  const { entry, files } = await snapshot(destination, cache);
  history.delete(entry);
  history.set(entry, files);
  const releases = [...history].slice(-1 - previousReleases);
  const keep = new Set(releases.flatMap(([, paths]) => paths));
  const current = new Set(files);
  for (const file of await hashedFiles(cache)) {
    if (current.has(file)) continue;
    if (keep.has(file)) await copyFile(join(cache, file), join(output, file));
    else await rm(join(cache, file));
  }
  await writeFile(index, JSON.stringify(releases));
}
