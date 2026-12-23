import { createRibbonRenderer } from './cover-ribbon';
import type { RibbonInit, RibbonMessage } from './ribbon-messages';

let renderer: ReturnType<typeof createRibbonRenderer>;

self.onmessage = ({ data }: MessageEvent<RibbonInit | RibbonMessage>) => {
  if (data.type === 'init') {
    renderer = createRibbonRenderer(data.canvas, data.covers, data.animated, () => self.postMessage('painted'));
    if (!renderer) self.postMessage('unavailable');
  } else {
    renderer?.receive(data);
  }
};
