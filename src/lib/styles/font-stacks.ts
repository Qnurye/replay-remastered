import type { Locale } from '../i18n/messages';

const regions = {
  sc: {
    serif: '"YanSong", "Songti SC", STSong, SimSun, "Noto Serif CJK SC", "Noto Serif SC"',
    sans: ['YouHei', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', 'Noto Sans CJK SC Regular', 'NotoSansCJKsc-Regular'],
  },
  tc: {
    serif: '"Songti TC", "Songti HK", PMingLiU, "Noto Serif CJK TC", "Noto Serif TC"',
    sans: ['PingFang TC', 'PingFang HK', 'Microsoft JhengHei', 'Noto Sans CJK TC', 'Noto Sans TC'],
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

export function fontFamilies(locale: Locale) {
  const region = byLanguage[locale] ?? 'sc';
  const { serif, sans } = regions[region];
  const code = region.toUpperCase();
  const symbols = '"Replay Signs", "Noto Music", "Replay International"';
  const fallback = new Set([
    ...sans, `Replay Text ${code}`, 'Hiragino Sans', 'Apple SD Gothic Neo', 'PingFang SC',
    'Replay Catalog', 'Noto Sans CJK SC',
  ]);
  const text = [...fallback].map(name => `"${name}"`).join(', ');
  const heading = `${symbols}, ${serif}, "Replay Display ${code}", ${text}, Georgia, serif`;
  return {
    body: `Inter, ${symbols}, ${text}, -apple-system, BlinkMacSystemFont, sans-serif`,
    display: `${latinDisplay}, ${heading}`,
    lead: `Ogg, "Replay Lead", "Instrument Serif", ${heading}`,
    ui: `"IBM Plex Sans", Inter, ${symbols}, ${text}, sans-serif`,
    mono: `"IBM Plex Mono", "IBM Plex Sans", ${symbols}, ${text}, ui-monospace, monospace`,
    wordmark: `Ogg, ${signature}`,
  };
}
