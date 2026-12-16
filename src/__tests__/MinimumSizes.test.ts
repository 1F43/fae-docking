/** Checks that minimum sizes combines parallel sizes and perpendicular maxima, including hidden tabs and separators. */

import { describe, expect, it } from 'vitest';
import { createDockLeaf as leaf, createDockRow as row, createDockColumn as column } from '../DockTree';
import { adjacentRatioBounds, allocateTrackSpace, collectMinimumSizes } from '../splitter/minimumSizes';
import { FOLDED_H } from '../splitter/layoutConstants';

describe('nested panel minimums', () => {
  it('combines parallel sizes and perpendicular maxima, including hidden tabs and separators', () => {
    const editor = leaf(['editor', 'hidden']), inspector = leaf('inspector'), log = leaf('log');
    const stack = column(0.5, inspector, log), layout = row(0.5, editor, stack);
    const requirements = { editor: { width: 100, height: 150 }, hidden: { width: 250, height: 180 }, inspector: { width: 200, height: 80 }, log: { width: 150, height: 90 } };
    const sizes = collectMinimumSizes(layout, id => requirements[id as keyof typeof requirements], new Set());
    expect(sizes.get(editor)).toEqual({ width: 250, height: 180 });
    expect(sizes.get(stack)).toEqual({ width: 200, height: 174 });
    expect(sizes.get(layout)).toEqual({ width: 454, height: 180 });
  });

  it('releases content height constraints when folded or fixed and rejects invalid values', () => {
    const fixed = leaf('ribbon'), folded = leaf('folded');
    const layout = column(0.5, fixed, folded);
    const sizes = collectMinimumSizes(layout, id => ({ width: id === 'ribbon' ? Infinity : -10, height: 400 }), new Set(['folded']), node => node === fixed);
    expect(sizes.get(fixed)).toEqual({ width: 0, height: FOLDED_H });
    expect(sizes.get(folded)).toEqual({ width: 0, height: FOLDED_H });
    expect(sizes.get(layout)?.height).toBe(FOLDED_H * 2 + 4);
    const bothFolded = collectMinimumSizes(layout, () => ({ height: 400 }), new Set(['ribbon', 'folded']), node => node === fixed);
    expect(bothFolded.get(layout)?.height).toBe(FOLDED_H * 2 + 4);
  });

  it('measures fully folded branches as stacked headers rather than their saved horizontal tree', () => {
    const a = leaf('a'), b = leaf('b'), c = leaf('c');
    const layout = column(0.5, row(0.5, a, b), c);
    const sizes = collectMinimumSizes(layout, () => ({ width: 100, height: 200 }), new Set(['a', 'b']));
    expect(sizes.get(layout)).toEqual({ width: 100, height: FOLDED_H * 2 + 200 + 8 });
  });
});

describe('constrained track allocation', () => {
  it('satisfies lower bounds while retaining the relative weights of unconstrained siblings', () => {
    const saved = [0.1, 0.5, 0.4];
    const result = allocateTrackSpace(saved, [200, 100, 100], 1000);
    expect(result.weights[0]).toBeCloseTo(0.2);
    expect(result.weights[1] / result.weights[2]).toBeCloseTo(5 / 4);
    expect(result.weights.reduce((a, b) => a + b)).toBeCloseTo(1);
    expect(result.compressed).toBe(false); expect(saved).toEqual([0.1, 0.5, 0.4]);
  });

  it('compresses proportional minimums when they cannot fit and restores saved proportions as space returns', () => {
    const weights = [0.5, 0.5], minima = [200, 100];
    const small = allocateTrackSpace(weights, minima, 150);
    expect(small.compressed).toBe(true); expect(small.minimums).toEqual([100, 50]);
    expect(small.weights).toEqual([2 / 3, 1 / 3]);
    const bounds = adjacentRatioBounds(small.weights, small.minimums, 150, 0);
    expect(bounds.minRatio).toBeCloseTo(bounds.maxRatio);
    expect(allocateTrackSpace(weights, minima, 600).weights).toEqual(weights);
  });

  it('does not starve unconstrained siblings or generate invalid weights for a hidden viewport', () => {
    const compressed = allocateTrackSpace([0.5, 0.5], [500, 0], 200);
    expect(compressed.weights.every(weight => weight > 0 && Number.isFinite(weight))).toBe(true);
    expect(compressed.weights.reduce((a, b) => a + b)).toBeCloseTo(1);
    expect(allocateTrackSpace([0.5, 0.5], [500, 200], 0).weights).toEqual([0.5, 0.5]);
  });

  it('uses asymmetric pixel bounds and allows them to take precedence over the percentage floor', () => {
    expect(adjacentRatioBounds([0.6, 0.4], [300, 100], 600, 0)).toEqual({ minRatio: 0.5, maxRatio: 1 - 1 / 6 });
    const bounds = adjacentRatioBounds([0.98, 0.02], [970, 10], 1000, 0);
    expect(bounds.minRatio).toBe(0.97); expect(bounds.maxRatio).toBe(0.99);
  });

  it('keeps finite positive weights for extreme inputs and satisfies feasible lower bounds', () => {
    const extreme = allocateTrackSpace([Number.MIN_VALUE, 1], [Number.MAX_VALUE, 0], 100);
    expect(extreme.weights.every(weight => Number.isFinite(weight) && weight > 0 && weight < 1)).toBe(true);
    for (const available of [1, 10, 100, 1000, 10000]) {
      const result = allocateTrackSpace([0.01, 0.09, 0.3, 0.6], [130, 200, 40, 90], available);
      expect(result.weights.reduce((a, b) => a + b)).toBeCloseTo(1, 10);
      result.weights.forEach((weight, index) => expect(weight * available + 1e-8).toBeGreaterThanOrEqual(result.minimums[index]));
    }
  });
});
