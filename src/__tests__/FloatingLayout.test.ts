/** Checks that dropping or merging floating trees preserves tabs and selection and removes empty panes. */

import { describe, expect, it } from 'vitest';
import { collectDockTabIds, createDockLeaf, createDockRow, findDockLeaf } from '../DockTree';
import { deserializeDockLayout, serializeDockLayout } from '../DockSerialization';
import { WorkspaceEvents } from '../browser/events';
import { dockIntoFloat, returnFloatingLayout } from '../browser/floatingLayout';
import { clearPlacement, floatTree, groupFloating, identifyGroups, withoutPanel } from '../browser/layout';
import type { BrowserGroup, BrowserLayout } from '../browser/types';

const box = { x: 100, y: 80, width: 650, height: 400 };
function fixture() {
  const metadata = {
    tabConfigurations: { a: { period: 20 } },
    tabSymbols: { a: 'ES' },
    tabMarketSelections: { a: { symbol: 'ES', venue: 'CME' } },
    tabExpiries: { a: '2026-12' },
    tabModes: { a: 'chart' },
    tabNames: { a: 'Index' },
    tabLinkColors: { a: '#aa22ff' },
    tabDataGridStates: { a: { order: ['bid', 'ask'] } },
    tabData: { a: { zoom: 3 } },
    pinnedTabs: ['a'],
  };
  const source = createDockLeaf(['a', 'b'], 'a', metadata);
  const root: BrowserLayout = createDockRow(0.6, source, createDockLeaf(['c', 'd', 'e'], 'c'));
  let tree = groupFloating(root, ['c'], 'c', box);
  tree = dockIntoFloat(tree, createDockLeaf('a'), 'c', 'left');
  tree = dockIntoFloat(tree, createDockLeaf('b'), 'a', 'center');
  return { tree: identifyGroups(dockIntoFloat(tree, createDockLeaf('d'), 'c', 'bottom')), metadata };
}

describe('nested floating layouts', () => {
  it('round-trips Terminal records and selection through a side drop of a whole floating tree', () => {
    const { tree, metadata } = fixture();
    const snapshot = JSON.parse(serializeDockLayout(tree));
    const restored = identifyGroups(deserializeDockLayout(JSON.stringify(snapshot)));
    const arrangement = floatTree(findDockLeaf(restored, 'a')!, 'a');
    expect(findDockLeaf(arrangement, 'a')?.activeTab).toBe('b');
    const result = identifyGroups(returnFloatingLayout(restored, 'c', 'e', 'right'));
    expect(result.type === 'split' && result.second.type === 'split' && result.second.direction).toBe('row');
    const group = findDockLeaf(result, 'a')!;
    for (const [key, record] of Object.entries(metadata))
      expect(group[key as keyof BrowserGroup]).toEqual(record);
    expect(group.tabs).toEqual(['a', 'b']);
    expect(new Set(collectDockTabIds(result)).size).toBe(5);
  });
  it('merges a complete tree into another float and prunes empty panes when tabs leave', () => {
    const { tree } = fixture();
    const both = groupFloating(tree, ['e'], 'e', { ...box, x: 300 });
    const incoming = floatTree(findDockLeaf(both, 'c')!, 'c');
    let joined = identifyGroups(dockIntoFloat(both, incoming, 'e', 'bottom'));
    expect(collectDockTabIds(floatTree(findDockLeaf(joined, 'e')!, 'e'))).toEqual(['e', 'a', 'b', 'c', 'd']);
    joined = identifyGroups(withoutPanel(joined, 'a'));
    expect(joined.type === 'leaf' && joined.tabNames?.a).toBeUndefined();
    const source = findDockLeaf(joined, 'e')!;
    const key = source.floatingGroups!.e;
    const remaining = clearPlacement(source, 'b');
    expect(collectDockTabIds(remaining.floatingLayouts![key])).toEqual(['e', 'c', 'd']);
    expect(() =>
      identifyGroups({ ...remaining, floatingLayouts: { [key]: createDockLeaf('unknown') } }),
    ).toThrow();
  });
  it('emits panelMoved for an internal pane change even when window bounds and home order stay fixed', () => {
    const { tree } = fixture();
    const source = findDockLeaf(tree, 'c')!;
    const key = source.floatingGroups!.c;
    const original = source.floatingLayouts![key];
    if (original.type !== 'split') throw new Error('Expected a split window');
    const reordered = {
      ...source,
      floatingLayouts: { [key]: { ...original, first: original.second, second: original.first } },
    };
    const moved: string[] = [];
    const events = new WorkspaceEvents();
    events.on('panelMoved', ({ id }) => moved.push(id));
    events.changed(source, reordered);
    expect(moved.sort()).toEqual(['a', 'b', 'c', 'd']);
  });
  it('opens a saved tab-only float as a stack, then splits it using the existing panel IDs', () => {
    const leaf: BrowserGroup = {
      type: 'leaf',
      tabs: ['a', 'b'],
      activeTab: 'a',
      floatingGroups: { a: 'old', b: 'old' },
      floatingActive: { old: 'b' },
      floatingTabs: { a: box, b: box },
    };
    const old = identifyGroups(deserializeDockLayout(serializeDockLayout(leaf)));
    expect(floatTree(findDockLeaf(old, 'a')!, 'a')).toMatchObject({ type: 'leaf', activeTab: 'b' });
    const result = identifyGroups(dockIntoFloat(old, createDockLeaf('b'), 'a', 'top'));
    expect(floatTree(findDockLeaf(result, 'a')!, 'a')).toMatchObject({
      type: 'split',
      direction: 'column',
      first: { tabs: ['b'] },
      second: { tabs: ['a'] },
    });
  });
});
