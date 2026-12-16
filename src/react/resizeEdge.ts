/** Connects resize edge to React. */

import type { LayoutNode, SplitNode } from './types';
import { collectSameDirectionTracks } from '../splitter/splitTracks';
import { planResizeEdge } from '../splitter/edge';
import type { MinimumSizeMap } from '../splitter/minimumSizes';

export interface MeasuredResizeTrack { node: LayoutNode; element: HTMLElement; rect: DOMRect; }
export function measureResizeTracks(node: LayoutNode, pane: HTMLElement, direction: SplitNode['direction']): MeasuredResizeTrack[] {
  const tracks = collectSameDirectionTracks(node, direction);
  if (tracks.length === 1) return [{ node, element: pane, rect: pane.getBoundingClientRect() }];
  const elements = Array.from(pane.firstElementChild?.children ?? []).filter(element => element.hasAttribute('data-dock-pane')) as HTMLElement[];
  if (elements.length !== tracks.length) return [];
  return tracks.map((track, index) => ({ node: track.node, element: elements[index], rect: elements[index].getBoundingClientRect() }));
}

export function captureResizeEdge(track: MeasuredResizeTrack, direction: SplitNode['direction'], leading: boolean,
  minimums: () => MinimumSizeMap | undefined) {
  return planResizeEdge(track, direction, leading,
    (child, axis) => measureResizeTracks(child.node, child.element, axis),
    (node, dimension) => minimums()?.get(node)?.[dimension] ?? 0,
    child => {
      const initial = child.element.style.flex;
      return size => { child.element.style.flex = size === undefined ? initial : `${size} 1 0%`; };
    });
}
