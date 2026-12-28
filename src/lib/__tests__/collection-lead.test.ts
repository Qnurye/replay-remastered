import { expect, it } from 'vitest';
import { chartFront, chartScope, collectionLead } from '../collection-lead';
import { loadDemoScenario } from '../demo/datasets';
import { LOCALE_LIST, t } from '../i18n';
import { rankedTracks } from '../portrait';

const demo = loadDemoScenario('curator-2026');
if (demo.kind !== 'dataset') throw new Error(demo.kind);
const tracks = rankedTracks(demo.dataset);
const front = chartFront(tracks);
const uncounted = front.map(song => ({ ...song, history: undefined }));

it('only claims a play count order for imported history that carries counts', () => {
  expect(front).toHaveLength(50);
  expect(chartScope(front, 'local', 'zh')).toBe('收听次数最多的 50 首单曲里');
  for (const [songs, source] of [[front, 'apple-music'], [front, 'demo'], [uncounted, 'local']] as const) {
    expect(chartScope(songs, source, 'zh')).toBe('听得最多的 50 首单曲里');
  }
});

it('uses the real number of songs for a short chart and discloses missing ranks', () => {
  expect(chartScope(front.slice(0, 12), 'apple-music', 'zh')).toBe('听得最多的 12 首单曲里');
  const gaps = front.filter(song => [4, 6, 10, 11, 17].includes(song.rank));
  expect(chartScope(gaps, 'apple-music', 'zh')).toBe('年度前 17 名里能读到的 5 首中');
});

it('reads as one sentence and keeps the name whole', () => {
  const scope = chartScope(front, 'local', 'zh');
  expect(collectionLead(scope, { kind: 'album', name: '冀西南林路行' }, 'zh')).toEqual({
    text: '收听次数最多的 50 首单曲里，来自专辑《冀西南林路行》的有',
    lines: '收听次数最多的 50 首单曲里，\n来自专辑《冀西南林路行》的有',
    opening: '收听次数最多的 50 首单曲里，', before: '来自专辑', subject: '《冀西南林路行》', after: '的有',
  });
  expect(collectionLead(scope, { kind: 'artist', name: 'Lumen Atlas' }, 'zh').text)
    .toBe('收听次数最多的 50 首单曲里，来自 Lumen Atlas 的有');
  expect(collectionLead(scope, { kind: 'artist', name: '坂本龍一' }, 'zh').text)
    .toBe('收听次数最多的 50 首单曲里，来自坂本龍一的有');
});

it.each(LOCALE_LIST)('splits every lead without losing a character in $value', ({ value: locale }) => {
  for (const source of ['local', 'apple-music'] as const) {
    const scope = chartScope(front, source, locale);
    expect(scope).toContain('50');
    for (const kind of ['album', 'artist'] as const) {
      for (const name of ['Modal Soul', 'Bach: The Goldberg Variations, BWV 988 (1981 Recording)', '']) {
        const lead = collectionLead(scope, { kind, name }, locale);
        expect(lead.opening + lead.before + lead.subject + lead.after).toBe(lead.text);
        expect(lead.opening.startsWith(scope)).toBe(true);
        expect(lead.text).not.toMatch(/[{}]| {2}/);
        expect(lead.subject !== '').toBe(name === 'Modal Soul');
        if (lead.subject) expect(lead.subject).toContain(name);
      }
    }
  }
  expect(t('slide04.topArtist', undefined, locale)).not.toBe(t('slide04.topAlbum', undefined, locale));
});
