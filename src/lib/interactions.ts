import { canCount, count } from './count';
import { Engagement, type Gesture } from './engagement';
import { gestureTrace } from './gesture-trace';
import { actions, surfaces, type Control, type Feature, type Surface } from './interaction-fields';

const controls = new Set<string>(actions);
const areas = new Set<string>(surfaces);
const options = { capture: true, passive: true };
const privateFields = 'input, textarea, select, [contenteditable], [data-private], iframe';
let active: Engagement | undefined;

export const interactions = () => active;

export function observeReveal(node: HTMLElement, feature: Feature) {
  if (!active || typeof IntersectionObserver === 'undefined') return;
  const observer = new IntersectionObserver(entries => {
    if (!node.isConnected || node.closest('[inert]') || !entries.some(entry => entry.isIntersecting)) return;
    active?.reveal(feature);
  });
  observer.observe(node);
  return { destroy: () => observer.disconnect() };
}

function targetOf(event: Event) {
  if (!event.isTrusted || !(event.target instanceof Element) || !event.target.closest('#app')) return;
  if (event.target.closest(privateFields)) return;
  return event.target;
}

function controlName(element: Element): Control | undefined {
  if (element.hasAttribute('data-sheet-dismiss')) return 'sheet-backdrop';
  const name = element.closest<HTMLElement>('[data-action]')?.dataset.action;
  return name && controls.has(name) ? name as Control : undefined;
}

function surfaceName(element: Element): Surface {
  const name = element.closest<HTMLElement>('[data-gesture]')?.dataset.gesture;
  return name && areas.has(name) ? name as Surface : 'background';
}

function pointerKind(kind: string): Gesture['pointer'] {
  return kind === 'mouse' || kind === 'pen' || kind === 'touch' ? kind : 'other';
}

export function startInteractions() {
  if (!canCount() || !globalThis.crypto?.randomUUID) return;
  const page_instance = crypto.randomUUID();
  const start = performance.now();
  const timeline = new Engagement(
    (items, sent_ms) => count({ event: 'interaction_batch', items, page_instance, sent_ms }),
    () => Math.min(2147483647, Math.round(performance.now() - start)),
    !document.hidden,
  );
  active = timeline;
  let pointer: {
    id: number; view: number; trace: ReturnType<typeof gestureTrace>;
    control: Gesture['control']; pointer: Gesture['pointer']; disabled: boolean;
  } | undefined;

  function down(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return;
    pointer = undefined;
    const target = targetOf(event);
    const view = timeline.viewNumber;
    if (!view || !target || !canCount()) return;
    timeline.activity();
    pointer = {
      id: event.pointerId, view, trace: gestureTrace(event, window.innerWidth, window.innerHeight),
      control: controlName(target) ?? surfaceName(target), pointer: pointerKind(event.pointerType),
      disabled: !!target.closest(':disabled, [aria-disabled="true"]'),
    };
  }

  function move(event: PointerEvent) {
    if (pointer?.id === event.pointerId && event.isTrusted) pointer.trace.sample(event);
  }

  function end(event: PointerEvent) {
    if (!pointer || pointer.id !== event.pointerId) return;
    const { view, control, trace, pointer: kind, disabled } = pointer;
    pointer = undefined;
    if (view !== timeline.viewNumber || !event.isTrusted || !canCount()) return;
    if (event.target instanceof Element && event.target.closest(privateFields)) return;
    timeline.gesture({ control, pointer: kind, disabled, ...trace.finish(event, event.type !== 'pointerup') });
  }

  function click(event: MouseEvent) {
    const target = targetOf(event);
    if (!target || target.closest(':disabled, [aria-disabled="true"]')) return;
    const control = controlName(target);
    if (control) timeline.action(control, event.detail === 0 ? 'keyboard' : 'pointer');
  }

  function activity(event: Event) {
    if (targetOf(event)) timeline.activity();
  }

  function suspend() {
    pointer = undefined;
    timeline.visible(false);
  }

  function visible() {
    if (document.hidden) suspend();
    else timeline.visible(true);
  }

  const abort = new AbortController();
  const listen = { ...options, signal: abort.signal };
  document.addEventListener('pointerdown', down, listen);
  document.addEventListener('pointermove', move, listen);
  document.addEventListener('pointerup', end, listen);
  document.addEventListener('pointercancel', end, listen);
  document.addEventListener('click', click, listen);
  document.addEventListener('keydown', activity, listen);
  document.addEventListener('wheel', activity, listen);
  document.addEventListener('visibilitychange', visible, listen);
  window.addEventListener('pagehide', suspend, listen);
  window.addEventListener('pageshow', visible, listen);
  window.addEventListener('blur', suspend, { signal: abort.signal });
  window.addEventListener('focus', visible, { signal: abort.signal });

  return () => {
    abort.abort();
    timeline.destroy();
    if (active === timeline) active = undefined;
  };
}
