/** Checks that dock tree remains framework and application independent. */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  addDockTab,
  collectDockTabIds,
  createDockLeaf,
  createDockRow,
  insertDockLeaf,
  removeDockTab,
} from '../DockTree';

interface TestMetadata {
  labels: Record<string, string>;
}

describe('DockTree', () => {
  it('remains framework and application independent', () => {
    const source = readFileSync(resolve(import.meta.dirname, '../model/tree.ts'), 'utf8');
    expect(source).not.toMatch(/from ['"]react|web-terminal|provider|panel|market/i);
  });

  it('preserves host metadata while editing the tree', () => {
    const first = createDockLeaf<string, TestMetadata>('one', undefined, { labels: { one: 'One' } });
    const second = createDockLeaf<string, TestMetadata>('two', undefined, { labels: { two: 'Two' } });
    const root = createDockRow(0.4, first, second);
    const withTab = addDockTab(root, 'one', 'three', (leaf) => ({
      labels: { ...leaf.labels, three: 'Three' },
    }));
    const [withoutTwo] = removeDockTab(withTab, 'two');

    expect(withoutTwo && collectDockTabIds(withoutTwo)).toEqual(['one', 'three']);
    expect(withoutTwo).toMatchObject({ labels: { one: 'One', three: 'Three' } });
  });

  it('inserts a leaf on the requested side', () => {
    const root = createDockLeaf('one');
    const next = insertDockLeaf(root, 'one', createDockLeaf('two'), 'left');

    expect(next).toMatchObject({
      type: 'split',
      direction: 'row',
      first: { tabs: ['two'] },
      second: { tabs: ['one'] },
    });
  });
});
