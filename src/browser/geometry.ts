/** Compares dock bounds and positions elements using the measured workspace geometry. */

import { planBoundarySegments, type SizedTrack } from '../splitter/bands';
import { planResizeEdge } from '../splitter/edge';
import { collectSameDirectionTracks, updateSameDirectionRatios } from '../splitter/splitTracks';
import type { BrowserGroup, BrowserLayout, DockPanelDefinition } from './types';
import { allocateTrackSpace, adjacentRatioBounds } from '../splitter/minimumSizes';
import { dockedGroup } from './layout';
import { reclaimFoldedSpace } from './foldedLayout';

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
export function sameBounds(a: Bounds, b: Bounds) {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

interface Minimum {
  width: number;
  height: number;
}
export interface DividerBand {
  start: number;
  end: number;
  plan(): { minDelta: number; maxDelta: number; replacement(delta: number): BrowserLayout };
}
export interface Divider {
  path: string;
  node: BrowserLayout;
  bands(): DividerBand[];
  replacement(ratio: number): BrowserLayout;
  bounds: Bounds;
  horizontal: boolean;
  extent: number;
  ratio: number;
  min: number;
  max: number;
}
export interface GroupPlacement {
  group: BrowserGroup;
  bounds: Bounds;
}

function limitTrackSizes(weights: number[], maximums: number[], extent: number) {
  if (extent <= 0 || maximums.reduce((a, b) => a + b, 0) < extent) return;
  const sizes = weights.map((weight) => weight * extent);
  let excess = 0;
  for (let i = 0; i < sizes.length; i++) {
    excess += Math.max(0, sizes[i] - maximums[i]);
    sizes[i] = Math.min(sizes[i], maximums[i]);
  }
  while (excess > 0.001) {
    const open = sizes.map((size, i) => (size < maximums[i] ? i : -1)).filter((i) => i >= 0);
    if (!open.length) break;
    const total = open.reduce((sum, i) => sum + weights[i], 0);
    const budget = excess;
    for (const i of open) {
      const extra = Math.min(maximums[i] - sizes[i], (budget * weights[i]) / total);
      sizes[i] += extra;
      excess -= extra;
    }
  }
  sizes.forEach((size, i) => {
    weights[i] = size / extent;
  });
}

export function arrange(
  layout: BrowserLayout,
  bounds: Bounds,
  panel: (id: string) => Pick<DockPanelDefinition, 'minimumWidth' | 'minimumHeight'>,
  tabHeight: number,
  gapSize: number,
) {
  const groups: GroupPlacement[] = [],
    dividers: Divider[] = [];
  const maximums = new Map<BrowserLayout, Minimum>();
  const minimums = new Map<BrowserLayout, Minimum>();
  const containsFolded = new Set<BrowserLayout>();
  const detached = new Set<BrowserLayout>();
  const containsDetached = new Set<BrowserLayout>();
  const boxes = new Map<BrowserLayout, Bounds>();
  const trackSizes = (node: BrowserLayout, direction: 'row' | 'column') =>
    collectSameDirectionTracks(node, direction).map(track => ({ node: track.node, rect: boxes.get(track.node)! }));
  const minimum = (node: BrowserLayout, axis: keyof Minimum) => minimums.get(node)![axis];
  function measure(node: BrowserLayout): Minimum {
    let width = 0,
      height = tabHeight + 2;
    if (node.type === 'leaf') {
      const docked = dockedGroup(node);
      if (!docked.tabs.length) detached.add(node);
      for (const id of docked.tabs) {
        const spec = panel(id);
        width = Math.max(width, spec.minimumWidth ?? 0);
        height = Math.max(height, spec.minimumHeight ?? 0);
      }
    } else {
      const a = measure(node.first),
        b = measure(node.second);
      if (detached.has(node.first) && detached.has(node.second)) detached.add(node);
      if (containsDetached.has(node.first) || containsDetached.has(node.second)) containsDetached.add(node);
      width = node.direction === 'row' ? a.width + b.width + gapSize : Math.max(a.width, b.width);
      height = node.direction === 'column' ? a.height + b.height + gapSize : Math.max(a.height, b.height);
    }
    if (node.type === 'leaf') {
      width = Math.max(width, node.constraints?.minimumWidth ?? 0);
      height = Math.max(height, node.constraints?.minimumHeight ?? 0);
      maximums.set(node, {
        width: Math.max(width, node.constraints?.maximumWidth ?? Infinity),
        height: Math.max(height, node.constraints?.maximumHeight ?? Infinity),
      });
    } else {
      const a = maximums.get(node.first)!,
        b = maximums.get(node.second)!;
      maximums.set(node, {
        width: node.direction === 'row' ? a.width + b.width + gapSize : Math.min(a.width, b.width),
        height: node.direction === 'column' ? a.height + b.height + gapSize : Math.min(a.height, b.height),
      });
    }
    const survivor =
      node.type === 'split' &&
      (detached.has(node.first) ? node.second : detached.has(node.second) ? node.first : null);
    if (
      (node.type === 'leaf' && node.folded) ||
      (node.type === 'split' && (containsFolded.has(node.first) || containsFolded.has(node.second)))
    ) {
      containsFolded.add(node);
    }
    if (detached.has(node)) containsDetached.add(node);
    if (survivor) maximums.set(node, maximums.get(survivor)!);
    const size = survivor ? minimums.get(survivor)! : { width, height };
    minimums.set(node, size);
    return size;
  }
  function place(node: BrowserLayout, box: Bounds, path: string) {
    if (detached.has(node)) return;
    boxes.set(node, box);
    if (node.type === 'leaf') {
      groups.push({ group: node, bounds: containsFolded.has(layout) ? { ...box } : box });
      return;
    }
    if (detached.has(node.first) || detached.has(node.second)) {
      const firstHidden = detached.has(node.first);
      place(firstHidden ? node.second : node.first, box, path + (firstHidden ? '/1' : '/0'));
      return;
    }
    const horizontal = node.direction === 'row';
    const axis = horizontal ? 'width' : 'height',
      offset = horizontal ? 'x' : 'y';
    const binary = containsDetached.has(node);
    const tracks = binary
      ? [
          { node: node.first, weight: node.ratio },
          { node: node.second, weight: 1 - node.ratio },
        ]
      : collectSameDirectionTracks(node, node.direction);
    const gap = Math.min(gapSize, box[axis] / (tracks.length - 1));
    const available = box[axis] - gap * (tracks.length - 1);
    const sizing = allocateTrackSpace(
      tracks.map((t) => t.weight),
      tracks.map((t) => minimums.get(t.node)![axis]),
      available,
    );
    const caps = tracks.map((track, index) =>
      Math.max(sizing.minimums[index], maximums.get(track.node)![axis]),
    );
    const capped =
      !sizing.compressed && caps.some(Number.isFinite) && caps.reduce((a, b) => a + b, 0) >= available;
    if (capped) limitTrackSizes(sizing.weights, caps, available);
    let cumulative = 0;
    for (let index = 0; index < tracks.length; index++) {
      const start = Math.round(cumulative * available);
      cumulative += sizing.weights[index];
      const end = Math.round(cumulative * available);
      const origin = box[offset] + start + gap * index;
      const track = tracks[index];
      place(track.node, { ...box, [offset]: origin, [axis]: end - start }, path + '/' + index);
      if (index + 1 === tracks.length) continue;
      const pair = sizing.weights[index] + sizing.weights[index + 1];
      const ratio = sizing.weights[index] / pair;
      const limits = adjacentRatioBounds(sizing.weights, sizing.minimums, available, index);
      dividers.push({
        path: path + ':' + index,
        node,
        horizontal,
        extent: available * pair,
        ratio,
        min:
          capped && pair * available > 0
            ? Math.min(ratio, Math.max(limits.minRatio, 1 - caps[index + 1] / (pair * available)))
            : limits.minRatio,
        max:
          capped && pair * available > 0
            ? Math.max(ratio, Math.min(limits.maxRatio, caps[index] / (pair * available)))
            : limits.maxRatio,
        bounds: { ...box, [offset]: box[offset] + end + gap * index, [axis]: gap },
        bands() {
          if (binary || capped) return [];
          if (containsFolded.has(track.node) || containsFolded.has(tracks[index + 1].node)) return [];
          const across = horizontal ? 'column' : 'row';
          return planBoundarySegments(
            node,
            tracks,
            sizing.weights,
            index,
            trackSizes(track.node, across),
            trackSizes(tracks[index + 1].node, across),
            minimum,
            (entry, leading) =>
              planResizeEdge(
                entry,
                node.direction,
                leading,
                (child: SizedTrack, dir) => trackSizes(child.node, dir),
                minimum,
              ),
            gapSize,
          );
        },
        replacement(ratio) {
          if (binary) return { ...node, ratio };
          const weights = new Map(tracks.map((track, i) => [track.node, sizing.weights[i]]));
          weights.set(track.node, pair * ratio);
          weights.set(tracks[index + 1].node, pair * (1 - ratio));
          return updateSameDirectionRatios(node, node.direction, weights);
        },
      });
    }
  }
  measure(layout);
  place(layout, bounds, '');
  const visibleDividers = containsFolded.has(layout)
    ? reclaimFoldedSpace(groups, dividers, tabHeight + 2, gapSize)
    : dividers;
  return { groups, dividers: visibleDividers };
}

export function position(element: HTMLElement, bounds: Bounds) {
  element.style.left = bounds.x + 'px';
  element.style.top = bounds.y + 'px';
  element.style.width = Math.max(0, bounds.width) + 'px';
  element.style.height = Math.max(0, bounds.height) + 'px';
}
