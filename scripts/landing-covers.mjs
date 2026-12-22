import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const collections = [
  1782559640, 594521223, 158796449, 1839077554, 968866186, 1719352567, 1398580507, 1417096546,
  1698016822, 1088310601, 193603857, 1411407226, 328074546, 268443092, 1021238101, 1519218381,
  1416941115, 918534711, 721224313, 1443287350, 1452233324, 1072125599, 1440864756, 1761687864,
  1594653981, 1538548871, 1257810218, 1165414460, 1530256325, 156116977, 978458457, 1545534900,
  1109714933, 1754934213, 1416925635, 1665303755, 1655349115, 1474991926, 752033492, 978453417,
  1668862636, 1476702180, 1065975345, 1725573073, 1779059876, 1794841863, 1728547546, 1441133180,
];
const storefronts = ['us', 'hk', 'tw', 'jp'];
const stride = 11;
const target = fileURLToPath(new URL('../src/lib/landing/covers.ts', import.meta.url));

async function lookup(ids, country) {
  const response = await fetch(`https://itunes.apple.com/lookup?id=${ids.join(',')}&country=${country}`);
  const { results } = await response.json();
  return results.filter(item => item.wrapperType === 'collection' && item.artworkUrl100);
}

async function catalog() {
  const found = new Map();
  for (const country of storefronts) {
    const missing = collections.filter(id => !found.has(id));
    if (missing.length === 0) break;
    for (const item of await lookup(missing, country)) found.set(item.collectionId, item);
  }
  const absent = collections.filter(id => !found.has(id));
  if (absent.length > 0) throw new Error(`No artwork for collections ${absent.join(', ')}`);
  return collections.map(id => found.get(id));
}

function tone(url) {
  const pixel = execFileSync('magick', [url, '-resize', '1x1!', '-depth', '8', '-format', '%[hex:p{0,0}]', 'info:']);
  return `#${pixel.toString().trim().slice(0, 6).toLowerCase()}`;
}

function interleave(items) {
  if (items.length % stride === 0) throw new Error(`Stride ${stride} must not divide ${items.length}`);
  return items.map((_, index) => items[(index * stride) % items.length]);
}

const albums = interleave(await catalog()).map(item => {
  const art = item.artworkUrl100.replace(/\/100x100bb\.jpg$/, '/{w}x{h}bb.webp');
  return { title: item.collectionName, artist: item.artistName, art, tone: tone(art.replace('{w}x{h}', '32x32')) };
});

const lines = albums.map(album => `  ${JSON.stringify(album)},`);
writeFileSync(target, `export interface LandingCover {
  title: string;
  artist: string;
  art: string;
  tone: string;
}

export const landingCovers: readonly LandingCover[] = [
${lines.join('\n')}
];
`);
console.log(`Wrote ${albums.length} covers to ${target}`);
