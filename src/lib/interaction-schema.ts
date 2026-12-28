import * as z from 'zod/mini';
import {
  actions, automaticControls, baseScreens, batchLimit, contentVariants, controlKinds, featureScreens, type Feature, grid, listenerTypes, overlays, reportScreens, surfaces, tabs,
} from './interaction-fields';
import { sampleVariants } from './season';

const bounded = (maximum: number, minimum = 0) => z.int().check(z.gte(minimum), z.lte(maximum));
const counter = bounded(2147483647, 1);
const time = bounded(2147483647);
const interval = z.optional(bounded(60000));
const point = z.tuple([
  bounded(grid.width - 1), bounded(grid.height - 1), bounded(60000).check(z.multipleOf(grid.resolution)),
]);
const tabBar = z.enum(['release-era', 'composers', 'year-pulse', 'share-poster']);
const tab = z.enum([...tabs['release-era'], ...tabs.composers, ...tabs['year-pulse'], ...tabs['share-poster']]);
const context = {
  screen: z.enum([...baseScreens, ...overlays]),
  parent_screen: z.optional(z.enum(baseScreens)),
  source: z.optional(z.enum(['apple-music', 'local', 'demo'])),
  demo_variant: z.optional(z.enum(Object.values(sampleVariants))),
  listener_type: z.optional(z.enum(listenerTypes)),
  content_variant: z.optional(z.enum(contentVariants)),
  report_kind: z.optional(z.enum(['current', 'sparse', 'outdated'])),
  has_history: z.optional(z.boolean()),
  chapter: z.optional(bounded(reportScreens.length, 1)),
  report_no: z.optional(counter),
};
const position = { ...context, view_no: counter, seq: counter, elapsed_ms: time };
const feature = z.enum(Object.keys(featureScreens) as Feature[]);
const interaction = z.discriminatedUnion('event', [
  z.strictObject({ ...position, event: z.literal('feature_reveal'), feature }),
  z.strictObject({
    ...position, event: z.literal('report_exposure'),
    available_screens: z.array(z.enum(reportScreens)).check(z.minLength(1), z.maxLength(reportScreens.length)),
  }),
  z.strictObject({ ...position, event: z.literal('screen_view') }),
  z.strictObject({
    ...position, event: z.literal('screen_dwell'), active_ms: time, visible_ms: time,
    end_reason: z.enum(['leave', 'overlay', 'hidden', 'idle', 'checkpoint', 'unmount']),
  }),
  z.strictObject({
    ...position, event: z.literal('screen_navigation'), destination: z.enum(reportScreens),
    method: z.enum(['swipe', 'edge', 'button', 'keyboard', 'restart']),
  }),
  z.strictObject({
    ...position, event: z.literal('ui_action'), control: z.enum([...actions, ...automaticControls]),
    element_kind: z.optional(z.enum(controlKinds)), position: z.optional(bounded(99, 1)),
    input_method: z.enum(['pointer', 'keyboard']), interval_ms: interval,
  }),
  z.strictObject({ ...position, event: z.literal('tab_exposure'), tab_bar: tabBar }),
  z.strictObject({
    ...position, event: z.literal('tab_interaction'), tab_bar: tabBar, from_tab: tab, to_tab: tab,
    outcome: z.enum(['switch', 'reselect', 'blocked', 'cancelled']),
    input_method: z.enum(['tap', 'drag', 'keyboard']), interval_ms: interval,
    backtrack: z.boolean(), switch_no: bounded(1000000),
  }),
  z.strictObject({
    ...position, event: z.literal('gesture'), control: z.enum([...actions, ...surfaces]),
    pointer: z.enum(['mouse', 'touch', 'pen', 'other']), gesture_kind: z.enum(['tap', 'hold', 'drag', 'cancel']),
    path_grid: z.array(point).check(z.minLength(2), z.maxLength(grid.samples)),
    duration_ms: bounded(60000), interval_ms: interval, direction_changes: bounded(255),
    distance_cells: bounded(65535), rapid_repeat: z.boolean(), disabled: z.boolean(),
  }),
]).check(z.refine(item => {
  if (item.event === 'report_exposure') {
    const available = new Set<string>(item.available_screens);
    return available.has(item.screen) && available.size === item.available_screens.length;
  }
  if (item.event === 'ui_action') {
    return item.control === 'unmarked' ? !!item.element_kind && !!item.position : item.position === undefined;
  }
  if (item.event === 'screen_dwell') return item.active_ms <= item.visible_ms;
  if (item.event === 'feature_reveal') return !item.parent_screen && featureScreens[item.feature] === item.screen;
  if (item.event === 'tab_exposure') return item.tab_bar === item.screen;
  if (item.event === 'tab_interaction') {
    const options: readonly string[] = tabs[item.tab_bar];
    return item.tab_bar === item.screen && options.includes(item.from_tab) && options.includes(item.to_tab)
      && (item.outcome !== 'switch' || (item.from_tab !== item.to_tab && item.switch_no > 0))
      && (item.outcome !== 'reselect' || item.from_tab === item.to_tab)
      && (!item.backtrack || (item.outcome === 'switch' && item.switch_no > 1));
  }
  if (item.event === 'gesture') {
    return item.path_grid[0][2] === 0 && item.path_grid.at(-1)?.[2] === item.duration_ms
      && item.path_grid.every((p, i, path) => !i || p[2] >= path[i - 1][2]);
  }
  return true;
}));

export const interactionBatch = {
  event: z.literal('interaction_batch'), page_instance: z.uuidv4(), sent_ms: time,
  items: z.array(interaction).check(z.minLength(1), z.maxLength(batchLimit)),
};

export type Interaction = z.infer<typeof interaction>;
export type ScreenContext = Pick<Interaction, keyof typeof context>;
