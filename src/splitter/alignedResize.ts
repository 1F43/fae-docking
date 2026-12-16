/** Groups aligned splitter boundaries so related panes can resize together. */

import type { LayoutNode } from './types';
import { SPLITTER_THICKNESS } from './layoutConstants';

export interface ResizeParticipant {
  node: LayoutNode;
  minDelta: number;
  maxDelta: number;
  valid: () => boolean;
  preview: (delta: number) => void;
  restore: () => void;
  replacement: () => LayoutNode;
}

export interface LocalBoundarySegment { start: number; end: number; capture: () => ResizeParticipant; }

export interface ResizeBoundary {
  element: HTMLElement;
  vertical: boolean;
  capture: () => ResizeParticipant | null;
  localSegments?: () => LocalBoundarySegment[];
}

export interface BoundaryGeometry {
  boundary: ResizeBoundary;
  localJunction?: number;
  coordinate: number;
  start: number;
  end: number;
}

export interface AlignedBoundaryGroup {
  segments: BoundaryGeometry[];
  junction: number;
}

const SNAP_DISTANCE = 12;

export function boundarySnapRatios(registry: AlignedResizeRegistry, sources: BoundaryGeometry[], ratio: number, extent: number,
  minRatio: number, maxRatio: number): number[] {
  const source = sources[0];
  if (!source || extent <= 0) return [];
  const targets: number[] = [];
  for (const boundary of registry.boundaries) {
    if (boundary.vertical !== source.boundary.vertical || sources.some(segment => segment.boundary.element === boundary.element)) continue;
    const box = boundary.element.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) continue;
    const start = boundary.vertical ? box.top : box.left;
    const end = boundary.vertical ? box.bottom : box.right;
    if (!sources.some(segment => Math.abs(segment.end - start) <= registry.gap + 1
      || Math.abs(end - segment.start) <= registry.gap + 1)) continue;
    const coordinate = boundary.vertical ? (box.left + box.right) / 2 : (box.top + box.bottom) / 2;
    const target = ratio + (coordinate - source.coordinate) / extent;
    if (target >= minRatio && target <= maxRatio) targets.push(target);
  }
  return targets;
}

export function snapBoundaryRatio(ratio: number, targets: readonly number[], extent: number): number {
  let nearest = ratio, distance = SNAP_DISTANCE / extent;
  for (const target of targets) {
    const gap = Math.abs(target - ratio);
    if (gap <= distance) { nearest = target; distance = gap; }
  }
  return nearest;
}

export function collectAlignedBoundaries(segments: BoundaryGeometry[], gap = SPLITTER_THICKNESS): AlignedBoundaryGroup[] {
  const result: AlignedBoundaryGroup[] = [];
  for (const vertical of [true, false]) {
    const sorted = segments.filter(segment => segment.boundary.vertical === vertical)
      .sort((a, b) => a.coordinate - b.coordinate || a.start - b.start);
    for (let index = 0; index < sorted.length;) {
      const coordinate = sorted[index].coordinate;
      const aligned: BoundaryGeometry[] = [];
      while (index < sorted.length && sorted[index].coordinate - coordinate <= 0.75) aligned.push(sorted[index++]);
      aligned.sort((a, b) => a.start - b.start);
      let connected: BoundaryGeometry[] = [];
      const flush = () => {
        const middle = Math.floor(connected.length / 2);
        const junction = connected.length > 1
          ? (connected[middle - 1].end + connected[middle].start) / 2
          : connected[0]?.localJunction;
        if (junction !== undefined) result.push({ segments: connected, junction });
        connected = [];
      };
      for (const segment of aligned) {
        const previous = connected[connected.length - 1];
        if (previous && (segment.start - previous.end > gap + 1 || segment.start < previous.end - 0.75)) flush();
        connected.push(segment);
      }
      flush();
    }
  }
  return result;
}

export function replaceResizeNodes(root: LayoutNode, replacements: ReadonlyMap<LayoutNode, LayoutNode>): LayoutNode {
  const replacement = replacements.get(root);
  if (replacement) return replacement;
  if (root.type === 'leaf') return root;
  const first = replaceResizeNodes(root.first, replacements), second = replaceResizeNodes(root.second, replacements);
  return first === root.first && second === root.second ? root : { ...root, first, second };
}

export class AlignedResizeRegistry {
  readonly boundaries = new Set<ResizeBoundary>();
  gap = SPLITTER_THICKNESS;
  thumbSize = 24;
  revision = 0;
  resizing = false;
  private listeners = new Set<() => void>();
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  invalidate = () => { this.listeners.forEach(listener => listener()); };
  resized = () => { this.revision++; this.invalidate(); };
  register(boundary: ResizeBoundary) {
    this.boundaries.add(boundary); this.invalidate();
    return () => { this.boundaries.delete(boundary); this.invalidate(); };
  }
}
