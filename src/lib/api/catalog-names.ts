import { cachedNames, isCatalogId, rememberNames } from '../catalog-name';
import type { Locale } from '../i18n';
import type { CatalogNames, CatalogRef } from '../types';
import { fetchDeveloperToken } from './musickit';
import { catalogLimits, catalogRequest, optionalLookup, parallelRequests } from './song-catalog';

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

export function localizedCatalog(region: string, locale: Locale) {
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

const nameFields = {
  songs: 'name,artistName,albumName,composerName,genreNames',
  artists: 'name',
  albums: 'name,artistName',
};

type NamesResponse = { data: { type: string; id: string; attributes?: CatalogNames }[] };

function nameBatches(sources: Iterable<CatalogRef>, locale: Locale) {
  const groups = new Map<string, { type: CatalogRef['type']; storefront: string; language: string; byId: Map<string, CatalogRef[]> }>();
  for (const source of sources) {
    if (!isCatalogId(source.id) || cachedNames(source, locale)) continue;
    if ((nonEnglishDefaults.get(source.storefront) ?? 'en') === locale) continue;
    const { storefront, language } = localizedCatalog(source.storefront, locale);
    const { type, id } = source;
    const key = storefront + '/' + type;
    const group = groups.get(key) ?? { type, storefront, language, byId: new Map<string, CatalogRef[]>() };
    const matches = group.byId.get(id) ?? [];
    matches.push(source);
    group.byId.set(id, matches);
    groups.set(key, group);
  }
  const batches = [];
  for (const { type, storefront, language, byId } of groups.values()) {
    const limit = catalogLimits[type];
    const ids = [...byId.keys()].sort();
    for (let i = 0; i < ids.length; i += limit) {
      const batch = ids.slice(i, i + limit);
      const path = `${storefront}/${type}?ids=${batch.join(',')}&l=${language}`
        + `&fields%5B${type}%5D=${nameFields[type]}&omit%5Bresource%3A${type}%5D=relationships`;
      const requested = new Map(batch.map(id => [id, byId.get(id)!]));
      batches.push({ type, path, requested });
    }
  }
  return batches;
}

export async function loadCatalogNames(sources: Iterable<CatalogRef>, locale: Locale, endpoint: string, cancel: AbortSignal) {
  if (cancel.aborted) return false;
  const batches = nameBatches(sources, locale);
  if (!batches.length) return false;
  let changed = false;
  await optionalLookup(cancel, 6000, async signal => {
    const { developerToken } = await fetchDeveloperToken(endpoint);
    let stopped = false;
    let next = 0;
    async function run() {
      while (!stopped && !signal.aborted && next < batches.length) {
        const { type, path, requested } = batches[next++];
        const response = await catalogRequest<NamesResponse>(path, developerToken, signal).catch(() => undefined);
        if (signal.aborted) return;
        if (response === null) stopped = true;
        if (!Array.isArray(response?.data)) continue;
        for (const item of response.data) {
          if (item?.type !== type || !item.attributes) continue;
          for (const source of requested.get(item.id) ?? []) {
            if (rememberNames(source, locale, item.attributes)) changed = true;
          }
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(parallelRequests, batches.length) }, run));
  });
  return changed && !cancel.aborted;
}
