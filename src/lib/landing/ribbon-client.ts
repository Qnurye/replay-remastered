import { mountWorkerCanvas } from '../ui/worker-canvas';
import { landingCovers } from './covers';
import { measureLenses } from './glass-lenses';
import type { RibbonInit, RibbonMessage } from './ribbon-messages';
import { createRibbonRenderer } from './cover-ribbon';

interface RibbonOptions {
  surface: HTMLElement;
  headline: HTMLElement;
  anchor?: HTMLElement;
  animated: boolean;
}

export function mountCoverRibbon(host: HTMLElement, { surface, headline, anchor, animated }: RibbonOptions) {
  let covered = false;
  let syncVisibility: (() => void) | undefined;

  const destroy = mountWorkerCanvas(host, () => new Worker(new URL('./ribbon.worker.ts', import.meta.url), { type: 'module' }), (canvas, worker) => {
    const painted = () => {
      surface.dataset.optics = 'scene';
    };
    const renderer = worker ? undefined : createRibbonRenderer(canvas, landingCovers, animated, painted);
    if (!worker && !renderer) return;
    if (worker) {
      worker.onmessage = ({ data }) => { if (data === 'painted') painted(); };
      const offscreen = canvas.transferControlToOffscreen();
      worker.postMessage({ type: 'init', canvas: offscreen, covers: landingCovers, animated } satisfies RibbonInit, [offscreen]);
    }

    function send(message: RibbonMessage) {
      if (worker) worker.postMessage(message);
      else renderer?.receive(message);
    }

    const events = new AbortController();
    const passive = { passive: true, signal: events.signal };
    let lenses: HTMLElement[] = [];
    function measure() {
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      function localRect(node: HTMLElement) {
        const box = node.getBoundingClientRect();
        return new DOMRect(box.left - rect.left, box.top - rect.top, box.width, box.height);
      }
      const glass = measureLenses(lenses);
      for (let i = 0; i < glass.count; i++) {
        glass.boxes[i * 4] -= rect.left;
        glass.boxes[i * 4 + 1] -= rect.top;
      }
      send({ type: 'layout', layout: {
        left: rect.left, top: rect.top,
        width: rect.width, height: rect.height, ratio: Math.min(devicePixelRatio || 1, 2),
        anchor: anchor && localRect(anchor).toJSON(),
        headline: localRect(headline).toJSON(),
        lenses: glass,
      } });
    }
    const sizes = new ResizeObserver(measure);
    for (const node of [host, surface, anchor, headline]) if (node) sizes.observe(node);
    function observeLenses() {
      const next = [...surface.querySelectorAll<HTMLElement>('[data-glass-lens]')];
      for (const lens of lenses) if (!next.includes(lens)) sizes.unobserve(lens);
      for (const lens of next) if (!lenses.includes(lens)) sizes.observe(lens);
      lenses = next;
    }
    observeLenses();
    const controls = new MutationObserver(observeLenses);
    controls.observe(surface, { childList: true, subtree: true });
    window.addEventListener('scroll', measure, passive);
    window.addEventListener('resize', measure, passive);

    let pointer: number | undefined;
    let pageHidden = false;
    let awake = false;
    let cruise = false;
    const desktop = matchMedia('(any-hover: hover) and (any-pointer: fine)');
    let visible = typeof IntersectionObserver === 'undefined';
    syncVisibility = () => {
      const next = visible && !covered && !pageHidden && !document.hidden;
      const drifting = next && animated && desktop.matches;
      if (awake === next && cruise === drifting) return;
      awake = next;
      cruise = drifting;
      if (!awake) pointer = undefined;
      send({ type: 'awake', value: awake, cruise });
    };
    const viewport = visible ? undefined : new IntersectionObserver(entries => {
      visible = entries[entries.length - 1].isIntersecting;
      syncVisibility?.();
    });
    viewport?.observe(host);
    desktop.addEventListener('change', syncVisibility, passive);
    document.addEventListener('visibilitychange', syncVisibility, passive);
    window.addEventListener('pagehide', () => { pageHidden = true; syncVisibility?.(); }, passive);
    window.addEventListener('pageshow', () => { pageHidden = false; syncVisibility?.(); }, passive);
    syncVisibility();

    const interactive = 'button, a, input, select, textarea, label, [role="button"], [data-interactive]';
    function input(type: 'down' | 'move' | 'up' | 'cancel', id: number, x: number, y: number, event: Event, touch: boolean) {
      if (!awake) return;
      if (type === 'down') {
        if (pointer !== undefined || (event.target as Element).closest(interactive)) return;
        pointer = id;
      } else if (pointer !== id && !(animated && pointer === undefined && !touch && type === 'move')) return;
      send({ type, id, x, y, time: event.timeStamp, touch });
      if (type === 'up' || type === 'cancel') pointer = undefined;
    }
    for (const [name, type] of [['touchstart', 'down'], ['touchmove', 'move'], ['touchend', 'up'], ['touchcancel', 'cancel']] as const) {
      surface.addEventListener(name, event => {
        for (const point of Array.from(event.changedTouches)) {
          input(type, point.identifier, point.clientX, point.clientY, event, true);
        }
      }, passive);
    }
    surface.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || event.pointerType === 'touch') return;
      input('down', event.pointerId, event.clientX, event.clientY, event, false);
      if (pointer === event.pointerId) surface.setPointerCapture(pointer);
    }, passive);
    for (const [name, type] of [['pointermove', 'move'], ['pointerup', 'up'], ['pointercancel', 'cancel'], ['lostpointercapture', 'cancel']] as const) {
      window.addEventListener(name, event => {
        if (event.isPrimary && event.pointerType !== 'touch') input(type, event.pointerId, event.clientX, event.clientY, event, false);
      }, passive);
    }
    window.addEventListener('blur', event => {
      if (pointer !== undefined) input('cancel', pointer, 0, 0, event, false);
    }, passive);
    return () => {
      events.abort();
      syncVisibility = undefined;
      viewport?.disconnect();
      controls.disconnect();
      sizes.disconnect();
      delete surface.dataset.optics;
      renderer?.destroy();
    };
  });

  return {
    setCovered(value: boolean) {
      covered = value;
      syncVisibility?.();
    },
    destroy,
  };
}
