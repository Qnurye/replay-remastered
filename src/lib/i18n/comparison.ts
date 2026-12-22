import type { Locale } from './messages';

type Role = 'current' | 'earlier' | 'oldest' | 'newest';

const roles = {
  zh: { current: '当年新歌', earlier: '往年歌曲', oldest: '最早的一首', newest: '最新的一首' },
  'zh-TW': { current: '當年新歌', earlier: '往年歌曲', oldest: '最早的一首', newest: '最新的一首' },
  en: { current: 'New release', earlier: 'Older release', oldest: 'Oldest track', newest: 'Newest track' },
  ja: { current: 'その年の新曲', earlier: '前年以前の曲', oldest: '最も古い曲', newest: '最も新しい曲' },
  ko: { current: '해당 연도 신곡', earlier: '이전 발매곡', oldest: '가장 오래된 곡', newest: '가장 최신 곡' },
  fr: { current: 'Nouveauté', earlier: 'Titre antérieur', oldest: 'Le plus ancien', newest: 'Le plus récent' },
  es: { current: 'Novedad', earlier: 'Tema anterior', oldest: 'El más antiguo', newest: 'El más reciente' },
} satisfies Record<Locale, Record<Role, string>>;

export function comparisonRole(locale: Locale, rank: number, role: Role) {
  const label = roles[locale][role];
  if (role === 'oldest' || role === 'newest') return label;
  const position = locale === 'zh' || locale === 'zh-TW' ? `年榜 #${rank}` : `#${rank}`;
  return `${label} · ${position}`;
}
