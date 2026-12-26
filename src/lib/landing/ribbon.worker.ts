import { createRibbonRenderer } from './cover-ribbon';
import type { RibbonInit, RibbonMessage } from './ribbon-messages';

let renderer: ReturnType<typeof createRibbonRenderer>;

self.onmessage = ({ data }: MessageEvent<RibbonInit | RibbonMessage>) => {
  if (data.type === 'init') {
    renderer = createRibbonRenderer(data.canvas, data, reply => self.postMessage(reply), ({ program, stage }) => {
      console.error('Ribbon shader failed', program, stage);
    });
    if (!renderer) self.postMessage('unavailable');
  } else {
    renderer?.receive(data);
  }
};
