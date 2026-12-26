import type { Metric as Vital } from 'web-vitals';
import { canCount, count } from './count';
import { startDelivery } from './counter-delivery';
import { diagnostics } from './diagnostics';
import type { Metric } from './metrics';

type Vitals = Extract<Metric, { event: 'web_vitals' }>['vitals'];
type Listener = (metric: Pick<Vital, 'name' | 'value'>) => void;
let reportVital: Listener | undefined;
let observers: Promise<void> | undefined;

export function startErrorTracking() {
  if (!canCount()) return;
  const seen = new Set<string>();
  function report(issue: 'uncaught' | 'unhandled-rejection', error: unknown, caught?: ErrorEvent) {
    if (seen.size >= 10 || !canCount()) return;
    const info = diagnostics('app', error, caught);
    const key = [issue, info.error_kind, info.frames?.[0] ?? info.error_origin].join('-');
    if (seen.has(key)) return;
    seen.add(key);
    count({ event: 'client_error', issue, ...info });
  }
  const onError = (event: ErrorEvent) => report('uncaught', event.error, event);
  const onRejection = (event: PromiseRejectionEvent) => report('unhandled-rejection', event.reason);
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}

export function collectVitals(send: (vitals: Vitals) => void) {
  let values: Vitals = {};
  let timeout: ReturnType<typeof setTimeout> | undefined;
  function flush() {
    clearTimeout(timeout);
    timeout = undefined;
    if (!Object.keys(values).length) return;
    const group = values;
    values = {};
    send(group);
  }
  const add: Listener = ({ name, value }) => {
    if (!Number.isFinite(value) || value < 0) return;
    if (name === 'CLS') values.CLS = Math.min(100, Math.round(value * 10000) / 10000);
    else if (name === 'FCP' || name === 'LCP' || name === 'TTFB' || name === 'INP') {
      values[name] = Math.min(600000, Math.round(value));
    } else return;
    if (document.hidden) queueMicrotask(flush);
    else timeout ??= setTimeout(flush, 5000);
  };
  return { add, flush };
}

export function startWebSignals() {
  if (!canCount()) return;
  const start = performance.now();
  let visibleSince = document.hidden ? undefined : start;
  let visible = 0;
  let left = false;
  const vitals = collectVitals(values => count({ event: 'web_vitals', vitals: values }));
  reportVital = vitals.add;
  if (typeof PerformanceObserver !== 'undefined') {
    observers ??= import('web-vitals').then(({ onCLS, onFCP, onINP, onLCP, onTTFB }) => {
      if (!reportVital || !canCount()) return;
      for (const track of [onCLS, onFCP, onINP, onLCP, onTTFB]) track(metric => reportVital?.(metric));
    }).catch(() => {});
  }
  function pause(now: number) {
    if (visibleSince !== undefined) visible += now - visibleSince;
    visibleSince = undefined;
    vitals.flush();
  }
  function visibility() {
    if (document.hidden) pause(performance.now());
    else visibleSince ??= performance.now();
  }
  function leave(reason: 'pagehide' | 'unmount') {
    if (left) return;
    left = true;
    const now = performance.now();
    pause(now);
    const duration_ms = Math.min(86400000, Math.round(now - start));
    count({ event: 'page_leave', duration_ms, visible_ms: Math.min(duration_ms, Math.round(visible)), reason });
  }
  const hide = () => leave('pagehide');
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', hide);
  const stopDelivery = startDelivery(canCount);
  return () => {
    leave('unmount');
    if (reportVital === vitals.add) reportVital = undefined;
    stopDelivery?.();
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('pagehide', hide);
  };
}
