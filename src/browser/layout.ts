/** Resolves dock placement, nearest split edges, and the active tab in floating groups. */

import { validateDockLayout } from '../DockSerialization';
import type { DockDropSide } from '../DockTree';
import {
	collectDockTabIds,
	createDockLeaf,
	findDockLeaf,
	insertDockLeaf,
	removeDockLeaf,
	removeDockTab,
	updateDockLeaf,
} from '../DockTree';
import { dockedGroup,groupRailEdge,groupsOf,railEdge } from './layoutGroups';
import type {
	BrowserGroup,
	BrowserLayout,
	DockEdge,
	DockFloatBounds,
	DockPanelOptions,
	FloatingLayout,
} from './types';
export { dockEdges,dockedGroup,groupRailEdge,groupsOf,railEdge } from './layoutGroups';
export { identifyGroups } from './normalizeLayout';

export function nearestSplitEdge(layout: BrowserLayout, id: string): DockEdge {
  let node = layout;
  let edge: DockEdge = 'left';
  while (node.type === 'split') {
    const leading = !!findDockLeaf(node.first, id);
    edge = node.direction === 'row' ? (leading ? 'left' : 'right') : leading ? 'top' : 'bottom';
    node = leading ? node.first : node.second;
  }
  return node.dockEdge ?? edge;
}

export function clearPlacement(group: BrowserGroup, id: string): BrowserGroup {
  const floatingTabs = { ...group.floatingTabs },
    edgeTabs = { ...group.edgeTabs };
  const floatingGroups = { ...group.floatingGroups };
  const key = floatingGroups[id];
  const floatingActive = { ...group.floatingActive };
  delete floatingGroups[id];
  if (key && floatingActive[key] === id) {
    const next = group.tabs.find((tab) => floatingGroups[tab] === key);
    if (next) floatingActive[key] = next;
    else delete floatingActive[key];
  }
  let floatingLayouts = group.floatingLayouts;
  if (key && floatingLayouts?.[key]) {
    floatingLayouts = { ...floatingLayouts };
    const [tree] = removeDockTab(floatingLayouts[key], id);
    if (tree) floatingLayouts[key] = tree;
    else delete floatingLayouts[key];
  }
  delete floatingTabs[id];
  delete edgeTabs[id];
  const autoHideTabs = { ...group.autoHideTabs };
  delete autoHideTabs[id];
  return { ...group, floatingTabs, floatingGroups, floatingActive, floatingLayouts, edgeTabs, autoHideTabs };
}

export function floatingMembers(group: BrowserGroup, id: string) {
  const key = group.floatingGroups?.[id];
  if (typeof key !== 'string') return [id];
  const tree = group.floatingLayouts?.[key];
  if (tree?.type === 'leaf') return tree.tabs;
  const members = group.tabs.filter(tab => group.floatingGroups?.[tab] === key);
  return members.length ? members : [id];
}

export function floatingActive(group: BrowserGroup, id: string) {
  const key = group.floatingGroups?.[id];
  if (typeof key !== 'string') return id;
  const pane = group.floatingLayouts?.[key];
  if (pane) return findDockLeaf(pane, id)?.activeTab ?? id;
  const active = group.floatingActive?.[key];
  return active && group.floatingGroups?.[active] === key ? active : floatingMembers(group, id)[0];
}

export function floatTree(group: BrowserGroup, id: string): FloatingLayout {
  return (
    group.floatingLayouts?.[group.floatingGroups?.[id] ?? ''] ??
    createDockLeaf(floatingMembers(group, id), floatingActive(group, id))
  );
}

export function groupFloating(layout: BrowserLayout, ids: string[], anchor: string, bounds: DockFloatBounds) {
  const first = findDockLeaf(layout, anchor);
  if (!first || !ids.length) return layout;
  const used = new Set(Object.values(first.floatingGroups ?? {}));
  let key = first.floatingGroups?.[anchor];
  if (!key) {
    let index = 1;
    while (used.has('float-' + index)) index++;
    key = 'float-' + index;
  }
  const groupKey = key;
  return updateDockLeaf(layout, anchor, (group) => {
    const floatingGroups = { ...group.floatingGroups };
    const floatingTabs = { ...group.floatingTabs };
    const autoHideTabs = { ...group.autoHideTabs };
    const edgeTabs = { ...group.edgeTabs };
    for (const id of ids) {
      floatingGroups[id] = groupKey;
      floatingTabs[id] = { ...bounds };
      delete autoHideTabs[id];
      delete edgeTabs[id];
    }
    return {
      ...group,
      floatingGroups,
      floatingTabs,
      autoHideTabs,
      edgeTabs,
      floatingActive: {
        ...group.floatingActive,
        [groupKey]: ids.includes(group.activeTab) ? group.activeTab : anchor,
      },
    };
  });
}

export function placeFloatingPanel(
  layout: BrowserLayout,
  id: string,
  bounds: DockFloatBounds,
  wholeGroup = false,
): BrowserLayout {
  if (wholeGroup) {
    layout = gatherRailGroup(layout, id);
    const source = findDockLeaf(layout, id);
    if (!source) return layout;
    const members = groupMembers(source, id);
    if (members.length > 1) return groupFloating(layout, members, id, bounds);
  }
  return updateDockLeaf(layout, id, (group) => ({
    ...clearPlacement(group, id),
    floatingTabs: { ...group.floatingTabs, [id]: { ...bounds } },
  }));
}

function splitAtEdge(remaining: BrowserLayout, pane: BrowserLayout, edge: DockEdge): BrowserLayout {
  if (remaining.type === 'leaf' && !remaining.tabs.length) return pane;
  const leading = edge === 'left' || edge === 'top';
  return {
    type: 'split',
    direction: edge === 'left' || edge === 'right' ? 'row' : 'column',
    ratio: leading ? 0.3 : 0.7,
    first: leading ? pane : remaining,
    second: leading ? remaining : pane,
  };
}
export function placeGroupAtEdge(root: BrowserLayout, id: string, edge: DockEdge): BrowserLayout {
  const picked = takeGroup(root, id);
  if (!picked) return root;
  const { remaining, group } = picked;
  const placed = { ...group.tabs.reduce(clearPlacement, group), dockEdge: edge };
  return remaining ? splitAtEdge(remaining, placed, edge) : placed;
}

export function placeAtEdge(root: BrowserLayout, id: string, edge: DockEdge): BrowserLayout {
  const source = findDockLeaf(root, id);
  if (!source) return root;
  const pane = { ...createDockLeaf(id), ...selectMetadata(clearPlacement(source, id), [id]), dockEdge: edge };
  return splitAtEdge(withoutPanel(root, id), pane, edge);
}

export function railMembers(layout: BrowserLayout, edge: DockEdge) {
  return groupsOf(layout).flatMap((group) => group.tabs.filter((id) => railEdge(group, id) === edge));
}

// Keep each panel's home split until a command moves the entire rail as a unit.
export function gatherRailGroup(layout: BrowserLayout, id: string): BrowserLayout {
  const source = findDockLeaf(layout, id);
  const edge = source && railEdge(source, id);
  if (!source || !edge) return layout;
  const members = railMembers(layout, edge);
  if (members.every(tab => source.tabs.includes(tab) && groupRailEdge(source, tab) === edge)) return layout;
  const anchor = members[0];
  const home = findDockLeaf(layout, anchor)!;
  let next = layout;
  if (!groupRailEdge(home, anchor)) {
    next = updateDockLeaf(placeAtEdge(layout, anchor, edge), anchor, (group) => ({
      ...group,
      autoHideTabs: { [anchor]: edge },
    }));
  }
  for (const member of members.slice(1)) {
    next = joinRailTab(next, member, anchor, edge);
  }
  return next;
}

function tabRecords(group: Partial<BrowserGroup>): [string, Record<string, unknown>][] {
  return Object.entries(group).filter((entry): entry is [string, Record<string, unknown>] => {
    const [key, value] = entry;
    return /^tab[A-Z]/.test(key) && !!value && typeof value === 'object' && !Array.isArray(value);
  });
}

export function mergeTabRecords(destination: BrowserGroup, source: Partial<BrowserGroup>) {
  const records = new Map(tabRecords(destination));
  for (const [key, values] of tabRecords(source)) records.set(key, { ...records.get(key), ...values });
  return Object.fromEntries(records);
}

export function selectMetadata(group: BrowserGroup, ids: string[]) {
  const records = Object.fromEntries(
    tabRecords(group).map(([key, values]) => [
      key,
      Object.fromEntries(
        ids.filter((id) => Object.prototype.hasOwnProperty.call(values, id)).map((id) => [id, values[id]]),
      ),
    ]),
  );
  return {
    ...records,
    floatingLayouts:
      group.floatingLayouts &&
      Object.fromEntries(
        Object.entries(group.floatingLayouts).filter(([, tree]) =>
          collectDockTabIds(tree).every((id) => ids.includes(id)),
        ),
      ),
    floatingGroups:
      group.floatingGroups &&
      Object.fromEntries(
        ids
          .filter((id) => Object.prototype.hasOwnProperty.call(group.floatingGroups!, id))
          .map((id) => [id, group.floatingGroups![id]]),
      ),
    autoHideTabs:
      group.autoHideTabs &&
      Object.fromEntries(Object.entries(group.autoHideTabs).filter(([id]) => ids.includes(id))),
    edgeTabs:
      group.edgeTabs && Object.fromEntries(Object.entries(group.edgeTabs).filter(([id]) => ids.includes(id))),
    floatingTabs:
      group.floatingTabs &&
      Object.fromEntries(Object.entries(group.floatingTabs).filter(([id]) => ids.includes(id))),

    tabGroups: group.tabGroups?.map(set => ({ ...set, tabs: set.tabs.filter(id => ids.includes(id)) })).filter(set => set.tabs.length),
    pinnedTabs: group.pinnedTabs?.filter((id) => ids.includes(id)),
  };
}

export function withoutPanel(root: BrowserLayout, id: string): BrowserLayout {
  const source = findDockLeaf(root, id);
  if (!source) return root;
  const clean = source.floatingLayouts ? updateDockLeaf(root, id, (g) => clearPlacement(g, id)) : root;
  const [next] = removeDockTab(clean, id);
  if (!next) return { ...createDockLeaf([]), groupId: source.groupId };
  const survivor = source.tabs.find((tab) => tab !== id);
  return survivor
    ? updateDockLeaf(next, survivor, (leaf) => ({ ...leaf, ...selectMetadata(leaf, leaf.tabs) }))
    : next;
}

/** Import saved layouts in which a fixed bar occupied a regular panel slot. */
export function adoptFixedBarPanels(layout: BrowserLayout, ids: readonly string[]): BrowserLayout {
  validateDockLayout(layout);
  let next = layout;
  const states = { ...layout.fixedBarState };
  for (const id of ids) {
    const group = findDockLeaf(next, id);
    if (!group) {
      states[id] ??= { hidden: true };
      continue;
    }
    const metadata = Object.fromEntries(tabRecords(group)
      .filter(([, values]) => Object.prototype.hasOwnProperty.call(values, id)).map(([field, values]) => [field, values[id]]));
    states[id] = { ...states[id], hidden: false, folded: !!group.folded, metadata };
    next = withoutPanel(next, id);
  }
  return { ...next, ...(layout.flyoutSizes && { flyoutSizes: layout.flyoutSizes }), fixedBarState: states };
}

export function transferPanel(
  root: BrowserLayout,
  id: string,
  target: string,
  side: DockDropSide,
  before?: string,
): BrowserLayout {
  const source = findDockLeaf(root, id),
    destination = findDockLeaf(root, target);
  if (!source || !destination || (source === destination && source.tabs.length === 1)) return root;
  if (source === destination && side === 'center') {
    if (before === id) return root;
    return updateDockLeaf(root, id, (leaf) => {
      const tabs = leaf.tabs.filter((other) => other !== id);
      const index = before ? tabs.indexOf(before) : -1;
      tabs.splice(index < 0 ? tabs.length : index, 0, id);
      return { ...leaf, activeTab: id, tabs };
    });
  }
  const remaining = withoutPanel(root, id);
  const anchor = destination.tabs.find((tab) => tab !== id) ?? '';
  const moved = { ...createDockLeaf(id), ...selectMetadata(source, [id]) };
  if (side !== 'center') return insertDockLeaf(remaining, anchor, moved, side);
  return updateDockLeaf(remaining, anchor, (leaf) => {
    const tabs = [...leaf.tabs],
      index = before ? tabs.indexOf(before) : -1;
    tabs.splice(index < 0 ? tabs.length : index, 0, id);
    return {
      ...leaf,
      tabs,
      activeTab: id,
      floatingTabs: { ...leaf.floatingTabs, ...moved.floatingTabs },
      ...mergeTabRecords(leaf, moved),
      pinnedTabs: [...(leaf.pinnedTabs ?? []), ...(moved.pinnedTabs ?? [])],
    };
  });
}

export function transferGroup(
  root: BrowserLayout,
  id: string,
  target: string,
  side: DockDropSide,
): BrowserLayout {
  const picked = takeGroup(root, id);
  if (!picked?.remaining || !findDockLeaf(picked.remaining, target)) return root;
  const { remaining, group: source } = picked;
  if (side !== 'center') return insertDockLeaf(remaining, target, source, side);
  return updateDockLeaf(remaining, target, (group) => ({
    ...group,
    folded: false,
    activeTab: source.activeTab,
    tabs: [...group.tabs, ...source.tabs],
    ...mergeTabRecords(group, source),
    floatingTabs: { ...group.floatingTabs, ...source.floatingTabs },
    edgeTabs: { ...group.edgeTabs, ...source.edgeTabs },

    pinnedTabs: [...(group.pinnedTabs ?? []), ...(source.pinnedTabs ?? [])],
  }));
}

export function groupMembers(group: BrowserGroup, id: string) {
  if (Object.prototype.hasOwnProperty.call(group.floatingTabs ?? {}, id)) return floatingMembers(group, id);
  const edge = railEdge(group, id);
  return edge ? group.tabs.filter((tab) => railEdge(group, tab) === edge) : dockedGroup(group).tabs;
}

function takeGroup(root: BrowserLayout, id: string) {
  root = gatherRailGroup(root, id);
  const source = findDockLeaf(root, id);
  if (!source) return;
  const tabs = groupMembers(source, id);
  if (!tabs.includes(id)) return;
  const entire = tabs.length === source.tabs.length;
  const remaining = entire ? removeDockLeaf(root, id)[0] : tabs.reduce(withoutPanel, root);
  const group = {
    ...source,
    ...selectMetadata(source, tabs),
    tabs,
    groupId: entire ? source.groupId : undefined,
    activeTab: tabs.includes(source.activeTab) ? source.activeTab : id,
    autoHideTabs: undefined,
  };
  return { remaining, group };
}

export function joinRailTab(
  root: BrowserLayout,
  id: string,
  target: string,
  edge: DockEdge,
  before?: string,
): BrowserLayout {
  const source = findDockLeaf(root, id);
  if (!source || id === target) return root;
  const sameGroup = source.tabs.includes(target);
  if (sameGroup && !before && groupRailEdge(source, id) === edge) return root;
  let next = updateDockLeaf(root, id, (group) => clearPlacement(group, id));
  if (!sameGroup || before) next = transferPanel(next, id, target, 'center', before);
  return updateDockLeaf(next, id, (group) => ({
    ...group,
    autoHideTabs: { ...group.autoHideTabs, [id]: edge },
  }));
}

export function openPanel(layout: BrowserLayout, options: DockPanelOptions, defaultEdge?: DockEdge): BrowserLayout {
  const { id, title, component = id, position } = options;
  if (!id || !component) throw new Error('A panel needs an ID and a component');
  if (findDockLeaf(layout, id)) throw new Error('Panel already open: ' + id);
  const empty = !position && defaultEdge ? findDockLeaf(layout, '') : null;
  const anchor = position?.referencePanel ?? empty?.activeTab ?? groupsOf(layout)[0].activeTab;
  const target = findDockLeaf(layout, anchor);
  if (!target) throw new Error('Unknown reference panel: ' + anchor);
  const metadata = {
    ...(options.data !== undefined && { tabData: { [id]: options.data } }),
    ...(component !== id && { tabComponents: { [id]: component } }),
    ...(title && { tabNames: { [id]: title } }),
  };
  if (!position && defaultEdge && !empty) return splitAtEdge(layout, { ...createDockLeaf(id), ...metadata }, defaultEdge);
  if (position && position.direction !== 'center' && target.tabs.length) {
    return insertDockLeaf(layout, anchor, { ...createDockLeaf(id), ...metadata }, position.direction);
  }
  return updateDockLeaf(layout, anchor, (group) => ({
    ...group,
    activeTab: id,
    tabs: [...group.tabs, id],
    ...mergeTabRecords(group, metadata),
  }));
}
