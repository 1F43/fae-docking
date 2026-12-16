/** Connects segmented resize to React. */

import type { SplitNode } from './types';
import type { SplitTrack } from '../splitter/splitTracks';
import type { MinimumSizeMap } from '../splitter/minimumSizes';
import type { LocalBoundarySegment } from '../splitter/alignedResize';
import { planBoundarySegments } from '../splitter/bands';
import { captureResizeEdge, measureResizeTracks, type MeasuredResizeTrack as MeasuredTrack } from './resizeEdge';

export type { LocalBoundarySegment } from '../splitter/alignedResize';

export function createBoundarySegments(node: SplitNode, tracks: SplitTrack[], weights: readonly number[], index: number,
  firstPane: HTMLElement, secondPane: HTMLElement, minimums: () => MinimumSizeMap | undefined, valid: () => boolean): LocalBoundarySegment[] {
  const vertical = node.direction === 'row', perpendicular = vertical ? 'column' : 'row';
  const axis = vertical ? 'width' : 'height';
  const width = (track: MeasuredTrack) => track.rect[axis];
  const a = measureResizeTracks(tracks[index].node, firstPane, perpendicular);
  const b = measureResizeTracks(tracks[index + 1].node, secondPane, perpendicular);
  const segments = planBoundarySegments(node, tracks, weights, index, a, b,
    (track, dimension) => minimums()?.get(track)?.[dimension] ?? 0,
    (track, leading) => captureResizeEdge(track, node.direction, leading, minimums));
  return segments.map(segment => ({ start: segment.start, end: segment.end, capture: () => {
    const plan = segment.plan();
    const { alignedTracks, alignedWeights, entries, edgesA, edgesB } = plan;
    const flex = alignedTracks.map(track => track.element.style.flex);
    const isValid = () => valid() && plan.valid();
    const sizes = entries.map(track => track.element.style[axis]);
    const transforms = entries.map(track => track.element.style.transform);
    const clips = new Map<HTMLElement, { overflow: string; contain: string }>();
    for (const track of entries) {
      for (let element = track.element.parentElement; element && element !== firstPane.parentElement; element = element.parentElement) {
        clips.set(element, { overflow: element.style.overflow, contain: element.style.contain });
      }
    }
    let delta = 0, opened = false;
    return { node, valid: isValid, minDelta: plan.minDelta, maxDelta: plan.maxDelta,
      preview: (next: number) => {
        if (!isValid()) return;
        if (!opened) { clips.forEach((_, element) => { element.style.overflow = 'visible'; element.style.contain = 'layout'; }); opened = true; }
        delta = next;
        alignedTracks.forEach((track, i) => { track.element.style.flex = delta === 0 ? flex[i] : `${alignedWeights.get(track)} 1 0%`; });
        entries.forEach((track, i) => {
          const second = i >= plan.firstCount;
          track.element.style[axis] = `${width(track) + (second ? -delta : delta)}px`;
          if (second) track.element.style.transform = `translate${vertical ? 'X' : 'Y'}(${delta}px)`;
        });
        edgesA.forEach(edge => edge.preview(delta));
        edgesB.forEach(edge => edge.preview(-delta));
      },
      restore: () => {
        alignedTracks.forEach((track, i) => { track.element.style.flex = flex[i]; });
        entries.forEach((track, i) => { track.element.style[axis] = sizes[i]; track.element.style.transform = transforms[i]; });
        clips.forEach((style, element) => { element.style.overflow = style.overflow; element.style.contain = style.contain; });
        edgesA.forEach(edge => edge.restore());
        edgesB.forEach(edge => edge.restore());
      },
      replacement: () => plan.replacement(delta),
    };
  }}));
}
