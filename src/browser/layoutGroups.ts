/** Maps docked tab groups to their workspace edges and rail positions. */

import type { BrowserGroup, BrowserLayout, DockEdge } from './types';

export const dockEdges: readonly DockEdge[] = ['left', 'right', 'top', 'bottom'];

export function dockedGroup(group: BrowserGroup): BrowserGroup {
  if (!group.autoHideTabs && !group.floatingTabs && !group.edgeTabs) return group;
  const tabs = group.tabs.filter(
    (id) => !Object.prototype.hasOwnProperty.call(group.floatingTabs ?? {}, id) && !railEdge(group, id),
  );
  if (tabs.length === group.tabs.length) return group;
  return { ...group, tabs, activeTab: tabs.includes(group.activeTab) ? group.activeTab : (tabs[0] ?? '') };
}

export function groupRailEdge(group: BrowserGroup, id: string): DockEdge | undefined {
  return Object.prototype.hasOwnProperty.call(group.autoHideTabs ?? {}, id) ? group.autoHideTabs![id] : undefined;
}

export function railEdge(group: BrowserGroup, id: string): DockEdge | undefined {
  if (Object.prototype.hasOwnProperty.call(group.floatingTabs ?? {}, id)) return undefined;
  return Object.prototype.hasOwnProperty.call(group.edgeTabs ?? {}, id)
    ? group.edgeTabs![id]
    : groupRailEdge(group, id);
}

export function groupsOf(layout: BrowserLayout): BrowserGroup[] {
  const groups: BrowserGroup[] = [];
  function collect(node: BrowserLayout) {
    if (node.type === 'leaf') groups.push(node);
    else {
      collect(node.first);
      collect(node.second);
    }
  }
  collect(layout);
  return groups;
}
