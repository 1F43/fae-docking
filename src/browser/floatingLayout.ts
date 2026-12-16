/** Updates floating dock trees when panes are detached, merged, or dropped. */

import {
  collectDockTabIds,
  findDockLeaf,
  removeDockTab,
  updateDockLeaf,
  type DockDropSide,
} from '../DockTree';
import {
  clearPlacement,
  floatTree,
  groupFloating,
  mergeTabRecords,
  selectMetadata,
  transferPanel,
  withoutPanel,
} from './layout';
import type { BrowserGroup, BrowserLayout, DockEdge, FloatingLayout } from './types';

function graft(
  target: BrowserGroup,
  incoming: BrowserLayout,
  side: DockDropSide,
  before?: string,
): BrowserLayout {
  if (side === 'center') {
    let first = incoming;
    while (first.type === 'split') first = first.first;
    return updateDockLeaf(incoming, first.activeTab, (pane) => {
      const tabs = [...target.tabs];
      const at = before ? tabs.indexOf(before) : -1;
      tabs.splice(at < 0 ? tabs.length : at, 0, ...pane.tabs);
      return {
        ...target,
        ...mergeTabRecords(target, pane),
        tabs,
        activeTab: pane.activeTab,
        pinnedTabs: [...(target.pinnedTabs ?? []), ...(pane.pinnedTabs ?? [])],
      };
    });
  }
  const leading = side === 'left' || side === 'top';
  return {
    type: 'split',
    direction: side === 'left' || side === 'right' ? 'row' : 'column',
    ratio: 0.5,
    first: leading ? incoming : target,
    second: leading ? target : incoming,
  };
}

export function dockIntoFloat(
  layout: BrowserLayout,
  incoming: FloatingLayout,
  target: string,
  side: DockDropSide,
  before?: string,
) {
  const dest = findDockLeaf(layout, target)!;
  const ids = collectDockTabIds(incoming);
  if (ids.includes(target)) return layout;
  let windowTree = floatTree(dest, target);
  let next = layout;
  for (const id of ids) {
    windowTree = removeDockTab(windowTree, id)[0] ?? windowTree;
    next = updateDockLeaf(next, id, (g) => clearPlacement(g, id));
    next = transferPanel(next, id, target, 'center', before);
  }
  const tree = updateDockLeaf(windowTree, target, (leaf) => graft(leaf, incoming, side, before));
  next = groupFloating(next, collectDockTabIds(tree), target, dest.floatingTabs![target]);
  return updateDockLeaf(next, target, (g) => ({
    ...g,
    floatingLayouts: { ...g.floatingLayouts, [g.floatingGroups![target]]: tree },
    floatingActive: {
      ...g.floatingActive,
      [g.floatingGroups![target]]: findDockLeaf(tree, ids[0])!.activeTab,
    },
  }));
}

function withPanelData(tree: FloatingLayout, source: BrowserGroup): BrowserLayout {
  if (tree.type === 'split')
    return { ...tree, first: withPanelData(tree.first, source), second: withPanelData(tree.second, source) };
  return { ...tree, ...selectMetadata(tree.tabs.reduce(clearPlacement, source), tree.tabs) };
}

export function returnFloatingLayout(
  layout: BrowserLayout,
  id: string,
  target?: string,
  side: DockDropSide = 'center',
  edge?: DockEdge,
): BrowserLayout {
  const source = findDockLeaf(layout, id)!;
  const tree = withPanelData(floatTree(source, id), source);
  const ids = collectDockTabIds(tree);
  if (target && ids.includes(target)) return layout;
  if (target || edge) {
    const remaining = ids.reduce(withoutPanel, layout);
    if (edge)
      return remaining.type === 'leaf' && !remaining.tabs.length ? tree : graftAtRoot(remaining, tree, edge);
    return updateDockLeaf(remaining, target!, (leaf) => graft(leaf, tree, side));
  }
  return updateDockLeaf(layout, id, (home) => {
    const rest = ids.reduce(withoutPanel, home as BrowserLayout);
    if (rest.type === 'leaf' && rest.tabs.length) return graft(rest, tree, 'center');
    let first = tree;
    while (first.type === 'split') first = first.first;
    return updateDockLeaf(tree, first.activeTab, (pane) => ({
      ...pane,
      groupId: home.groupId,
      locked: home.locked,
      constraints: home.constraints,
      dockEdge: home.dockEdge,
      folded: home.folded,
    }));
  });
}

function graftAtRoot(root: BrowserLayout, incoming: BrowserLayout, edge: DockEdge): BrowserLayout {
  const leading = edge === 'left' || edge === 'top';
  return {
    type: 'split',
    direction: edge === 'left' || edge === 'right' ? 'row' : 'column',
    ratio: leading ? 0.3 : 0.7,
    first: leading ? incoming : root,
    second: leading ? root : incoming,
  };
}
