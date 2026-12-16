/** Provides bands for splitter. */

import type { LayoutNode, SplitNode } from './types';
import type { SplitTrack } from './splitTracks';
import { adjacentRatioBounds, allocateTrackSpace } from './minimumSizes';
import { SPLITTER_THICKNESS } from './layoutConstants';
import { pairResizeBands, packResizeTracks } from './resizeBands';

export interface SizedTrack {
  node: LayoutNode;
  rect: Pick<DOMRectReadOnly, 'x' | 'y' | 'width' | 'height'>;
}
interface Edge {
  minimum: number;
  valid(): boolean;
  replacement(delta: number): LayoutNode;
}

export function planBoundarySegments<T extends SizedTrack, E extends Edge>(
  node: SplitNode,
  tracks: SplitTrack[],
  weights: readonly number[],
  index: number,
  a: T[],
  b: T[],
  minimum: (node: LayoutNode, axis: 'width' | 'height') => number,
  captureEdge: (track: T, leading: boolean) => E,
  thickness = SPLITTER_THICKNESS,
) {
  const pack = (nodes: LayoutNode[], sizes: number[], direction: SplitNode['direction']) =>
    packResizeTracks(nodes, sizes, direction, thickness);
  const vertical = node.direction === 'row',
    perpendicular = vertical ? 'column' : 'row';
  const start = (track: T) => (vertical ? track.rect.y : track.rect.x);
  const length = (track: T) => (vertical ? track.rect.height : track.rect.width);
  const end = (track: T) => start(track) + length(track);
  const width = (track: T) => (vertical ? track.rect.width : track.rect.height);
  if (a.length < 2 || b.length < 2 || Math.abs(start(a[0]) - start(b[0])) > 0.75) return [];
  const bands = pairResizeBands(a, b, start, end);
  const pairSize = width(a[0]) + width(b[0]),
    ratio = width(a[0]) / pairSize;
  if (pairSize <= 1 || bands.some((band) => band.end <= band.start)) return [];
  const available = pairSize / (weights[index] + weights[index + 1]);
  const gap = (vertical ? b[0].rect.x - a[0].rect.x : b[0].rect.y - a[0].rect.y) - width(a[0]);
  const crossAxis = vertical ? 'height' : 'width';
  return bands.map((band, bandIndex) => ({
    start: band.start,
    end: band.end,
    plan: () => {
      const edgesA = band.first.map((track) => captureEdge(track, false));
      const edgesB = band.second.map((track) => captureEdge(track, true));
      const minimumA = Math.max(...edgesA.map((edge) => edge.minimum)),
        minimumB = Math.max(...edgesB.map((edge) => edge.minimum));
      const trackMinimum = (track: T) => minimum(track.node, crossAxis);
      const crossMinimum = (part: typeof band) =>
        Math.max(
          ...[part.first, part.second].map((side) =>
            side.reduce((sum, track) => sum + trackMinimum(track), (side.length - 1) * thickness),
          ),
        );
      const capturedCrossMinimums = bands.map(crossMinimum);
      const bandLengths = bands.map((part) => part.end - part.start);
      const bandSpace = bandLengths.reduce((sum, value) => sum + value, 0);
      const alignment = allocateTrackSpace(bandLengths, capturedCrossMinimums, bandSpace);
      const alignedTracks = [...a, ...b];
      const capturedTrackMinimums = alignedTracks.map(trackMinimum);
      const alignedWeights = new Map<T, number>();
      bands.forEach((part, i) => {
        for (const side of [part.first, part.second]) {
          const space = alignment.weights[i] * bandSpace - (side.length - 1) * thickness;
          const allocated = allocateTrackSpace(side.map(length), side.map(trackMinimum), space);
          const total = (side === part.first ? a : b).reduce((sum, track) => sum + length(track), 0);
          side.forEach((track, j) => alignedWeights.set(track, (allocated.weights[j] * space) / total));
        }
      });
      const isValid = () => {
        if (!edgesA.every((edge) => edge.valid()) || !edgesB.every((edge) => edge.valid())) return false;
        for (let i = 0; i < alignedTracks.length; i++)
          if (trackMinimum(alignedTracks[i]) !== capturedTrackMinimums[i]) return false;
        return true;
      };
      const bounds = adjacentRatioBounds([ratio, 1 - ratio], [minimumA, minimumB], pairSize, 0);
      const compressed = minimumA + minimumB > pairSize;
      const entries = [...band.first, ...band.second];
      return {
        minDelta: compressed || alignment.compressed ? 0 : (bounds.minRatio - ratio) * pairSize,
        maxDelta: compressed || alignment.compressed ? 0 : (bounds.maxRatio - ratio) * pairSize,
        edgesA,
        edgesB,
        alignedTracks,
        alignedWeights,
        entries,
        firstCount: band.first.length,
        valid: isValid,
        replacement: (delta: number) => {
          const local = bands.map((part, i) => {
            const first =
              i === bandIndex
                ? edgesA.map((edge) => edge.replacement(delta))
                : part.first.map((track) => track.node);
            const second =
              i === bandIndex
                ? edgesB.map((edge) => edge.replacement(-delta))
                : part.second.map((track) => track.node);
            const shift = i === bandIndex ? delta : 0;
            return pack(
              [
                pack(first, part.first.map(length), perpendicular),
                pack(second, part.second.map(length), perpendicular),
              ],
              [width(a[0]) + shift, width(b[0]) - shift],
              node.direction,
            );
          });
          const replacement = pack(
            local,
            alignment.weights.map((weight) => weight * bandSpace),
            perpendicular,
          );
          const nodes = tracks.map((track) => track.node),
            nextWeights = weights.map((weight) => weight * available);
          // The separator moves inside the new subtree, retaining its pixel budget.
          nodes.splice(index, 2, replacement);
          nextWeights.splice(index, 2, pairSize + gap);
          return pack(nodes, nextWeights, node.direction);
        },
      };
    },
  }));
}
