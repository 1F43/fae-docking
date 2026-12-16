/** Verifies dock tree ownership, identity preservation, and layout snapshot contracts. */

import { describe, expect, it } from 'vitest';
import { addDockTab, createDockLeaf as leaf, createDockRow as row, dedupeDockTabIds, fillEmptyDockLeaf, insertDockLeaf } from '../DockTree';
import { DOCK_SNAPSHOT_VERSION, deserializeDockLayout, serializeDockLayout, validateDockLayout, type DockLayoutMigration } from '../DockSerialization';
describe('tree and persistence contracts', () => {
  it('owns tab arrays and preserves unaffected branches and no-op roots', () => {
    const input = ['a']; const a = leaf(input); input.push('external'); expect(a.tabs).toEqual(['a']);
    const untouched = row(0.5, leaf('c'), leaf('d')), tree = row(0.5, a, untouched);
    const next = addDockTab(tree, 'a', 'b');
    expect(next.type === 'split' && next.second).toBe(untouched);
    expect(insertDockLeaf(tree, 'missing', leaf('x'), 'left')).toBe(tree);
    expect(addDockTab(tree, 'missing', 'x')).toBe(tree);
    expect(addDockTab(tree, 'a', 'a')).toBe(tree);
    expect(fillEmptyDockLeaf(tree, 'x')).toBe(tree);
  });
  it('round-trips metadata and rejects invalid or excessive persisted trees', () => {
    const tree = row(0.4, leaf('a', 'a', { tabNames: { a: 'Title' } }), leaf('b'));
    expect(deserializeDockLayout(serializeDockLayout(tree))).toEqual(tree);
    expect(() => row(2, leaf('a'), leaf('b'))).toThrow();
    expect(() => validateDockLayout(row(0.5, leaf('a'), leaf('a')))).toThrow(/unique/);
    expect(() => deserializeDockLayout('{"version":2}')).toThrow(/version/);
    expect(() => validateDockLayout({ type: 'leaf', tabs: [], activeTab: 'a' })).toThrow();
    const cyclic: any = { type: 'split', direction: 'row', ratio: 0.5, first: leaf('a') }; cyclic.second = cyclic;
    expect(() => validateDockLayout(cyclic)).toThrow(/cyclic/);
  });
  it('rejects sparse group membership and non-string header positions', () => {
    const tree = leaf('a');
    expect(() => validateDockLayout({ ...tree, headerPosition: ['top'] })).toThrow(/header position/);
    const group = { id: 'group', label: 'Group', tabs: Array<string>(1) };
    expect(() => validateDockLayout({ ...tree, tabGroups: [group] })).toThrow(/tab group/);
  });
  it('migrates older snapshot versions only through a supplied migration and validates the result', () => {
    const legacy = JSON.stringify({ version: 0, layout: { type: 'leaf', panels: ['a'] } });
    const migrate: DockLayoutMigration = (layout, fromVersion) => fromVersion === 0 && layout && typeof layout === 'object'
      ? leaf((layout as { panels: string[] }).panels) : layout;
    expect(() => deserializeDockLayout(legacy)).toThrow(/version/);
    expect(deserializeDockLayout(legacy, { migrate })).toEqual(leaf('a'));
    expect(() => deserializeDockLayout(legacy, { migrate: () => ({ type: 'leaf' }) })).toThrow();
    expect(() => deserializeDockLayout(JSON.stringify({ version: DOCK_SNAPSHOT_VERSION + 1, layout: leaf('a') }), { migrate })).toThrow(/version/);
    expect(() => deserializeDockLayout(serializeDockLayout(leaf('a')), { maxCharacters: 4 })).toThrow(/size/);
  });
  it('treats an unversioned snapshot as version 0 for migration', () => {
    const migrate: DockLayoutMigration = (layout, fromVersion) => fromVersion === 0 && layout && typeof layout === 'object'
      ? leaf((layout as { panels: string[] }).panels) : layout;
    expect(deserializeDockLayout(JSON.stringify({ layout: { panels: ['a'] } }), { migrate })).toEqual(leaf('a'));
    expect(deserializeDockLayout(JSON.stringify({ panels: ['b'] }), { migrate })).toEqual(leaf('b'));
    expect(() => deserializeDockLayout(JSON.stringify({ layout: leaf('a') }))).toThrow(/version/);
  });
  it('repairs duplicate tab IDs by keeping the first occurrence', () => {
    const unique = row(0.5, leaf('a'), leaf('b'));
    expect(dedupeDockTabIds(unique)).toBe(unique);
    const repaired = dedupeDockTabIds(row(0.5, leaf(['a', 'b'], 'b'), row(0.5, leaf('b'), leaf(['a', 'c'], 'a'))));
    expect(repaired).toEqual(row(0.5, leaf(['a', 'b'], 'b'), leaf(['c'])));
    expect(() => validateDockLayout(repaired)).not.toThrow();
  });
});
