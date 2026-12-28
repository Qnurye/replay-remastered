import type { Locale } from '../i18n/messages';

const regions = {
  sc: {
    serif: '"YanSong", "Songti SC", STSong, SimSun, "Noto Serif CJK SC", "Noto Serif SC"',
    sans: ['YouHei', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', 'Noto Sans CJK SC Regular', 'NotoSansCJKsc-Regular'],
  },
  tc: {
    serif: '"Songti TC", "Songti HK", "LiSong Pro", PMingLiU, MingLiU, "Noto Serif CJK TC", "Noto Serif TC", "Source Han Serif TC"',
    sans: [
      'PingFang TC', 'PingFang HK', 'Heiti TC', 'Microsoft JhengHei', 'Microsoft JhengHei UI',
      'Noto Sans CJK TC', 'Noto Sans CJK HK', 'Noto Sans HK', 'Source Han Sans TC', 'Noto Sans TC',
    ],
  },
  jp: {
    serif: '"Hiragino Mincho ProN", "Yu Mincho", YuMincho, "Noto Serif CJK JP", "Noto Serif JP"',
    sans: ['Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', 'Meiryo', 'Noto Sans CJK JP', 'Noto Sans JP'],
  },
  kr: {
    serif: 'AppleMyungjo, Batang, "Noto Serif CJK KR", "Noto Serif KR"',
    sans: ['Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans CJK KR', 'Noto Sans KR'],
  },
};

const byLanguage: Partial<Record<Locale, keyof typeof regions>> = {
  'zh-TW': 'tc',
  ja: 'jp',
  ko: 'kr',
};

export const signature = '"Replay Imprint", "Instrument Serif", Georgia, serif';
export const latinDisplay = 'Ogg, "Instrument Serif"';
export const traditionalSystemFonts = regions.tc.sans;

function familyList(names: string[]) {
  return [...new Set(names)].map(name => `"${name}"`).join(', ');
}

function catalogFallback(name: string) {
  return ['Hiragino Sans', 'Apple SD Gothic Neo', 'PingFang SC', name, 'Noto Sans CJK SC'];
}

export function fontFamilies(locale: Locale, usage: 'interface' | 'catalog' = 'interface') {
  const region = byLanguage[locale] ?? 'sc';
  const { serif, sans } = regions[region];
  const code = region.toUpperCase();
  const symbols = '"Replay Signs", "Noto Music", "Replay International"';
  const base = [...sans, `Replay Text ${code}`];
  const catalog = region === 'tc' ? ['Replay Catalog TC', 'Replay Extended TC'] : catalogFallback('Replay Catalog');
  const text = familyList([...base, ...catalog]);
  const black = `Replay Black ${code}`;
  const lastResort = region === 'tc' ? ['Replay Extended TC'] : catalogFallback('Replay Catalog Fallback');
  const displayFallback = region === 'sc' || region === 'tc'
    ? familyList([`Replay Catalog Serif ${code}`, `Replay Extended Serif ${code}`, ...base, ...lastResort])
    : text;
  const blackFonts = usage === 'catalog' ? [...sans, black] : [black, ...sans];
  const heavy = region === 'tc'
    ? `${symbols}, ${familyList([...blackFonts, 'Replay Catalog Black TC', 'Replay Extended Black TC', 'Replay Text TC', 'Replay Extended TC'])}`
    : `"${black}", ${symbols}, ${text}`;
  const heading = `${symbols}, ${serif}, "Replay Display ${code}", ${displayFallback}, Georgia, serif`;
  const system = '-apple-system, BlinkMacSystemFont, sans-serif';
  return {
    body: `Inter, ${symbols}, ${text}, ${system}`,
    heavy: `Inter, ${heavy}, ${system}`,
    display: `${latinDisplay}, ${heading}`,
    ui: `"IBM Plex Sans", Inter, ${symbols}, ${text}, sans-serif`,
    mono: `"IBM Plex Mono", "IBM Plex Sans", ${symbols}, ${text}, ui-monospace, monospace`,
  };
}
