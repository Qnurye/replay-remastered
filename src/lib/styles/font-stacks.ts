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
const music = '"Replay Signs", "Noto Music"';

function familyList(names: string[]) {
  return [...new Set(names)].map(name => `"${name}"`).join(', ');
}

export function displayFamily(code: string, native?: string) {
  const display = [`Replay Display ${code}`];
  if (code === 'SC' || code === 'TC') display.push(`Replay Catalog Serif ${code}`, `Replay Extended Serif ${code}`);
  if (code === 'TC') display.push('Replay Dialects TC');
  return [latinDisplay, music, native, familyList(display), 'Georgia, serif'].filter(Boolean).join(', ');
}

export function fontFamilies(locale: Locale, usage: 'interface' | 'catalog' = 'interface') {
  const region = byLanguage[locale] ?? 'sc';
  const { serif, sans } = regions[region];
  const code = region.toUpperCase();
  const symbols = `${music}, "Replay International"`;
  const catalog = region === 'tc'
    ? ['Replay Catalog TC', 'Replay Extended TC']
    : ['Hiragino Sans', 'Apple SD Gothic Neo', 'PingFang SC', 'Replay Catalog', 'Noto Sans CJK SC'];
  const text = familyList([...sans, `Replay Text ${code}`, ...catalog]);
  const black = `Replay Black ${code}`;
  const blackFonts = usage === 'catalog' ? [...sans, black] : [black, ...sans];
  const heavy = region === 'tc'
    ? `${symbols}, ${familyList([...blackFonts, 'Replay Catalog Black TC', 'Replay Extended Black TC', 'Replay Text TC', 'Replay Extended TC'])}`
    : `"${black}", ${symbols}, ${text}`;
  const system = '-apple-system, BlinkMacSystemFont, sans-serif';
  return {
    body: `Inter, ${symbols}, ${text}, ${system}`,
    heavy: `Inter, ${heavy}, ${system}`,
    display: displayFamily(code, serif),
    ui: `"IBM Plex Sans", Inter, ${symbols}, ${text}, sans-serif`,
    mono: `"IBM Plex Mono", "IBM Plex Sans", ${symbols}, ${text}, ui-monospace, monospace`,
  };
}
