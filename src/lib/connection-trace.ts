import { canCount } from './count';
import type { AuthMethod, Metric } from './metrics';

type Progress = Extract<Metric, { event: 'connect_progress' }>;

export function traceConnection(send: (event: Metric) => void, trigger: Progress['trigger']) {
  if (!canCount() || !globalThis.crypto?.randomUUID) return;
  const attempt_id = crypto.randomUUID();
  const start = performance.now();
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let phase: Progress['phase'] = 'opening';
  let auth_method: AuthMethod | undefined;
  let transitions = 0;
  let pending: ReturnType<typeof setTimeout>;

  function record(step: Progress['step']) {
    if (controller.signal.aborted || !canCount()) return;
    if (['blur', 'hidden', 'visible', 'focus'].includes(step) && ++transitions > 16) return;
    const elapsed_ms = Math.min(86400000, Math.max(0, Math.round((performance.now() - start) / 50) * 50));
    send({ event: 'connect_progress', attempt_id, trigger, phase, step, elapsed_ms, auth_method });
  }

  function enter(next: Progress['phase']) {
    phase = next;
    record(phase === 'opening' ? 'start' : 'phase');
    clearTimeout(pending);
    pending = setTimeout(() => record('pending'), 15000);
  }

  window.addEventListener('blur', () => record('blur'), options);
  window.addEventListener('focus', () => record('focus'), options);
  window.addEventListener('pagehide', () => record('pagehide'), options);
  document.addEventListener('visibilitychange', () => record(document.hidden ? 'hidden' : 'visible'), options);
  return {
    attempt_id, enter,
    method(method: AuthMethod) { auth_method = method; },
    stop() {
      clearTimeout(pending);
      controller.abort();
    },
  };
}
