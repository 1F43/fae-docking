/** Provides edge for splitter. */

import type { LayoutNode, SplitNode } from './types';
import { updateSameDirectionRatios } from './splitTracks';
import { replaceResizeNodes } from './alignedResize';
import type { SizedTrack } from './bands';

export interface ResizeEdgeCapture {
  size: number;
  minimum: number;
  valid: () => boolean;
  preview: (delta: number) => void;
  restore: () => void;
  replacement: (delta: number) => LayoutNode;
}

export function planResizeEdge<T extends SizedTrack>(
  track: T,
  direction: SplitNode['direction'],
  leading: boolean,
  read: (track: T, direction: SplitNode['direction']) => T[],
  minimumFor: (node: LayoutNode, axis: 'width' | 'height') => number,
  paint?: (track: T) => (size?: number) => void,
): ResizeEdgeCapture {
  const axis = direction === 'row' ? 'width' : 'height';
  const size = track.rect[axis];
  const measured = track.node.type === 'split' ? read(track, track.node.direction) : [];
  const parallel = track.node.type === 'split' && track.node.direction === direction;
  const edgeIndex = leading ? 0 : measured.length - 1;
  const affected = parallel ? measured.filter((_, index) => index === edgeIndex) : measured;
  const children = affected.map((child) =>
    planResizeEdge(child, direction, leading, read, minimumFor, paint),
  );
  const ownMinimum = () => minimumFor(track.node, axis);
  const capturedMinimum = ownMinimum();
  const minimum = children.length
    ? Math.max(capturedMinimum, size - Math.min(...children.map((child) => child.size - child.minimum)))
    : capturedMinimum;
  const paints = parallel && paint ? measured.map(paint) : [];
  return {
    size,
    minimum,
    valid: (): boolean => ownMinimum() === capturedMinimum && children.every((child) => child.valid()),
    preview: (delta: number): void => {
      paints.forEach((setSize, index) =>
        setSize(delta === 0 ? undefined : measured[index].rect[axis] + (index === edgeIndex ? delta : 0)),
      );
      children.forEach((child) => child.preview(delta));
    },
    restore: (): void => {
      paints.forEach((setSize) => setSize());
      children.forEach((child) => child.restore());
    },
    replacement: (delta: number): LayoutNode => {
      const resized = parallel
        ? updateSameDirectionRatios(
            track.node,
            direction,
            new Map(
              measured.map((child, index) => [
                child.node,
                child.rect[axis] + (index === edgeIndex ? delta : 0),
              ]),
            ),
          )
        : track.node;
      return replaceResizeNodes(
        resized,
        new Map(affected.map((child, index) => [child.node, children[index].replacement(delta)])),
      );
    },
  };
}
