import { mountWorkerCanvas } from '../ui/worker-canvas';
import { landingCovers } from './covers';
import { measureLenses } from './glass-lenses';
import { createHeadlineLayer } from './headline-layer';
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
      headline.dataset.painted = '';
      surface.dataset.optics = 'scene';
    };
    const renderer = worker ? undefined : createRibbonRenderer(canvas, landingCovers, animated, painted);
    if (worker) {
      worker.onmessage = ({ data }) => { if (data === 'painted') painted(); };
      const offscreen = canvas.transferControlToOffscreen();
      worker.postMessage({ type: 'init', canvas: offscreen, covers: landingCovers, animated } satisfies RibbonInit, [offscreen]);
    }

    function send(message: RibbonMessage, transfer: Transferable[] = []) {
      if (worker) worker.postMessage(message, transfer);
      else renderer?.receive(message);
    }

    const events = new AbortController();
    const passive = { passive: true, signal: events.signal };
    let lenses: HTMLElement[] = [];
    function measure() {
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      send({ type: 'layout', layout: {
        width: rect.width, height: rect.height, ratio: Math.min(devicePixelRatio || 1, 2),
        anchor: anchor?.getBoundingClientRect().toJSON(),
        headline: headline.getBoundingClientRect().toJSON(),
        lenses: measureLenses(lenses),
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

    let paintVersion = 0;
    const disposeHeadline = createHeadlineLayer(headline, async source => {
      const version = ++paintVersion;
      const bitmap = await createImageBitmap(source, { premultiplyAlpha: 'premultiply' });
      if (version !== paintVersion || events.signal.aborted) bitmap.close();
      else send({ type: 'headline', bitmap }, [bitmap]);
    });

    let pointer: number | undefined;
    let pageHidden = false;
    let awake = false;
    syncVisibility = () => {
      awake = !covered && !pageHidden && !document.hidden;
      if (!awake) pointer = undefined;
      send({ type: 'awake', value: awake });
    };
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
      } else if (pointer !== id && !(pointer === undefined && !touch && type === 'move')) return;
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
    for (const [name, type] of [['pointermove', 'move'], ['pointerup', 'up'], ['pointercancel', 'cancel']] as const) {
      window.addEventListener(name, event => {
        if (event.isPrimary && event.pointerType !== 'touch') input(type, event.pointerId, event.clientX, event.clientY, event, false);
      }, passive);
    }
    return () => {
      events.abort();
      syncVisibility = undefined;
      controls.disconnect();
      sizes.disconnect();
      disposeHeadline();
      delete headline.dataset.painted;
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
