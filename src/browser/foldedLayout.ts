/** Tracks folded panels so the dock can restore them to the layout. */

import type { Bounds, Divider, GroupPlacement } from './geometry';

interface FoldSlot extends GroupPlacement {
  freeBottom: number;
  growAbove: FoldSlot[];
}

export function reclaimFoldedSpace(groups: GroupPlacement[], dividers: Divider[], header: number, gap: number) {
  const aboveByBottom = new Map<number, FoldSlot[]>();
  const folded: FoldSlot[] = [];
  const crossedDividers = new Set<Bounds>();
  const key = (y: number) => Math.round(y * 1000);
  for (const placement of [...groups].sort((a, b) => a.bounds.y - b.bounds.y)) {
    const { group, bounds } = placement;
    const originalBottom = bounds.y + bounds.height;
    // A wider group must clear every header or open panel directly above its span.
    const above = (aboveByBottom.get(key(bounds.y - gap)) ?? []).filter(({ bounds: b }) =>
      b.x < bounds.x + bounds.width && bounds.x < b.x + b.width);
    const top = above.reduce((y, { bounds: b }) => Math.max(y, b.y + b.height + gap), -Infinity);
    if (above.length && top < bounds.y) {
      bounds.y = top;
      bounds.height = originalBottom - top;
      crossedDividers.add({ ...bounds });
    }
    const slot: FoldSlot = { ...placement, freeBottom: originalBottom, growAbove: [] };
    for (const neighbour of above) {
      neighbour.freeBottom = Math.min(neighbour.freeBottom, bounds.y - gap);
      const b = neighbour.bounds;
      if (group.folded && (!neighbour.group.folded || neighbour.growAbove.length) &&
          b.x >= bounds.x && b.x + b.width <= bounds.x + bounds.width &&
          key(b.y + b.height + gap) === key(bounds.y)) slot.growAbove.push(neighbour);
    }
    if (group.folded) {
      bounds.height = Math.min(bounds.height, header);
      folded.push(slot);
    }
    const edge = key(originalBottom);
    const row = aboveByBottom.get(edge);
    if (row) row.push(slot);
    else aboveByBottom.set(edge, [slot]);
  }
  // Move a trailing stack down only when an open neighbour can use the space.
  for (const { bounds, freeBottom, growAbove } of folded.reverse()) {
    const spare = freeBottom - bounds.y - bounds.height;
    if (spare <= 0 || !growAbove.length) continue;
    bounds.y += spare;
    for (const neighbour of growAbove) {
      if (neighbour.group.folded) neighbour.freeBottom = bounds.y - gap;
      else {
        neighbour.bounds.height += spare;
        crossedDividers.add({ ...neighbour.bounds });
      }
    }
  }
  return crossedDividers.size ? dividers.flatMap(d => visibleDividerSegments(d, crossedDividers)) : dividers;
}

function visibleDividerSegments(divider: Divider, occupied: Set<Bounds>): Divider[] {
  const box = divider.bounds;
  const along = divider.horizontal ? 'y' : 'x';
  const length = divider.horizontal ? 'height' : 'width';
  const across = divider.horizontal ? 'x' : 'y';
  const thickness = divider.horizontal ? 'width' : 'height';
  const center = box[across] + box[thickness] / 2;
  const end = box[along] + box[length];
  const cuts: [number, number][] = [];
  for (const panel of occupied) {
    if (center <= panel[across] || center >= panel[across] + panel[thickness]) continue;
    const from = Math.max(box[along], panel[along]);
    const to = Math.min(end, panel[along] + panel[length]);
    if (from < to) cuts.push([from, to]);
  }
  if (!cuts.length) return [divider];
  const result: Divider[] = [];
  let start = box[along];
  function segment(to: number) {
    if (to > start) result.push({
      ...divider, path: divider.path + '/visible-' + result.length,
      bounds: { ...box, [along]: start, [length]: to - start }, bands: () => [],
    });
  }
  for (const [from, to] of cuts.sort((a, b) => a[0] - b[0])) {
    segment(from);
    start = Math.max(start, to);
  }
  segment(end);
  return result;
}
