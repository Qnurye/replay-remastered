import { glassBand, glassDisplacement } from '../ui/glass-optics';
import { LENS_SPLIT } from '../ui/lens-optics';
import { MAX_LENSES } from './ribbon-messages';

export function measureLenses(lenses: Iterable<HTMLElement>) {
  const boxes = new Float32Array(MAX_LENSES * 4);
  const shapes = new Float32Array(MAX_LENSES * 4);

  let count = 0;
  for (const lens of lenses) {
    if (count === MAX_LENSES) break;
    const rect = lens.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const radius = Math.min(parseFloat(getComputedStyle(lens).borderTopLeftRadius) || 0, rect.width / 2, rect.height / 2);
    const shape = { width: rect.width, height: rect.height, radius };
    boxes.set([rect.left + rect.width / 2, rect.top + rect.height / 2, rect.width / 2, rect.height / 2], count * 4);
    shapes.set([radius, glassBand(shape), glassDisplacement(shape).green / 2, LENS_SPLIT], count * 4);
    count++;
  }
  return { boxes, shapes, count };
}
