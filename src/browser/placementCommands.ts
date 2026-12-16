/** Builds layout commands for moving panels between groups and dock regions. */

import { createDockLeaf, findDockLeaf, updateDockLeaf } from '../DockTree';
import { dockIntoFloat, returnFloatingLayout } from './floatingLayout';
import {
  clearPlacement,
  dockEdges,
  floatTree,
  floatingMembers,
  gatherRailGroup,
  groupFloating,
  groupMembers,
  groupRailEdge,
  joinRailTab,
  nearestSplitEdge,
  placeAtEdge,
  placeFloatingPanel,
  railEdge,
  transferGroup,
  transferPanel,
} from './layout';
import type { BrowserDock, BrowserLayout, DockFloatBounds } from './types';

type PlacementCommands = Pick<
  BrowserDock,
  | 'dockToEdge'
  | 'autoHideGroup'
  | 'autoHide'
  | 'floatGroup'
  | 'floatPanel'
  | 'dockPanel'
  | 'dockGroup'
  | 'setGroupConstraints'
  | 'setGroupLocked'
  | 'fold'
  | 'moveGroup'
  | 'move'
>;

export function createPlacementCommands(
  getLayout: () => BrowserLayout,
  commit: (layout: BrowserLayout) => void,
  place: (layout: BrowserLayout, panel: string) => void,
  defaultBounds: () => DockFloatBounds,
  canPerform: BrowserDock['canPerform'],
): PlacementCommands {
  const commands: PlacementCommands = {
    dockToEdge(id, edge) {
      if (!canPerform(id, 'dock')) return;
      const layout = getLayout();
      if (!dockEdges.includes(edge)) throw new Error('Invalid dock edge');
      place(placeAtEdge(layout, id, edge), id);
    },
    autoHideGroup(id, edge = nearestSplitEdge(getLayout(), id)) {
      if (!canPerform(id, 'autoHide', true)) return;
      const layout = getLayout();
      if (!dockEdges.includes(edge)) throw new Error('Invalid auto-hide edge');
      const source = findDockLeaf(layout, id);
      if (!source || railEdge(source, id) === edge) return;
      commit(
        updateDockLeaf(gatherRailGroup(layout, id), id, (group) => {
          const tabs = groupMembers(group, id);
          const next = tabs.reduce(clearPlacement, group);
          return {
            ...next,
            autoHideTabs: { ...next.autoHideTabs, ...Object.fromEntries(tabs.map((tab) => [tab, edge])) },
          };
        }),
      );
    },
    autoHide(id, edge) {
      if (!canPerform(id, 'autoHide')) return;
      const layout = getLayout();
      if (edge !== undefined && !dockEdges.includes(edge)) throw new Error('Invalid dock edge');
      const source = findDockLeaf(layout, id);
      if (!source || (edge && railEdge(source, id) === edge)) return;
      commit(
        updateDockLeaf(layout, id, (group) => {
          const next = clearPlacement(group, id);
          if (edge) return { ...next, edgeTabs: { ...next.edgeTabs, [id]: edge } };
          return { ...next, autoHideTabs: { ...next.autoHideTabs, [id]: nearestSplitEdge(layout, id) } };
        }),
      );
    },
    floatGroup(id, bounds) {
      if (!canPerform(id, 'float', true)) return;
      const layout = gatherRailGroup(getLayout(), id);
      const group = findDockLeaf(layout, id);
      if (!group) return;
      const rect = bounds ?? group.floatingTabs?.[id] ?? defaultBounds();
      commit(groupFloating(layout, groupMembers(group, id), id, rect));
    },
    floatPanel(id, bounds) {
      if (!canPerform(id, 'float')) return;
      const layout = getLayout();
      const group = findDockLeaf(layout, id);
      if (!group) return;
      const rect = bounds ?? group.floatingTabs?.[id] ?? defaultBounds();
      if (group.floatingGroups?.[id] && bounds) {
        commit(
          updateDockLeaf(layout, id, (leaf) => ({
            ...leaf,
            floatingTabs: {
              ...leaf.floatingTabs,
              ...Object.fromEntries(floatingMembers(leaf, id).map((tab) => [tab, rect])),
            },
          })),
        );
      } else commit(placeFloatingPanel(layout, id, rect));
    },
    dockPanel(id) {
      if (!canPerform(id, 'dock')) return;
      const layout = getLayout();
      const source = findDockLeaf(layout, id);
      const edge =
        source && Object.prototype.hasOwnProperty.call(source.edgeTabs ?? {}, id)
          ? source.edgeTabs![id]
          : undefined;
      if (edge) {
        commands.dockToEdge(id, edge);
        return;
      }
      place(
        updateDockLeaf(layout, id, (group) => {
          if (!groupRailEdge(group, id) && !Object.prototype.hasOwnProperty.call(group.floatingTabs ?? {}, id))
            return group;
          return { ...clearPlacement(group, id), activeTab: id, folded: false };
        }),
        id,
      );
    },
    dockGroup(id) {
      if (!canPerform(id, 'dock', true)) return;
      const layout = getLayout();
      const home = findDockLeaf(layout, id);
      if (home?.floatingTabs?.[id] && floatTree(home, id).type === 'split')
        return place(returnFloatingLayout(layout, id), id);
      place(
        updateDockLeaf(gatherRailGroup(layout, id), id, (group) => {
          if (group.floatingTabs?.[id])
            return { ...floatingMembers(group, id).reduce(clearPlacement, group), activeTab: id };
          if (!groupRailEdge(group, id)) return group;
          const autoHideTabs = { ...group.autoHideTabs };
          for (const tab of groupMembers(group, id)) delete autoHideTabs[tab];
          return { ...group, autoHideTabs, activeTab: id, folded: false };
        }),
        id,
      );
    },
    setGroupConstraints(id, constraints) {
      const layout = getLayout();
      commit(updateDockLeaf(layout, id, (group) => ({ ...group, constraints: { ...constraints } })));
    },
    setGroupLocked(id, locked) {
      const layout = getLayout();
      commit(updateDockLeaf(layout, id, (group) => (group.locked === locked ? group : { ...group, locked })));
    },
    fold(id, folded) {
      const layout = getLayout();
      commit(updateDockLeaf(layout, id, (group) => ({ ...group, folded })));
    },
    moveGroup(id, target, side) {
      if (!canPerform(id, 'dock', true)) return;
      const layout = gatherRailGroup(getLayout(), id);
      const source = findDockLeaf(layout, id);
      const dest = findDockLeaf(layout, target);
      if (!source || !dest) return;
      const edge = side === 'center' && railEdge(dest, target);
      if (edge) return commands.autoHideGroup(id, edge);
      if (dest.floatingTabs?.[target]) {
        if (!canPerform(id, 'float', true)) return;
        const tree = source.floatingTabs?.[id]
          ? floatTree(source, id)
          : createDockLeaf(groupMembers(source, id), id);
        return place(dockIntoFloat(layout, tree, target, side), id);
      }
      if (source.floatingTabs?.[id] && floatTree(source, id).type === 'split')
        return place(returnFloatingLayout(layout, id, target, side), id);
      if (source.floatingTabs?.[id]) {
        const members = groupMembers(source, id);
        if (members.includes(target)) return;
        let next = layout,
          anchor = target;
        for (const member of members) {
          next = updateDockLeaf(next, member, (g) => clearPlacement(g, member));
          next = transferPanel(next, member, anchor, anchor === target ? side : 'center');

          anchor = member;
        }
        place(next, anchor);
        return;
      }

      place(transferGroup(layout, id, target, side), id);
    },
    move(id, target, side, before) {
      if (!canPerform(id, 'dock')) return;
      const layout = getLayout();
      if (side === 'center') {
        const destination = findDockLeaf(layout, target);
        const edge = destination && railEdge(destination, target);
        if (edge) {
          if (!canPerform(id, 'autoHide')) return;
          if (!before) return commands.autoHide(id, edge);
          return commit(joinRailTab(gatherRailGroup(layout, target), id, target, edge, before));
        }
      }
      if (!findDockLeaf(layout, target) || !findDockLeaf(layout, id)) return;
      if (findDockLeaf(layout, target)?.floatingTabs?.[target]) {
        if (canPerform(id, 'float')) place(dockIntoFloat(layout, createDockLeaf(id), target, side, before), id);
        return;
      }
      const source = findDockLeaf(layout, id);
      const base =
        source &&
        (groupRailEdge(source, id) ||
          Object.prototype.hasOwnProperty.call(source.floatingTabs ?? {}, id) ||
          Object.prototype.hasOwnProperty.call(source.edgeTabs ?? {}, id))
          ? updateDockLeaf(layout, id, (g) => clearPlacement(g, id))
          : layout;
      if (id === target) return;
      const next = transferPanel(base, id, target, side, before);
      place(next, id);
    },
  };
  return commands;
}
