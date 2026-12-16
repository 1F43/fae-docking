/** Provides resize bands for splitter. */

import type { LayoutNode, SplitNode } from './types';
import { collectSameDirectionTracks } from './splitTracks';
import { SPLITTER_THICKNESS } from './layoutConstants';

export interface ResizeBand<T> { first: T[]; second: T[]; start: number; end: number; }

export function packResizeTracks(nodes: LayoutNode[], sizes: number[], direction: SplitNode['direction'], thickness = SPLITTER_THICKNESS): LayoutNode {
  const flat: LayoutNode[] = [], weights: number[] = [];
  nodes.forEach((node, index) => {
    const tracks = collectSameDirectionTracks(node, direction);
    const available = sizes[index] - (tracks.length - 1) * thickness;
    tracks.forEach(track => { flat.push(track.node); weights.push(track.weight * available); });
  });
  const sums = [0];
  weights.forEach(weight => sums.push(sums[sums.length - 1] + weight));
  const visit = (start: number, end: number): LayoutNode => {
    if (end - start === 1) return flat[start];
    const middle = Math.floor((start + end) / 2);
    return { type: 'split', direction, ratio: (sums[middle] - sums[start]) / (sums[end] - sums[start]),
      first: visit(start, middle), second: visit(middle, end) };
  };
  return visit(0, flat.length);
}

export function pairResizeBands<T>(first: T[], second: T[], start: (track: T) => number, end: (track: T) => number): ResizeBand<T>[] {
  if (first.length < 2 || second.length < 2) return [];
  const reference = first.length < second.length ? first : second;
  const other = reference === first ? second : first;
  let from = 0;
  return reference.map((track, index) => {
    let through = other.length - 1;
    if (index < reference.length - 1) {
      through = from;
      const last = other.length - (reference.length - index);
      for (let candidate = from + 1; candidate <= last; candidate++) {
        if (Math.abs(end(other[candidate]) - end(track)) < Math.abs(end(other[through]) - end(track))) through = candidate;
      }
    }
    const neighbors = other.slice(from, through + 1);
    from = through + 1;
    return { first: reference === first ? [track] : neighbors, second: reference === first ? neighbors : [track], start: start(track), end: end(track) };
  });
}
