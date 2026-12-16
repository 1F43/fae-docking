/** Checks that workspace data carries existing per-tab fields through a whole-group merge and removes closed entries. */

import { describe, expect, it } from 'vitest';
import { createDockLeaf, createDockRow, findDockLeaf } from '../DockTree';
import { deserializeDockLayout, serializeDockLayout } from '../DockSerialization';
import { createDockTranslator } from '../browser/localization';
import {
  adoptFixedBarPanels,
  identifyGroups,
  groupFloating,
  floatingActive,
  floatingMembers,
  transferGroup,
  withoutPanel,
} from '../browser/layout';
import type { BrowserLayout, DockGroupData } from '../browser/types';

describe('workspace snapshots', () => {
  it('carries existing per-tab fields through a whole-group merge and removes closed entries', () => {
    const leaf = createDockLeaf<string, DockGroupData & { tabSymbols: Record<string, string> }>;
    const layout = createDockRow(
      0.5,
      leaf(['chart', 'orders'], 'orders', {
        tabSymbols: { chart: 'ES', orders: 'NQ' },
        tabData: { chart: { zoom: 4 } },
      }),
      leaf('news', 'news', { tabSymbols: { news: 'RTY' } }),
    );
    const merged = transferGroup(layout, 'orders', 'news', 'center');
    const next = deserializeDockLayout<DockGroupData & { tabSymbols: Record<string, string> }>(
      serializeDockLayout(withoutPanel(merged, 'orders')),
    );
    const group = findDockLeaf(next, 'news')!;
    expect(group.tabSymbols).toEqual({ chart: 'ES', news: 'RTY' });
    expect(group.tabData).toEqual({ chart: { zoom: 4 } });
  });
  it('imports a ribbon in a saved split, preserving per-instance fields and a previously absent bar', () => {
    const layout = createDockRow(0.1, createDockLeaf('ribbon', 'ribbon', {
      tabConfigurations: { ribbon: { markets: ['ES', 'NQ'] } },
    }), createDockLeaf('chart'));
    const next = adoptFixedBarPanels(layout, ['ribbon', 'status']);
    expect(next).toMatchObject({
      type: 'leaf', tabs: ['chart'],
      fixedBarState: {
        ribbon: { hidden: false, metadata: { tabConfigurations: { markets: ['ES', 'NQ'] } } },
        status: { hidden: true },
      },
    });
    expect(identifyGroups(deserializeDockLayout(serializeDockLayout(next))).fixedBarState).toEqual(next.fixedBarState);
    expect(adoptFixedBarPanels(next, ['ribbon', 'status'])).toEqual(next);
    expect(layout.first).toMatchObject({ tabs: ['ribbon'] });
    expect(() => identifyGroups({ ...next, fixedBarState: { ribbon: { hidden: 'true' as unknown as boolean } } })).toThrow();
  });

  it('keeps independent floating stacks in the same home group', () => {
    const rect = { x: 10, y: 20, width: 300, height: 200 };
    const first = groupFloating(createDockLeaf(['a', 'b', 'c', 'd']), ['a', 'b'], 'a', rect);
    const next = groupFloating(first, ['c', 'd'], 'c', { ...rect, x: 400 });
    const restored: BrowserLayout = deserializeDockLayout(serializeDockLayout(next));
    const group = findDockLeaf(restored, 'b')!;
    expect(floatingMembers(group, 'a')).toEqual(['a', 'b']);
    expect(floatingMembers(group, 'c')).toEqual(['c', 'd']);
    expect(floatingActive(group, 'b')).toBe('a');
    expect(floatingActive(findDockLeaf(withoutPanel(restored, 'a'), 'b')!, 'b')).toBe('b');
  });
});

describe('workspace translations', () => {
  it.each([
    ['en-US', 'Add tab'],
    ['fr_CA', 'Ajouter un onglet'],
    ['de-AT', 'Tab hinzufügen'],
    ['es-MX', 'Añadir pestaña'],
    ['zh-Hant', '添加标签'],
    ['invalid_locale_???', 'Add tab'],
  ])('resolves %s', (locale, label) => expect(createDockTranslator(locale)('Add tab')).toBe(label));
  it('supports message overrides and leaves unbound parameters intact', () => {
    const translate = createDockTranslator('de', { 'Add tab': '{name} – {type}' });
    expect(translate('Add tab', { name: 'Chart' })).toBe('Chart – {type}');
    expect(translate('My command')).toBe('My command');
  });
});
