/** Checks that split tracks preserves perpendicular groups, metadata and unaffected branch identities. */

import { describe, expect, it } from 'vitest';
import { createDockLeaf as leaf, createDockRow as row, createDockColumn as column } from '../DockTree';
import { collectSameDirectionTracks, updateSameDirectionRatios } from '../splitter/splitTracks';
import type { LayoutNode } from '../react/types';

describe('flat split tracks', () => {
  it('preserves perpendicular groups, metadata and unaffected branch identities', () => {
    const a = { ...leaf('a'), tabNames: { a: 'Custom' } }, b = leaf('b');
    const nested = column(0.3, leaf('c'), leaf('d'));
    const layout = row(0.5, row(0.5, a, b), nested);
    const tracks = collectSameDirectionTracks(layout, 'row');
    expect(tracks).toEqual([{ node: a, weight: 0.25 }, { node: b, weight: 0.25 }, { node: nested, weight: 0.5 }]);
    const result = updateSameDirectionRatios(layout, 'row', new Map([[a, 0.375], [b, 0.125], [nested, 0.5]]));
    expect(result).toMatchObject({ ratio: 0.5, first: { ratio: 0.75 } });
    if (result.type !== 'split' || result.first.type !== 'split') throw Error('Expected split');
    expect(result.second).toBe(nested); expect(result.first.first).toBe(a); expect(result.first.second).toBe(b);
    expect(layout.first.ratio).toBe(0.5);
  });

  it('returns the original tree for unchanged weights', () => {
    const layout = row(0.5, row(0.5, leaf('a'), leaf('b')), leaf('c'));
    const weights = new Map(collectSameDirectionTracks(layout, 'row').map(track => [track.node, track.weight]));
    expect(updateSameDirectionRatios(layout, 'row', weights)).toBe(layout);
  });

  it.each(['row', 'column'] as const)('preserves all other pane sizes when resizing two neighbors in a long %s chain', direction => {
    const split = direction === 'row' ? row : column;
    let layout: LayoutNode = leaf('0');
    for (let i = 1; i < 100; i++) layout = split(i / (i + 1), layout, leaf(String(i)));
    const tracks = collectSameDirectionTracks(layout, direction);
    const weights = new Map(tracks.map(track => [track.node, track.weight]));
    const pair = tracks[48].weight + tracks[49].weight;
    weights.set(tracks[48].node, pair * 0.7); weights.set(tracks[49].node, pair * 0.3);
    const result = collectSameDirectionTracks(updateSameDirectionRatios(layout, direction, weights), direction);
    expect(result).toHaveLength(100);
    result.forEach((track, index) => {
      expect(track.node).toBe(tracks[index].node);
      expect(track.weight).toBeCloseTo(weights.get(track.node)!, 12);
    });
  });

  it('falls back to equal shares when the weights do not cover every track', () => {
    const a = leaf('a'), b = leaf('b'), c = leaf('c');
    const layout = row(0.2, row(0.5, a, b), c);
    const result = updateSameDirectionRatios(layout, 'row', new Map([[a, 0.6], [c, 0.4]]));
    collectSameDirectionTracks(result, 'row').forEach(track => expect(track.weight).toBeCloseTo(1 / 3, 12));
    expect(result).toMatchObject({ ratio: 2 / 3, first: { ratio: 0.5 } });
  });
});
