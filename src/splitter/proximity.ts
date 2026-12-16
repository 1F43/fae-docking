/** Manages pointer movement for proximity. */

import type { MeasuredResizeGroup } from './measure';
import type { AlignedResizeRegistry } from './alignedResize';

export function observeResizeProximity(
  overlay: HTMLElement,
  groups: MeasuredResizeGroup[],
  registry: AlignedResizeRegistry,
  pointer: { x: number; y: number },
) {
  const root = overlay.parentElement;
  if (!root || !groups.length) return () => {};
  const buckets = [new Map<number, MeasuredResizeGroup[]>(), new Map<number, MeasuredResizeGroup[]>()];
  const elements = new Map<number, HTMLElement>();
  const reach = registry.thumbSize * groups.reduce((scale, group) => Math.max(scale, group.scale), 1);
  for (const group of groups) {
    const first = group.segments[0],
      index = first.boundary.vertical ? 0 : 1;
    const key = Math.floor(first.coordinate / reach),
      bucket = buckets[index].get(key);
    if (bucket) bucket.push(group);
    else buckets[index].set(key, [group]);
    const element = overlay.querySelector<HTMLElement>(`[data-resize-group="${group.key}"]`);
    if (element) elements.set(group.key, element);
  }
  const visible = new Set<number>(),
    next = new Set<number>();
  const clear = () => {
    visible.forEach((key) => elements.get(key)?.removeAttribute('data-proximate'));
    visible.clear();
  };
  const move = (event: PointerEvent) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (registry.resizing) return;
    next.clear();
    for (let axis = 0; axis < 2; axis++) {
      const position = axis === 0 ? event.clientX : event.clientY;
      const along = axis === 0 ? event.clientY : event.clientX,
        key = Math.floor(position / reach);
      for (let offset = -1; offset <= 1; offset++) {
        for (const group of buckets[axis].get(key + offset) ?? []) {
          const first = group.segments[0],
            last = group.segments[group.segments.length - 1];
          if (
            Math.abs(first.coordinate - position) <= reach &&
            along >= first.start - reach / 2 &&
            along <= last.end + reach / 2
          )
            next.add(group.key);
        }
      }
    }
    visible.forEach((key) => {
      if (!next.has(key)) elements.get(key)?.removeAttribute('data-proximate');
    });
    next.forEach((key) => {
      if (!visible.has(key)) elements.get(key)?.setAttribute('data-proximate', 'true');
    });
    visible.clear();
    next.forEach((key) => visible.add(key));
  };
  const leave = () => {
    pointer.x = NaN;
    pointer.y = NaN;
    clear();
  };
  if (Number.isFinite(pointer.x)) move({ clientX: pointer.x, clientY: pointer.y } as PointerEvent);
  root.addEventListener('pointermove', move, { passive: true, capture: true });
  root.addEventListener('pointerleave', leave);
  return () => {
    root.removeEventListener('pointermove', move, true);
    root.removeEventListener('pointerleave', leave);
    clear();
  };
}
