import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildReportState } from '../analytics';
import { loadDemoScenario } from '../demo/datasets';
import { Engagement } from '../engagement';
import { gestureTrace } from '../gesture-trace';
import { batchLimit, grid } from '../interaction-fields';
import type { Interaction } from '../interaction-schema';
import { reportTracker } from '../report-engagement';
import { counterSchema } from '../counter-schema';
import { sampleVariants, type SampleId } from '../season';

const start = Date.UTC(2026, 11, 20);
const advance = (ms: number) => vi.advanceTimersByTime(ms);
const point = (clientX: number, clientY: number, timeStamp: number) => ({ clientX, clientY, timeStamp });

function setup(visible = true) {
  const events: Interaction[] = [];
  const batches: number[] = [];
  const timeline = new Engagement((items, sent_ms) => {
    const payload = {
      event: 'interaction_batch', ref: 'direct', locale: 'zh', page_instance: crypto.randomUUID(), sent_ms, items,
      identity: { visitor: crypto.randomUUID(), session: '01a29340-562e-7b6b-84cd-0b549ab1fbca', scope: 'browser' },
    };
    expect(counterSchema.safeParse(payload).success).toBe(true);
    batches.push(items.length);
    events.push(...items);
  }, () => Date.now() - start, visible);
  function select<T extends Interaction['event']>(name: T) {
    return events.filter((e): e is Extract<Interaction, { event: T }> => e.event === name);
  }
  return { events, batches, timeline, select };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(start);
});
afterEach(() => vi.useRealTimers());

describe('screen visits', () => {
  it('pauses for sheets, background and idle time and counts a real return as a new visit', () => {
    const { timeline, select } = setup();
    timeline.screen({ screen: 'landing' });
    advance(1000);
    const close = timeline.overlay('menu');
    advance(3000);
    close();
    advance(2000);
    timeline.visible(false);
    timeline.visible(false);
    advance(120000);
    timeline.visible(true);
    advance(40000);
    timeline.action('connect', 'pointer');
    advance(2500);
    timeline.screen({ screen: 'loading' });
    advance(200);
    timeline.screen({ screen: 'landing' });
    timeline.screen({ screen: 'landing' });
    timeline.destroy();
    expect(select('screen_view').map(e => [e.view_no, e.screen])).toEqual([
      [1, 'landing'], [2, 'menu'], [3, 'loading'], [4, 'landing'],
    ]);
    const dwell = select('screen_dwell');
    expect(dwell.find(e => e.screen === 'menu')).toMatchObject({ parent_screen: 'landing', active_ms: 3000 });
    const first = dwell.filter(e => e.view_no === 1);
    expect(first.reduce((sum, e) => sum + e.visible_ms, 0)).toBe(45500);
    expect(first.reduce((sum, e) => sum + e.active_ms, 0)).toBe(35500);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('records discoveries only in the foreground on their own chapter and once per view', () => {
    const { timeline, select } = setup();
    timeline.screen({ screen: 'color-ribbon' });
    const close = timeline.overlay('menu');
    timeline.reveal('swipe-hint');
    close();
    timeline.visible(false);
    timeline.reveal('swipe-hint');
    timeline.visible(true);
    advance(4300);
    timeline.reveal('swipe-hint');
    timeline.reveal('swipe-hint');
    timeline.reveal('year-preview');
    timeline.screen({ screen: 'artists-albums' });
    timeline.reveal('album-tracks');
    timeline.screen({ screen: 'release-era' });
    timeline.reveal('year-preview');
    timeline.reveal('year-preview');
    timeline.screen({ screen: 'new-vs-old' });
    timeline.reveal('comparison-change');
    timeline.screen({ screen: 'release-era' });
    timeline.reveal('year-preview');
    timeline.destroy();
    const exposures = select('feature_reveal');
    expect(exposures.map(e => [e.view_no, e.feature])).toEqual([
      [1, 'swipe-hint'], [3, 'album-tracks'], [4, 'year-preview'], [5, 'comparison-change'], [6, 'year-preview'],
    ]);
    expect(exposures[0].elapsed_ms).toBe(4300);
    expect(select('ui_action')).toHaveLength(0);
  });

  it('sends a checkpoint while reading and stops scheduling when idle', () => {
    const { timeline, select } = setup();
    timeline.screen({ screen: 'identity' });
    advance(20000);
    timeline.activity();
    advance(40000);
    expect(select('screen_dwell').map(e => [e.end_reason, e.active_ms])).toEqual([
      ['checkpoint', 30000], ['idle', 20000],
    ]);
    expect(vi.getTimerCount()).toBe(0);
    timeline.destroy();
  });

  it('only counts a screen exposed in the foreground even if a sheet closes out of order', () => {
    const { timeline, select } = setup(false);
    timeline.screen({ screen: 'landing' });
    timeline.screen({ screen: 'composers' }, ['composers']);
    timeline.tabVisible('composers');
    timeline.visible(true);
    const closeMenu = timeline.overlay('menu');
    const closeGuide = timeline.overlay('import-guide');
    closeMenu();
    timeline.action('import-upload', 'keyboard');
    closeGuide();
    closeGuide();
    timeline.tabVisible('composers');
    timeline.destroy();
    expect(select('screen_view').map(e => e.screen)).toEqual(['composers', 'menu', 'import-guide']);
    expect(select('tab_exposure')).toHaveLength(1);
    expect(select('ui_action')[0].screen).toBe('import-guide');
  });

  it('splits bursts into bounded, strictly ordered batches and flushes on hide', () => {
    const { timeline, batches, events, select } = setup();
    timeline.screen({ screen: 'top-songs' });
    for (let i = 0; i < 18; i++) timeline.action('song-select', 'pointer');
    expect(batches).toEqual([]);
    timeline.visible(false);
    expect(batches).toEqual([batchLimit, batchLimit, 3]);
    expect(events.map(e => e.seq)).toEqual(events.map((_, i) => i + 1));
    expect(select('ui_action')[1].interval_ms).toBe(0);
    timeline.destroy();
  });

  it.each(Object.entries(sampleVariants))('ties %s to offered chapters and presentation without report data', (id, demo) => {
    const loaded = loadDemoScenario(id as SampleId);
    if (loaded.kind !== 'dataset') throw new Error(id);
    const state = buildReportState(loaded.dataset);
    if (!('report' in state)) throw new Error(id);
    const report = state.report;
    const { timeline, select, events } = setup();
    const track = reportTracker();
    track(timeline, report, 0, demo);
    for (const index of report.slides.keys()) track(timeline, report, index, demo);
    track(timeline, report, 0, demo);
    timeline.destroy();
    expect(select('report_exposure')).toHaveLength(1);
    expect(select('report_exposure')[0]).toMatchObject({ available_screens: report.slides, demo_variant: demo });
    expect(select('screen_view').map(e => e.screen)).toEqual([...report.slides, report.slides[0]]);
    expect(new Set(events.map(e => e.report_no)).size).toBe(1);
    expect(events.every(e => e.listener_type && e.source === 'demo' && e.content_variant)).toBe(true);
    expect(JSON.stringify(events)).not.toContain(report.topSong.name);
    if (demo === 'classical') expect(events.find(e => e.screen === 'share-poster')?.content_variant).toBe('programme');
  });
});

describe('manual interaction signals', () => {
  it('counts only accepted switches and separates immediate returns, reselects, animation blocks and cancellation', () => {
    const { timeline, select } = setup();
    timeline.screen({ screen: 'release-era' });
    timeline.tabVisible('release-era');
    timeline.tab('release-era', 'a', 'b', 'tap', 'switch');
    advance(100);
    timeline.tab('release-era', 'a', 'b', 'tap', 'blocked');
    advance(600);
    timeline.tab('release-era', 'b', 'b', 'tap', 'reselect');
    timeline.tab('release-era', 'b', 'a', 'drag', 'cancelled');
    timeline.tab('release-era', 'b', 'a', 'keyboard', 'switch');
    advance(5001);
    timeline.tab('release-era', 'a', 'b', 'drag', 'switch');
    timeline.navigate('composers', 'swipe');
    timeline.screen({ screen: 'composers' });
    timeline.tab('release-era', 'b', 'a', 'tap', 'switch');
    timeline.destroy();
    expect(select('tab_exposure')).toHaveLength(1);
    expect(select('tab_interaction').map(e => [e.switch_no, e.backtrack, e.interval_ms])).toEqual([
      [1, false, undefined], [1, false, 100], [1, false, 600], [1, false, 0], [2, true, 0], [3, false, 5001],
    ]);
    expect(select('screen_navigation')[0]).toMatchObject({ destination: 'composers', method: 'swipe' });
  });

  it('records a switch between monthly views', () => {
    const { timeline, select } = setup();
    timeline.screen({ screen: 'year-pulse' });
    timeline.tabVisible('year-pulse');
    timeline.tab('year-pulse', 'time', 'albums', 'tap', 'switch');
    timeline.destroy();
    expect(select('tab_exposure')).toHaveLength(1);
    expect(select('tab_interaction')).toMatchObject([{ tab_bar: 'year-pulse', from_tab: 'time', to_tab: 'albums', switch_no: 1 }]);
  });

  it('flags adjacent rapid taps only in the same foreground segment and never assigns an emotion', () => {
    const { timeline, select, events } = setup();
    timeline.screen({ screen: 'landing' });
    for (const x of [1, 12, 5, 66]) {
      const trace = gestureTrace(point(x, 0, 0), 160, 240);
      timeline.gesture({ control: 'connect', disabled: false, pointer: 'touch', ...trace.finish(point(x, 0, 92), false) });
      advance(180);
    }
    timeline.destroy();
    expect(select('gesture').map(e => e.rapid_repeat)).toEqual([false, false, true, false]);
    expect(JSON.stringify(events)).not.toMatch(/angry|excited|emotion|clientX|clientY/);
  });

  it('samples down to a bounded grid, preserves endpoints and counts reversals without per-frame output', () => {
    const trace = gestureTrace(point(-100, 260, 100), 160, 240);
    trace.sample(point(155, 0, 110));
    for (let i = 1; i <= 80; i++) trace.sample(point(i % 2 ? 155 : 5, 235, 100 + i * 50));
    const result = trace.finish(point(175, -70, 4211), false);
    expect(result.path_grid.length).toBeLessThanOrEqual(grid.samples);
    expect(result.path_grid[0]).toEqual([0, 23, 0]);
    expect(result.path_grid.at(-1)).toEqual([15, 0, 4100]);
    expect(result.direction_changes).toBe(80);
    expect(result.gesture_kind).toBe('drag');
    const cancel = gestureTrace(point(80, 120, 0), 160, 240).finish(point(0, 0, 90000), true);
    expect(cancel).toMatchObject({ gesture_kind: 'cancel', path_grid: [[8, 12, 0], [8, 12, 60000]], distance_cells: 0 });
  });
});
