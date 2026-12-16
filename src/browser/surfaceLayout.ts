/** Positions docking surfaces within their active layout. */

import { arrange, type Bounds } from './geometry';
import { groupsOf, dockedGroup, railEdge } from './layout';
import type { ClosedPanelsBar } from './closedPanelsBar';
import type { FixedBars } from './fixedBars';
import type { EdgeRails } from './edgeRails';
import type { NativePopouts } from './nativePopouts';
import type { BrowserLayout, BrowserGroup, DockPanelDefinition, DockAppearance } from './types';

export type Maximized = { group: string } | { panel: string } | null;
type GetPanel = (id: string) => DockPanelDefinition;

export function arrangeSurfaceEdges(
  root: HTMLElement,
  layout: BrowserLayout,
  appearance: Readonly<DockAppearance>,
  getPanel: GetPanel,
  rails: EdgeRails,
  bars: FixedBars,
  closedBar: ClosedPanelsBar,
) {
  const all = groupsOf(layout);
  const bounds = { x: 0, y: 0, width: root.clientWidth, height: root.clientHeight };
  const padding = Math.min(appearance.padding, bounds.width / 2, bounds.height / 2);
  const inset = {
    x: padding,
    y: padding,
    width: bounds.width - padding * 2,
    height: bounds.height - padding * 2,
  };
  const railTabs = all.flatMap((group) => {
    if (!group.autoHideTabs && !group.edgeTabs) return [];
    return group.tabs.flatMap((id) => {
      const edge = railEdge(group, id);
      if (!edge) return [];
      const panel = getPanel(id);
      const title = group.tabNames?.[id] ?? panel.title ?? id;
      const minimum = edge === 'left' || edge === 'right' ? panel.minimumWidth : panel.minimumHeight;
      return [{ id, edge, title, color: group.tabLinkColors?.[id], minimum }];
    });
  });
  const { available, flyout } = rails.render(
    railTabs,
    closedBar.arrange(bars.arrange(inset, appearance.tabHeight, appearance.gap), appearance.tabHeight, appearance.gap),
    appearance.tabHeight,
    appearance.gap,
    layout.flyoutSizes,
  );
  return { all, bounds, available, flyout };
}

export function arrangeSurfacePanes(
  layout: BrowserLayout,
  all: BrowserGroup[],
  available: Bounds,
  maximized: Maximized,
  appearance: Readonly<DockAppearance>,
  getPanel: GetPanel,
  popouts: NativePopouts,
) {
  const full = maximized && 'group' in maximized ? all.find((group) => group.groupId === maximized.group) : undefined;
  const { groups, dividers } = arrange(
    full && dockedGroup(full).tabs.length ? full : layout,
    available,
    getPanel,
    appearance.tabHeight,
    appearance.gap,
  );
  const placements = groups.map((placement) => {
    const partition = popouts.partition(placement.group.groupId!);
    return partition ? { ...placement, group: partition.workspace } : placement;
  });
  const panes = all.flatMap<{ key: string | symbol; group: BrowserGroup }>((group) => {
    const partition = popouts.partition(group.groupId!);
    if (partition)
      return [
        { key: partition.workspaceKey, group: partition.workspace },
        { key: group.groupId!, group: partition.child },
      ];
    return [{ key: group.groupId!, group }];
  });
  const groupIds = new Set(panes.map((pane) => pane.key));
  const ids = new Set(all.flatMap((group) => group.tabs));
  const visible = new Map(groups.map((placement) => [placement.group.groupId, placement.bounds]));
  return { full, dividers, panes, placements, ids, groupIds, visible };
}
