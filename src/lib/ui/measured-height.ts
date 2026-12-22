import { onDestroy } from 'svelte';

const pending = new Map<(height: number) => void, number>();
let frame = 0;

function commitHeights() {
  frame = 0;
  for (const [apply, height] of pending) apply(height);
  pending.clear();
}

export function measuredHeight(apply: (height: number) => void) {
  let last: number | undefined;
  onDestroy(() => {
    pending.delete(apply);
    if (!pending.size && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  });
  return ({ height }: DOMRectReadOnly) => {
    if (last === height) return;
    last = height;
    pending.set(apply, height);
    if (!frame) frame = requestAnimationFrame(commitHeights);
  };
}
