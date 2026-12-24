import { batchLimit, featureScreens, type Feature, type Control, type ControlKind, type Overlay, type TabBar, type TabValue } from './interaction-fields';
import type { Interaction, ScreenContext } from './interaction-schema';
import type { SlideId } from './types';

type Payload<T> = T extends Interaction ? Omit<T, keyof ScreenContext | 'view_no' | 'seq' | 'elapsed_ms'> : never;
type Detail = Payload<Interaction>;
type DwellReason = Extract<Detail, { event: 'screen_dwell' }>['end_reason'];
type TabAction = Extract<Detail, { event: 'tab_interaction' }>;
export type Gesture = Extract<Detail, { event: 'gesture' }>;
export type Navigation = Extract<Detail, { event: 'screen_navigation' }>['method'];
export type TabOutcome = TabAction['outcome'];
type Delivery = (items: Interaction[], sent: number) => void;

interface View {
  context: ScreenContext;
  number?: number;
  available?: SlideId[];
  bar?: TabBar;
  revealed?: Set<Feature>;
  exposed?: boolean;
  switches: number;
}

const idleMs = 30000;
const interval = (before: number | undefined, now: number) =>
  before === undefined ? undefined : Math.min(60000, Math.max(0, now - before));

export class Engagement {
  private sequence = 0;
  private views = 0;
  private base?: View;
  private layers: View[] = [];
  private queue: Interaction[] = [];
  private deliveryTimer?: ReturnType<typeof setTimeout>;
  private dwellTimer?: ReturnType<typeof setTimeout>;
  private started?: number;
  private activeUntil = 0;
  private lastAction?: number;
  private lastGesture?: number;
  private lastTab?: number;
  private lastSwitch?: { from: TabValue; to: TabValue; at: number };
  private taps: { at: number; control: Gesture['control']; x: number; y: number }[] = [];

  constructor(
    private readonly deliver: Delivery,
    private readonly now: () => number,
    private foreground = true,
  ) {}

  private get current() {
    return this.layers.at(-1) ?? this.base;
  }

  get viewNumber() {
    return this.foreground ? this.current?.number : undefined;
  }

  private record(detail: Detail, elapsed = this.now()) {
    const view = this.current;
    if (!this.foreground || !view?.number) return;
    this.queue.push({ ...view.context, ...detail, view_no: view.number, seq: ++this.sequence, elapsed_ms: elapsed });
    if (this.queue.length === batchLimit) {
      clearTimeout(this.deliveryTimer);
      this.deliveryTimer = setTimeout(() => this.flush(), 0);
    } else this.deliveryTimer ??= setTimeout(() => this.flush(), 1200);
  }

  flush() {
    clearTimeout(this.deliveryTimer);
    this.deliveryTimer = undefined;
    if (!this.queue.length) return;
    const items = this.queue;
    this.queue = [];
    const sent = this.now();
    for (let i = 0; i < items.length; i += batchLimit) this.deliver(items.slice(i, i + batchLimit), sent);
  }

  private measure(reason: DwellReason, now: number) {
    clearTimeout(this.dwellTimer);
    this.dwellTimer = undefined;
    if (this.started === undefined) return;
    const visible_ms = now - this.started;
    const active_ms = Math.max(0, Math.min(now, this.activeUntil) - this.started);
    if (visible_ms > 0) this.record({ event: 'screen_dwell', active_ms, visible_ms, end_reason: reason }, now);
    this.started = now;
  }

  private schedule() {
    this.dwellTimer ??= setTimeout(() => {
      const now = this.now();
      const idle = now >= this.activeUntil;
      this.measure(idle ? 'idle' : 'checkpoint', now);
      if (!idle) this.schedule();
    }, Math.max(1, Math.min(idleMs, this.activeUntil - this.now())));
  }

  activity() {
    if (!this.viewNumber) return;
    const now = this.now();
    if (now >= this.activeUntil) this.measure('idle', now);
    this.activeUntil = now + idleMs;
    this.schedule();
  }

  private pause(reason: DwellReason) {
    this.measure(reason, this.now());
    this.started = undefined;
    this.lastAction = undefined;
    this.lastGesture = undefined;
    this.lastTab = undefined;
    this.lastSwitch = undefined;
    this.taps = [];
  }

  private resume() {
    const view = this.current;
    if (!this.foreground || !view) return;
    const now = this.now();
    if (!view.number) {
      view.number = ++this.views;
      if (view.available) this.record({ event: 'report_exposure', available_screens: view.available }, now);
      this.record({ event: 'screen_view' }, now);
    }
    if (view.bar) this.tabVisible(view.bar);
    this.started = now;
    this.activeUntil = now + idleMs;
    this.schedule();
  }

  visible(foreground: boolean) {
    if (foreground === this.foreground) return;
    if (!foreground) {
      this.pause('hidden');
      this.flush();
    }
    this.foreground = foreground;
    if (foreground) this.resume();
  }

  destroy() {
    this.pause('unmount');
    this.flush();
    this.foreground = false;
  }

  screen(context: ScreenContext, available?: SlideId[]) {
    const previous = this.base?.context;
    const sameScreen = previous?.screen === context.screen;
    if (sameScreen && previous.report_no === context.report_no && previous.content_variant === context.content_variant && !available) return;
    if (!this.layers.length) this.pause('leave');
    this.base = { context, available, switches: 0, bar: sameScreen ? this.base?.bar : undefined };
    if (!this.layers.length) this.resume();
  }

  overlay(screen: Overlay) {
    this.pause('overlay');
    const parent = this.base?.context;
    const view: View = {
      context: { ...parent, screen, parent_screen: parent?.screen as ScreenContext['parent_screen'] },
      switches: 0,
    };
    this.layers.push(view);
    this.resume();
    return () => {
      const index = this.layers.indexOf(view);
      if (index < 0) return;
      const top = this.current === view;
      if (top) this.pause('leave');
      this.layers.splice(index, 1);
      if (top) this.resume();
    };
  }

  action(control: Control, method: 'keyboard' | 'pointer', element_kind?: ControlKind, position?: number) {
    this.activity();
    const now = this.now();
    this.record({ event: 'ui_action', control, element_kind, position, input_method: method, interval_ms: interval(this.lastAction, now) }, now);
    this.lastAction = now;
  }

  navigate(destination: SlideId, method: Navigation) {
    this.activity();
    this.record({ event: 'screen_navigation', destination, method });
  }

  reveal(feature: Feature) {
    const view = this.base;
    if (!this.foreground || !view || this.current !== view || view.context.screen !== featureScreens[feature]) return;
    view.revealed ??= new Set();
    if (view.revealed.has(feature)) return;
    view.revealed.add(feature);
    this.record({ event: 'feature_reveal', feature });
  }

  tabVisible(bar: TabBar) {
    const view = this.base;
    if (!view || view.context.screen !== bar || view.exposed) return;
    view.bar = bar;
    if (!this.foreground || this.current !== view) return;
    view.exposed = true;
    this.record({ event: 'tab_exposure', tab_bar: bar });
  }

  tab(bar: TabBar, from: TabValue, to: TabValue, method: TabAction['input_method'], outcome: TabOutcome) {
    const view = this.current;
    if (!this.foreground || !view || view.context.screen !== bar) return;
    this.activity();
    this.tabVisible(bar);
    const now = this.now();
    const previous = this.lastSwitch;
    const backtrack = outcome === 'switch' && previous?.to === from && previous.from === to && now - previous.at <= 5000;
    if (outcome === 'switch') {
      this.lastSwitch = { from, to, at: now };
      view.switches++;
    }
    this.record({
      event: 'tab_interaction', tab_bar: bar, from_tab: from, to_tab: to,
      input_method: method, outcome, backtrack, switch_no: view.switches, interval_ms: interval(this.lastTab, now),
    }, now);
    this.lastTab = now;
  }

  gesture(data: Omit<Gesture, 'event' | 'interval_ms' | 'rapid_repeat'>) {
    this.activity();
    const now = this.now();
    const [x, y] = data.path_grid[0];
    if (data.gesture_kind === 'tap') {
      this.taps.push({ at: now, control: data.control, x, y });
      if (this.taps.length > 3) this.taps.shift();
    } else this.taps = [];
    const rapid_repeat = this.taps.length === 3 && this.taps.every(tap =>
      tap.control === data.control && now - tap.at <= 1000 && Math.abs(tap.x - x) <= 1 && Math.abs(tap.y - y) <= 1,
    );
    this.record({ event: 'gesture', ...data, rapid_repeat, interval_ms: interval(this.lastGesture, now) }, now);
    this.lastGesture = now;
  }
}
