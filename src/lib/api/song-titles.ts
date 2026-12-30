import { cachedTitle, isCatalogId, rememberTitle } from '../catalog-name';
import type { Locale } from '../i18n';
import type { CatalogTitle } from '../types';
import { fetchDeveloperToken } from './musickit';
import { batchSize, fetchCatalogBatch, optionalLookup, parallelRequests } from './song-catalog';

const nonEnglishDefaults = new Map(Object.entries({
  zh: 'cn', 'zh-TW': 'tw', 'zh-HK': 'hk mo', ja: 'jp', ko: 'kr', fr: 'cm ci fr ga',
  es: 'ar bo cl co cr do ec es gt hn mx ni pa pe py sv ve',
  de: 'at ch de', it: 'it', nl: 'nl', pt: 'br pt', ru: 'ru', sv: 'se',
}).flatMap(([locale, regions]) => regions.split(' ').map(region => [region, locale] as const)));

const english: Partial<Record<string, string>> = {
  us: 'en-US', jp: 'en-US', ca: 'en-CA', au: 'en-AU', nz: 'en-AU',
};

const frFRStorefronts = new Set('be bf bj cd cg ch ci cm dz eg fr ga gw gy kh la lb lu ma mg ml mr mu ne rw sc sn td tn tt us vu'.split(' '));
const esMXStorefronts = new Set('ar bo bz cl co cr do ec gt hn mx ni pa pe py sv us uy ve'.split(' '));

export function titleCatalog(region: string, locale: Locale) {
  const storefront = /^[a-z]{2}$/.test(region) ? region : 'us';
  switch (locale) {
    case 'zh':
      if (storefront === 'tw' || storefront === 'cn') return { storefront: 'cn', language: 'zh-Hans-CN' };
      return { storefront: storefront === 'sg' ? 'sg' : 'us', language: 'zh-Hans-CN' };
    case 'zh-TW':
      if (storefront === 'cn' || storefront === 'tw') return { storefront: 'tw', language: 'zh-Hant-TW' };
      return { storefront: ['hk', 'mo'].includes(storefront) ? storefront : 'us', language: 'zh-Hant-TW' };
    case 'en':
      return { storefront, language: english[storefront] ?? 'en-GB' };
    case 'ja':
      return { storefront: 'jp', language: 'ja' };
    case 'ko':
      return { storefront: storefront === 'us' ? 'us' : 'kr', language: 'ko' };
    case 'fr':
      if (storefront === 'ca') return { storefront, language: 'fr-CA' };
      return { storefront: frFRStorefronts.has(storefront) ? storefront : 'fr', language: 'fr-FR' };
    case 'es':
      if (storefront === 'es') return { storefront, language: 'es-ES' };
      return { storefront: esMXStorefronts.has(storefront) ? storefront : 'us', language: 'es-MX' };
  }
}

function titleBatches(sources: Iterable<CatalogTitle>, locale: Locale) {
  const groups = new Map<string, Map<string, CatalogTitle[]>>();
  for (const source of sources) {
    if (!isCatalogId(source.id) || cachedTitle(source, locale)) continue;
    if ((nonEnglishDefaults.get(source.storefront) ?? 'en') === locale) continue;
    const { storefront } = titleCatalog(source.storefront, locale);
    const group = groups.get(storefront) ?? new Map<string, CatalogTitle[]>();
    const matches = group.get(source.id) ?? [];
    matches.push(source);
    group.set(source.id, matches);
    groups.set(storefront, group);
  }
  const batches = [];
  for (const [storefront, group] of groups) {
    const { language } = titleCatalog(storefront, locale);
    const ids = [...group.keys()].sort();
    for (let i = 0; i < ids.length; i += batchSize) {
      batches.push({ storefront, language, group, ids: ids.slice(i, i + batchSize) });
    }
  }
  return batches;
}

export async function loadSongTitles(sources: Iterable<CatalogTitle>, locale: Locale, endpoint: string, cancel: AbortSignal) {
  if (cancel.aborted) return false;
  const batches = titleBatches(sources, locale);
  if (!batches.length) return false;
  let changed = false;
  await optionalLookup(cancel, 6000, async signal => {
    const { developerToken } = await fetchDeveloperToken(endpoint);
    let stopped = false;
    let next = 0;
    async function run() {
      while (!stopped && !signal.aborted && next < batches.length) {
        const { storefront, language, ids, group } = batches[next++];
        const songs = await fetchCatalogBatch(storefront, ids, developerToken, signal, { titleLanguage: language })
          .catch(() => undefined);
        if (signal.aborted) return;
        if (songs === null) stopped = true;
        songs?.forEach((song, id) => {
          for (const source of group.get(id) ?? []) rememberTitle(source, locale, song.attributes!.name);
          changed = true;
        });
      }
    }
    await Promise.all(Array.from({ length: Math.min(parallelRequests, batches.length) }, run));
  });
  return changed && !cancel.aborted;
}
