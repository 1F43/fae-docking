/** Snaps a moving floating window to nearby workspace edges. */

import type { Bounds } from './geometry';

const distance = 8;

function closer(value: number, current: number, target: number) {
  const delta = target - value;
  return Math.abs(delta) < Math.abs(current) ? delta : current;
}

export function snapFloating(box: Bounds, area: Bounds, neighbors: readonly Bounds[], gap: number): Bounds {
  let dx = closer(box.x, Infinity, area.x);
  dx = closer(box.x + box.width, dx, area.x + area.width);
  let dy = closer(box.y, Infinity, area.y);
  dy = closer(box.y + box.height, dy, area.y + area.height);
  const reach = gap + distance;
  for (const other of neighbors) {
    const right = other.x + other.width,
      bottom = other.y + other.height;
    if (box.y <= bottom + reach && other.y <= box.y + box.height + reach) {
      dx = closer(box.x, dx, other.x);
      dx = closer(box.x, dx, right + gap);
      dx = closer(box.x + box.width, dx, right);
      dx = closer(box.x + box.width, dx, other.x - gap);
    }
    if (box.x <= right + reach && other.x <= box.x + box.width + reach) {
      dy = closer(box.y, dy, other.y);
      dy = closer(box.y, dy, bottom + gap);
      dy = closer(box.y + box.height, dy, bottom);
      dy = closer(box.y + box.height, dy, other.y - gap);
    }
  }
  return {
    ...box,
    x: box.x + (Math.abs(dx) <= distance ? dx : 0),
    y: box.y + (Math.abs(dy) <= distance ? dy : 0),
  };
}
