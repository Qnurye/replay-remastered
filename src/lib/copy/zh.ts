import type { FactsSheetSection, Portrait, PortraitArchetypeKey, PortraitCue, SlideId, TierBEnrichment } from '../types';

export const ARCHETYPE_TITLES: Record<PortraitArchetypeKey, string> = {
  'album-archival-loyal': '旧唱片的长期租客',
  'album-archival-open': '旧唱片寻宝人',
  'album-balanced-loyal': '熟人唱片店掌柜',
  'album-balanced-open': '唱片架的两面',
  'album-fresh-loyal': '首发日排队的人',
  'album-fresh-open': '新碟试音员',
  'single-archival-loyal': '老朋友的点歌台',
  'single-archival-open': '旧歌拾遗人',
  'single-balanced-loyal': '熟人点歌台',
  'single-balanced-open': '跨年歌单选曲人',
  'single-fresh-loyal': '本命新歌雷达',
  'single-fresh-open': '冲浪耳朵',
};

export function sanitizeDisplayText(text: string): string {
  return text.replace(/\p{Extended_Pictographic}/gu, '').trim();
}

export function buildPortraitCopy(
  _portrait: Portrait,
  _year: number,
  _slides: SlideId[],
  _tierB?: TierBEnrichment,
): {
  title: string;
  aside: string;
  cues: Partial<Record<SlideId, PortraitCue>>;
  facts: FactsSheetSection[];
} {
  return {
    title: '',
    aside: '',
    cues: {},
    facts: [],
  };
}
