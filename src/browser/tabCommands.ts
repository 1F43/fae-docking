/** Defines get layout, commit, and pane panels for tab commands. */

import { findDockLeaf, updateDockLeaf } from '../DockTree';
import type { BrowserDock, BrowserLayout } from './types';

export function createTabCommands(
  getLayout: () => BrowserLayout,
  commit: (layout: BrowserLayout) => void,
  panePanels: BrowserDock['getPanePanelIds'],
  commitActivation: (layout: BrowserLayout, id: string) => void,
): Pick<
  BrowserDock,
  'activate' | 'rename' | 'pin' | 'setHeaderPosition' | 'setTabGroup' | 'removeTabGroup' | 'moveTabGroup'
> {
  return {
    setHeaderPosition(id, position) {
      if (position && !['left', 'right', 'top', 'bottom'].includes(position))
        throw new RangeError('Unknown header position');
      commit(updateDockLeaf(getLayout(), id, (group) => ({ ...group, headerPosition: position })));
    },
    setTabGroup(id, item) {
      const leaf = findDockLeaf(getLayout(), id);
      const members = new Set(panePanels(id));
      if (
        !leaf ||
        !item.id ||
        !item.label ||
        !item.tabs.length ||
        new Set(item.tabs).size !== item.tabs.length ||
        item.tabs.some((tab) => !members.has(tab))
      )
        throw new RangeError('Invalid tab group');
      const groups = (leaf.tabGroups ?? [])
        .map((group) =>
          group.id === item.id
            ? { ...item, tabs: [...item.tabs] }
            : { ...group, tabs: group.tabs.filter((tab) => !item.tabs.includes(tab)) },
        )
        .filter((group) => group.tabs.length);
      if (!groups.some((group) => group.id === item.id)) groups.push({ ...item, tabs: [...item.tabs] });
      commit(updateDockLeaf(getLayout(), id, (leaf) => ({ ...leaf, tabGroups: groups })));
    },
    removeTabGroup(id, key) {
      commit(
        updateDockLeaf(getLayout(), id, (leaf) => ({
          ...leaf,
          tabGroups: leaf.tabGroups?.filter((group) => group.id !== key),
        })),
      );
    },
    moveTabGroup(id, key, index) {
      commit(
        updateDockLeaf(getLayout(), id, (leaf) => {
          const groups = [...(leaf.tabGroups ?? [])],
            old = groups.findIndex((group) => group.id === key);
          if (old < 0 || !Number.isInteger(index) || index < 0 || index >= groups.length) return leaf;
          groups.splice(index, 0, groups.splice(old, 1)[0]);
          return { ...leaf, tabGroups: groups };
        }),
      );
    },
    activate(id) {
      commitActivation(
        updateDockLeaf(getLayout(), id, (group) => {
          const key = group.floatingGroups?.[id];
          if (key && group.floatingLayouts?.[key]) {
            const tree = group.floatingLayouts[key];
            if (findDockLeaf(tree, id)?.activeTab === id) return group;
            return {
              ...group,
              floatingLayouts: {
                ...group.floatingLayouts,
                [key]: updateDockLeaf(tree, id, (pane) => ({ ...pane, activeTab: id })),
              },
              floatingActive: { ...group.floatingActive, [key]: id },
            };
          }
          if (key)
            return group.floatingActive?.[key] === id
              ? group
              : {
                  ...group,
                  floatingActive: { ...group.floatingActive, [key]: id },
                };
          return group.activeTab === id ? group : { ...group, activeTab: id };
        }), id,
      );
    },
    rename(id, title) {
      if (title.trim())
        commit(
          updateDockLeaf(getLayout(), id, (group) => ({
            ...group,
            tabNames: { ...group.tabNames, [id]: title.trim() },
          })),
        );
    },
    pin(id, pinned) {
      commit(
        updateDockLeaf(getLayout(), id, (group) => ({
          ...group,
          pinnedTabs: pinned
            ? [...new Set([...(group.pinnedTabs ?? []), id])]
            : group.pinnedTabs?.filter((tab) => tab !== id),
        })),
      );
    },
  };
}
