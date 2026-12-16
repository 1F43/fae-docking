/** Provides minimum sizes for splitter. */

import { FOLDED_H, SPLITTER_THICKNESS } from './layoutConstants';
import type { DockMinimumSizeResolver, LayoutNode, LeafNode } from './types';

export interface MinimumSize { width: number; height: number; }
export type MinimumSizeMap = Pick<ReadonlyMap<LayoutNode, MinimumSize>, 'get'>;
const pixels = (value: number | undefined) => value !== undefined && Number.isFinite(value) ? Math.max(0, value) : 0;

/** All tabs contribute, so activating a hidden tab cannot invalidate its group. */
export function createMinimumSizeLookup(resolve: DockMinimumSizeResolver, folded: ReadonlySet<string>, isFixedLeaf?: (leaf: LeafNode) => boolean,
  tabSizes = new WeakMap<readonly string[], MinimumSize>()): MinimumSizeMap {
  type Summary = { size: MinimumSize; folded: boolean; leaves: number; collapsedWidth: number };
  const summaries = new WeakMap<LayoutNode, Summary>();
  const visit = (node: LayoutNode): Summary => {
    const cached = summaries.get(node);
    if (cached) return cached;
    const summary = measure(node);
    summaries.set(node, summary);
    return summary;
  };
  const measure = (node: LayoutNode): Summary => {
    if (node.type === 'leaf') {
      let size = tabSizes.get(node.tabs);
      if (!size) {
        size = { width: 0, height: 0 };
        for (const id of node.tabs) {
          const minimum = resolve(id);
          size.width = Math.max(size.width, pixels(minimum?.width));
          size.height = Math.max(size.height, pixels(minimum?.height));
        }
        tabSizes.set(node.tabs, size);
      }
      const isFolded = folded.has(node.tabs[0]);
      if (isFolded || isFixedLeaf?.(node)) size = { width: size.width, height: FOLDED_H };
      return { size, folded: isFolded, leaves: 1, collapsedWidth: size.width };
    }
    const first = visit(node.first), second = visit(node.second);
    const collapsed = (part: typeof first) => ({ width: part.collapsedWidth, height: part.leaves * FOLDED_H + (part.leaves - 1) * SPLITTER_THICKNESS });
    const fixedHeaderFirst = node.direction === 'column' && node.first.type === 'leaf' && isFixedLeaf?.(node.first)
      && !(node.second.type === 'leaf' && isFixedLeaf?.(node.second));
    // A folded column branch is rendered as a vertical stack of headers,
    // including branches whose saved tree still contains horizontal splits.
    const a = node.direction === 'column' && !fixedHeaderFirst && first.folded ? collapsed(first) : first.size;
    const b = node.direction === 'column' && !fixedHeaderFirst && second.folded ? collapsed(second) : second.size;
    const size = node.direction === 'row'
      ? { width: Math.min(Number.MAX_VALUE, a.width + b.width + SPLITTER_THICKNESS), height: Math.max(a.height, b.height) }
      : { width: Math.max(a.width, b.width), height: Math.min(Number.MAX_VALUE, a.height + b.height + SPLITTER_THICKNESS) };
    if (node.direction === 'column' && !fixedHeaderFirst && first.folded && second.folded) size.height += 60 + SPLITTER_THICKNESS;
    return { size, folded: first.folded && second.folded, leaves: first.leaves + second.leaves, collapsedWidth: Math.max(first.collapsedWidth, second.collapsedWidth) };
  };
  return { get: node => visit(node).size };
}

export function collectMinimumSizes(layout: LayoutNode, resolve: DockMinimumSizeResolver, folded: ReadonlySet<string>, isFixedLeaf?: (leaf: LeafNode) => boolean): ReadonlyMap<LayoutNode, MinimumSize> {
  const lookup = createMinimumSizeLookup(resolve, folded, isFixedLeaf);
  const sizes = new Map<LayoutNode, MinimumSize>();
  const collect = (node: LayoutNode) => {
    sizes.set(node, lookup.get(node)!);
    if (node.type === 'split') { collect(node.first); collect(node.second); }
  };
  collect(layout);
  return sizes;
}

/** Weighted allocation with lower bounds. Never changes the saved layout. */
export function allocateTrackSpace(weights: readonly number[], requestedMinimums: readonly number[], available: number) {
  const count = weights.length;
  const safeWeights = weights.map(weight => Math.max(Number.EPSILON, Number.isFinite(weight) ? weight : 0));
  const totalWeight = safeWeights.reduce((sum, weight) => sum + weight, 0);
  const normalized = safeWeights.map(weight => weight / totalWeight);
  if (!(available > 0) || !count) return { weights: normalized, minimums: weights.map(() => 0), compressed: false };
  // Reserve a pixel for unspecified tracks as well, so compression cannot
  // give all space to one constrained panel and hide its unconstrained peers.
  const minimums = requestedMinimums.map(minimum => Math.max(pixels(minimum), Math.min(1, available / count)));
  const maximum = Math.max(...minimums);
  const scaledTotal = minimums.reduce((sum, minimum) => sum + minimum / maximum, 0);
  const compressed = maximum > available / scaledTotal;
  if (compressed) {
    const relative = minimums.map(minimum => Math.max(Number.EPSILON, (minimum / maximum) / scaledTotal));
    const total = relative.reduce((sum, weight) => sum + weight, 0);
    const compressedWeights = relative.map(weight => weight / total);
    return { weights: compressedWeights, minimums: compressedWeights.map(weight => weight * available), compressed: true };
  }
  const sizes = normalized.map(weight => weight * available);
  if (sizes.every((size, index) => size >= minimums[index])) return { weights: normalized, minimums, compressed: false };
  // Fix the most constrained tracks first, then distribute the remainder by
  // saved weight. Sorting avoids a repeated full-array scan for every bound.
  const order = normalized.map((_, index) => index).sort((a, b) => minimums[b] / normalized[b] - minimums[a] / normalized[a]);
  let budget = available, remainingWeight = 1, index = 0;
  for (; index < count; index++) {
    const track = order[index];
    if (budget * normalized[track] / remainingWeight >= minimums[track]) break;
    sizes[track] = minimums[track]; budget -= minimums[track]; remainingWeight -= normalized[track];
  }
  for (; index < count; index++) { const track = order[index]; sizes[track] = budget * normalized[track] / remainingWeight; }
  return { weights: sizes.map(size => size / available), minimums, compressed: false };
}

export function adjacentRatioBounds(weights: readonly number[], minimums: readonly number[], available: number, index: number) {
  const pair = (weights[index] + weights[index + 1]) * available;
  if (!(pair > 0)) return { minRatio: 0.05, maxRatio: 0.95 };
  const lower = minimums[index] / pair, upper = 1 - minimums[index + 1] / pair;
  // Pixel bounds take priority when the old symmetric 5% floor cannot fit.
  const minRatio = Math.max(0.05, lower), maxRatio = Math.min(0.95, upper);
  if (minRatio <= maxRatio) return { minRatio, maxRatio };
  return { minRatio: lower, maxRatio: Math.max(lower, upper) };
}
