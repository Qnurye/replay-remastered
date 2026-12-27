import type { Locale } from './messages';

type Role = 'current' | 'earlier' | 'oldest' | 'newest';

const roles = {
  zh: { current: '最常听的新歌', earlier: '最常听的老歌', oldest: '最早的一首', newest: '最新的一首' },
  'zh-TW': { current: '最常聽的新歌', earlier: '最常聽的老歌', oldest: '最早的一首', newest: '最新的一首' },
  en: { current: 'Top new release', earlier: 'Top older release', oldest: 'Oldest track', newest: 'Newest track' },
  ja: { current: '一番聴いた新曲', earlier: '一番聴いた旧作', oldest: '最も古い曲', newest: '最も新しい曲' },
  ko: { current: '가장 많이 들은 신곡', earlier: '가장 많이 들은 구곡', oldest: '가장 오래된 곡', newest: '가장 최신 곡' },
  fr: { current: 'Nouveauté la plus écoutée', earlier: 'Ancien titre le plus écouté', oldest: 'Le plus ancien', newest: 'Le plus récent' },
  es: { current: 'Novedad más escuchada', earlier: 'Tema anterior más escuchado', oldest: 'El más antiguo', newest: 'El más reciente' },
} satisfies Record<Locale, Record<Role, string>>;

export function comparisonRole(locale: Locale, role: Role) {
  return roles[locale][role];
}

export function comparisonGap(locale: Locale, years: number) {
  const labels = {
    zh: ['两首歌相隔', '年'],
    'zh-TW': ['兩首歌相隔', '年'],
    en: ['', years === 1 ? 'year apart' : 'years apart'],
    ja: ['2曲の差は', '年'],
    ko: ['', '년 차이'],
    fr: ['', years === 1 ? 'an d’écart' : 'ans d’écart'],
    es: ['', years === 1 ? 'año de diferencia' : 'años de diferencia'],
  } satisfies Record<Locale, [string, string]>;
  const [lead, unit] = labels[locale];
  return [lead, String(years), unit] as const;
}
