/** Manages resize updates and scroll updates for measure. */

import {
  collectAlignedBoundaries,
  type AlignedResizeRegistry,
  type AlignedBoundaryGroup,
  type BoundaryGeometry,
} from './alignedResize';

export interface MeasuredResizeGroup extends AlignedBoundaryGroup {
  key: number;
  x: number;
  y: number;
  scale: number;
  extent: number;
  minRatio: number;
  maxRatio: number;
  localSize?: { width: number; height: number };
  localIndex?: number;
  guide?: { x: number; y: number; width: number; height: number };
}

export function observeResizeGroups(
  root: HTMLElement,
  registry: AlignedResizeRegistry,
  publish: (groups: MeasuredResizeGroup[], locals: MeasuredResizeGroup[]) => void,
) {
  const view = root.ownerDocument.defaultView!;
  let frame: number | null = null,
    nextId = 0;
  const ids = new WeakMap<HTMLElement, number>();
  const hidden = new Set<HTMLElement>();
  const restoreSeparators = () => {
    hidden.forEach((element) => {
      element.removeAttribute('data-segmented');
      element.removeAttribute('aria-hidden');
      element.tabIndex = element.getAttribute('aria-disabled') === 'true' ? -1 : 0;
    });
    hidden.clear();
  };
  const measure = () => {
    frame = null;
    if (registry.resizing) return;
    const rect = root.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      publish([], []);
      return;
    }
    const scaleX = rect.width / (root.offsetWidth || rect.width),
      scaleY = rect.height / (root.offsetHeight || rect.height);
    const segments: BoundaryGeometry[] = [];
    const localControls: MeasuredResizeGroup[] = [];
    const segmented = new Set<HTMLElement>();
    for (const boundary of registry.boundaries) {
      const box = boundary.element.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) continue;
      const vertical = boundary.vertical;
      if (!ids.has(boundary.element)) ids.set(boundary.element, ++nextId);
      const localSegments = boundary.localSegments?.() ?? [];
      const movable: typeof localSegments = [];
      if (localSegments.length > 1) {
        segmented.add(boundary.element);
        localSegments.forEach((local, index) => {
          const participant = local.capture(),
            extent = vertical ? rect.width : rect.height;
          if (participant.maxDelta > participant.minDelta) movable.push(local);
          localControls.push({
            key: ids.get(boundary.element)!,
            localIndex: index,
            junction: (local.start + local.end) / 2,
            segments: [
              {
                boundary: { ...boundary, capture: local.capture },
                coordinate: vertical ? (box.left + box.right) / 2 : (box.top + box.bottom) / 2,
                start: local.start,
                end: local.end,
              },
            ],
            x: ((vertical ? box.left : local.start) - rect.left) / scaleX,
            y: ((vertical ? local.start : box.top) - rect.top) / scaleY,
            scale: vertical ? scaleX : scaleY,
            extent,
            minRatio: 0.5 + participant.minDelta / extent,
            maxRatio: 0.5 + participant.maxDelta / extent,
            localSize: {
              width: vertical ? box.width / scaleX : (local.end - local.start) / scaleX,
              height: vertical ? (local.end - local.start) / scaleY : box.height / scaleY,
            },
          });
        });
      }
      if (boundary.element.getAttribute('aria-disabled') === 'true') continue;
      const middle = Math.floor(movable.length / 2);
      segments.push({
        boundary,
        localJunction: movable.length > 1 ? (movable[middle - 1].end + movable[middle].start) / 2 : undefined,
        coordinate: vertical ? (box.left + box.right) / 2 : (box.top + box.bottom) / 2,
        start: vertical ? box.top : box.left,
        end: vertical ? box.bottom : box.right,
      });
    }
    const measured: MeasuredResizeGroup[] = [];
    for (const group of collectAlignedBoundaries(segments, registry.gap)) {
      const first = group.segments[0],
        vertical = first.boundary.vertical;
      const participants = group.segments.map((segment) => segment.boundary.capture());
      if (participants.some((participant) => !participant)) continue;
      const extent = vertical ? rect.width : rect.height;
      const min = Math.max(...participants.map((participant) => participant!.minDelta));
      const max = Math.min(...participants.map((participant) => participant!.maxDelta));
      if (max - min <= 1e-9) continue;
      if (!ids.has(first.boundary.element)) ids.set(first.boundary.element, ++nextId);
      measured.push({
        ...group,
        key: ids.get(first.boundary.element)!,
        scale: vertical ? scaleX : scaleY,
        extent,
        guide: {
          x:
            ((vertical ? first.coordinate : first.start) - rect.left) / scaleX -
            (vertical ? registry.gap / 2 : 0),
          y:
            ((vertical ? first.start : first.coordinate) - rect.top) / scaleY -
            (vertical ? 0 : registry.gap / 2),
          width: vertical
            ? registry.gap
            : (group.segments[group.segments.length - 1].end - first.start) / scaleX,
          height: vertical
            ? (group.segments[group.segments.length - 1].end - first.start) / scaleY
            : registry.gap,
        },
        minRatio: 0.5 + min / extent,
        maxRatio: 0.5 + max / extent,
        x: ((vertical ? first.coordinate : group.junction) - rect.left) / scaleX,
        y: ((vertical ? group.junction : first.coordinate) - rect.top) / scaleY,
      });
    }
    restoreSeparators();
    segmented.forEach((element) => {
      element.setAttribute('data-segmented', 'true');
      element.setAttribute('aria-hidden', 'true');
      element.tabIndex = -1;
      hidden.add(element);
    });
    const occupied = new Map<string, MeasuredResizeGroup[]>();
    const spacing = registry.thumbSize + 8;
    const clearance = registry.thumbSize + 4;
    measured.sort((a, b) => b.segments.length - a.segments.length);
    for (const group of measured) {
      const column = Math.floor(group.x / spacing),
        row = Math.floor(group.y / spacing);
      let collision = false;
      for (let x = column - 1; x <= column + 1; x++)
        for (let y = row - 1; y <= row + 1; y++) {
          if (
            occupied
              .get(`${x}:${y}`)
              ?.some(
                (other) => Math.abs(other.x - group.x) < clearance && Math.abs(other.y - group.y) < clearance,
              )
          )
            collision = true;
        }
      if (collision) {
        if (group.segments[0].boundary.vertical) group.y += spacing;
        else group.x += spacing;
      }
      const key = `${Math.floor(group.x / spacing)}:${Math.floor(group.y / spacing)}`,
        bucket = occupied.get(key);
      if (bucket) bucket.push(group);
      else occupied.set(key, [group]);
    }
    publish(measured, localControls);
  };
  const schedule = () => {
    if (frame === null) frame = view.requestAnimationFrame(measure);
  };
  const unsubscribe = registry.subscribe(schedule);
  // One observer per multi-split surface, never one per grip or pointer move.
  let observer: ResizeObserver | undefined;
  const updateObservation = () => {
    if (registry.boundaries.size > 1 && !observer && view.ResizeObserver) {
      observer = new view.ResizeObserver(registry.resized);
      observer.observe(root);
    } else if (registry.boundaries.size <= 1 && observer) {
      observer.disconnect();
      observer = undefined;
    }
  };
  const unsubscribeObservation = registry.subscribe(updateObservation);
  updateObservation();
  if (!view.ResizeObserver) view.addEventListener('resize', registry.resized);
  const scroll = (event: Event) => {
    if (
      event.target === root.ownerDocument ||
      (event.target instanceof view.Element && event.target.contains(root))
    )
      registry.resized();
  };
  view.addEventListener('scroll', scroll, true);
  schedule();
  return () => {
    unsubscribe();
    unsubscribeObservation();
    observer?.disconnect();
    restoreSeparators();
    view.removeEventListener('resize', registry.resized);
    view.removeEventListener('scroll', scroll, true);
    if (frame !== null) view.cancelAnimationFrame(frame);
  };
}
