/** Normalizes dock layout nodes before the browser surface renders them. */

import { validateDockLayout } from '../DockSerialization';
import { collectDockTabIds } from '../DockTree';
import { dockEdges, dockedGroup, groupsOf } from './layoutGroups';
import type { BrowserLayout, DockEdge } from './types';

export function identifyGroups(layout: BrowserLayout): BrowserLayout {
  validateDockLayout(layout);
  const bars = layout.fixedBarState;
  if (
    bars !== undefined &&
    (!bars ||
      typeof bars !== 'object' ||
      Array.isArray(bars) ||
      Object.values(bars).some(
        (state) =>
          !state ||
          typeof state !== 'object' ||
          Array.isArray(state) ||
          [state.hidden, state.folded].some((value) => value !== undefined && typeof value !== 'boolean'),
      ))
  )
    throw new Error('Invalid fixed bar state');
  const sizes = layout.flyoutSizes;
  if (
    sizes !== undefined &&
    (!sizes ||
      typeof sizes !== 'object' ||
      Array.isArray(sizes) ||
      Object.entries(sizes).some(
        ([edge, size]) => !dockEdges.includes(edge as DockEdge) || !Number.isFinite(size) || size <= 0,
      ))
  )
    throw new Error('Invalid auto-hide flyout sizes');
  const used = new Set<string>();
  for (const group of groupsOf(layout)) {
    if (group.constraints) {
      const c = group.constraints;
      if (
        Object.values(c).some((value) => !Number.isFinite(value) || value < 0) ||
        (c.minimumWidth ?? 0) > (c.maximumWidth ?? Infinity) ||
        (c.minimumHeight ?? 0) > (c.maximumHeight ?? Infinity)
      )
        throw new Error('Invalid group size constraints');
    }
    if (group.autoHideGroupEdge && !dockEdges.includes(group.autoHideGroupEdge))
      throw new Error('Invalid auto-hide group edge');
    if (group.dockEdge && !dockEdges.includes(group.dockEdge)) throw new Error('Invalid dock edge');
    for (const [id, edge] of [
      ...Object.entries(group.edgeTabs ?? {}),
      ...Object.entries(group.autoHideTabs ?? {}),
    ]) {
      if (
        !group.tabs.includes(id) ||
        !dockEdges.includes(edge) ||
        Object.prototype.hasOwnProperty.call(group.floatingTabs ?? {}, id)
      )
        throw new Error('Invalid auto-hidden panel');
    }
    if (
      Object.keys(group.autoHideTabs ?? {}).some((id) =>
        Object.prototype.hasOwnProperty.call(group.edgeTabs ?? {}, id),
      )
    )
      throw new Error('Panel has two auto-hide placements');
    for (const [id, box] of Object.entries(group.floatingTabs ?? {})) {
      if (
        !group.tabs.includes(id) ||
        !box ||
        ![box.x, box.y, box.width, box.height].every(Number.isFinite) ||
        box.width <= 0 ||
        box.height <= 0
      )
        throw new Error('Invalid floating panel bounds');
    }
    for (const [id, key] of Object.entries(group.floatingGroups ?? {})) {
      if (
        !group.tabs.includes(id) ||
        !Object.prototype.hasOwnProperty.call(group.floatingTabs ?? {}, id) ||
        typeof key !== 'string' ||
        !key
      )
        throw new Error('Invalid floating group membership');
    }
    for (const [key, tree] of Object.entries(group.floatingLayouts ?? {})) {
      validateDockLayout(tree);
      const ids = collectDockTabIds(tree);
      const members = group.tabs.filter((tab) => group.floatingGroups?.[tab] === key);
      if (
        !ids.length ||
        members.length !== ids.length ||
        ids.some((tab) => group.floatingGroups?.[tab] !== key) ||
        groupsOf(tree).some((pane) => !pane.tabs.length)
      )
        throw new Error('Invalid floating layout membership');
    }
    if (group.groupId && used.has(group.groupId)) throw new Error('Group IDs must be unique');
    if (group.groupId) used.add(group.groupId);
  }
  let serial = 0;
  const visit = (node: BrowserLayout): BrowserLayout => {
    if (node !== layout && (node.flyoutSizes !== undefined || node.fixedBarState !== undefined)) {
      const { flyoutSizes, fixedBarState, ...subtree } = node;
      node = subtree;
    }
    if (node.type === 'split') {
      const first = visit(node.first),
        second = visit(node.second);
      return first === node.first && second === node.second ? node : { ...node, first, second };
    }
    if (node.autoHideGroupEdge) {
      const { autoHideGroupEdge, ...group } = node;
      const tabs = dockedGroup(group).tabs;
      node = {
        ...group,
        autoHideTabs: {
          ...group.autoHideTabs,
          ...Object.fromEntries(tabs.map((id) => [id, autoHideGroupEdge])),
        },
      };
    }
    if (node.groupId) return node;
    let groupId: string;
    do {
      groupId = 'group-' + ++serial;
    } while (used.has(groupId));
    used.add(groupId);
    return { ...node, groupId };
  };
  return visit(layout);
}
