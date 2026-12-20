import { grid } from './interaction-fields';
import type { Gesture } from './engagement';

type Point = Gesture['path_grid'][number];
type Input = Pick<PointerEvent, 'clientX' | 'clientY' | 'timeStamp'>;
const cell = (value: number, size: number, cells: number) =>
  Math.max(0, Math.min(cells - 1, Math.floor(value * cells / Math.max(1, size))));

export function gestureTrace(start: Input, width: number, height: number) {
  const origin = start.timeStamp;
  const path: Point[] = [[cell(start.clientX, width, grid.width), cell(start.clientY, height, grid.height), 0]];
  let last = path[0];
  let sampled = origin;
  let horizontal = 0;
  let vertical = 0;
  let reversals = 0;
  let distance = 0;
  let moved = false;
  const x0 = start.clientX;
  const y0 = start.clientY;

  function sample(event: Input, end = false, cancelled = false) {
    if (!end && event.timeStamp - sampled < grid.resolution) return;
    sampled = event.timeStamp;
    const x = cancelled ? last[0] : cell(event.clientX, width, grid.width);
    const y = cancelled ? last[1] : cell(event.clientY, height, grid.height);
    const dx = x - last[0];
    const dy = y - last[1];
    moved ||= Math.abs(event.clientX - x0) >= 8 || Math.abs(event.clientY - y0) >= 8;
    if (!end && !dx && !dy) return;
    if (dx * horizontal < 0) reversals++;
    if (dy * vertical < 0) reversals++;
    if (dx) horizontal = dx;
    if (dy) vertical = dy;
    distance += Math.abs(dx) + Math.abs(dy);
    const elapsed = Math.round((sampled - origin) / grid.resolution) * grid.resolution;
    last = [x, y, Math.min(60000, Math.max(last[2], elapsed))];
    if (path.length === grid.samples) {
      for (let i = 1; i < grid.samples / 2; i++) path[i] = path[2 * i];
      path.length = grid.samples / 2;
    }
    path.push(last);
  }

  function finish(event: Input, cancelled: boolean) {
    sample(event, true, cancelled);
    const duration_ms = last[2];
    const gesture_kind: Gesture['gesture_kind'] = cancelled ? 'cancel' : moved ? 'drag' : duration_ms >= 500 ? 'hold' : 'tap';
    return {
      gesture_kind, path_grid: path, duration_ms,
      distance_cells: Math.min(distance, 65535), direction_changes: Math.min(reversals, 255),
    };
  }

  return { sample, finish };
}
