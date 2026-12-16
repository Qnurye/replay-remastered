import fs from 'node:fs';
import { webcrypto } from 'node:crypto';

const subtle = webcrypto.subtle;
const TEAM_ID = process.env.APPLE_TEAM_ID || 'H85ZAMH38N';
const KEY_ID = process.env.MUSICKIT_KEY_ID || 'H4YTKRV6SU';
const STOREFRONT = process.env.APPLE_MUSIC_STOREFRONT || 'cn';

function base64Url(bytes) {
  return Buffer.from(bytes)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

function encodeJson(value) {
  return base64Url(Buffer.from(JSON.stringify(value), 'utf8'));
}

async function resolveDeveloperToken() {
  if (process.env.APPLE_MUSIC_DEVELOPER_TOKEN?.trim()) {
    return process.env.APPLE_MUSIC_DEVELOPER_TOKEN.trim();
  }
  const pem =
    process.env.MUSICKIT_PRIVATE_KEY?.trim() ||
    (process.env.MUSICKIT_PRIVATE_KEY_FILE?.trim()
      ? fs.readFileSync(process.env.MUSICKIT_PRIVATE_KEY_FILE.trim(), 'utf8')
      : '');
  if (!pem) {
    throw new Error('Set APPLE_MUSIC_DEVELOPER_TOKEN, MUSICKIT_PRIVATE_KEY, or MUSICKIT_PRIVATE_KEY_FILE.');
  }
  const cleaned = pem
    .replaceAll('\\n', '\n')
    .replace(/-----(?:BEGIN|END) PRIVATE KEY-----|\s/g, '');
  const key = await subtle.importKey(
    'pkcs8',
    Buffer.from(cleaned, 'base64'),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const iat = Math.floor(Date.now() / 1000);
  const header = encodeJson({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' });
  const payload = encodeJson({ iss: TEAM_ID, iat, exp: iat + 3600 });
  const message = `${header}.${payload}`;
  const signature = await subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    Buffer.from(message, 'utf8'),
  );
  return `${message}.${base64Url(new Uint8Array(signature))}`;
}

async function appleFetch(path, developerToken, musicUserToken) {
  const url = path.startsWith('http') ? path : `https://api.music.apple.com${path}`;
  const headers = { Authorization: `Bearer ${developerToken}` };
  if (musicUserToken) {
    headers['Music-User-Token'] = musicUserToken;
  }
  const res = await fetch(url, { headers });
  const body = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, body };
}

async function main() {
  const developerToken = await resolveDeveloperToken();
  const musicUserToken = process.env.APPLE_MUSIC_USER_TOKEN?.trim() || '';

  const storefrontCheck = await appleFetch(`/v1/storefronts/${STOREFRONT}`, developerToken, '');
  console.log('Developer Token check (/v1/storefronts):', storefrontCheck.status, storefrontCheck.ok ? 'PASS' : 'FAIL');
  if (!storefrontCheck.ok) {
    process.exit(1);
  }

  const chartCheck = await appleFetch(`/v1/catalog/${STOREFRONT}/charts?types=songs&limit=3`, developerToken, '');
  const sampleSong = chartCheck.body?.results?.songs?.[0]?.data?.[0];
  let corsHeader = null;
  let artworkStatus = null;
  if (sampleSong?.attributes?.artwork?.url) {
    const artUrl = sampleSong.attributes.artwork.url.replace('{w}', '600').replace('{h}', '600');
    const artRes = await fetch(artUrl, { headers: { Origin: 'http://127.0.0.1:5173' } });
    artworkStatus = artRes.status;
    corsHeader = artRes.headers.get('access-control-allow-origin');
  }

  console.log('\n[Day 0 #5] mzstatic CORS check:', { artworkStatus, accessControlAllowOrigin: corsHeader });
  console.log('[Day 0 #6] Catalog song fields (' + STOREFRONT + '):', {
    hasBgColor: Boolean(sampleSong?.attributes?.artwork?.bgColor),
    hasTextColor1: Boolean(sampleSong?.attributes?.artwork?.textColor1),
    hasComposerName: Boolean(sampleSong?.attributes?.composerName),
    hasReleaseDate: Boolean(sampleSong?.attributes?.releaseDate),
    hasPreviews: Boolean(sampleSong?.attributes?.previews?.length),
  });

  if (!musicUserToken) {
    console.log('\nAPPLE_MUSIC_USER_TOKEN not provided; skipped user-scoped Day 0 #1-#4 checks.');
    console.log('Re-run with APPLE_MUSIC_USER_TOKEN to inspect /v1/me/music-summaries.');
    return;
  }

  const summary = await appleFetch(
    '/v1/me/music-summaries?filter[year]=latest&views=top-artists,top-albums,top-songs&include=songs,albums,artists',
    developerToken,
    musicUserToken,
  );
  console.log('\n[Day 0 #1-#4] /v1/me/music-summaries status:', summary.status);
  if (!summary.ok || !summary.body?.data?.length) {
    console.log('No summary data returned.');
    return;
  }

  const items = summary.body.data;
  console.log('Periods returned:', items.map((item) => item.attributes));
  const yearEntry = items.find((item) => item.attributes?.period === 'year') || items[0];
  const topSongsView = yearEntry?.views?.['top-songs'];
  let totalSongs = topSongsView?.data?.length || 0;
  let pages = 1;
  let next = topSongsView?.next;
  while (next && pages < 10) {
    const pageRes = await appleFetch(next, developerToken, musicUserToken);
    if (!pageRes.ok) break;
    totalSongs += pageRes.body?.data?.length || 0;
    next = pageRes.body?.next;
    pages += 1;
  }

  console.log('Day 0 #1 year:', yearEntry?.attributes?.year);
  console.log('Day 0 #2 top-songs first page size:', topSongsView?.data?.length || 0, 'total walked:', totalSongs, 'pages:', pages);
  console.log('Day 0 #3 included count:', summary.body.included?.length || 0);
  console.log('Day 0 #4 month entries:', items.filter((item) => item.attributes?.period === 'month').map((item) => item.attributes));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
