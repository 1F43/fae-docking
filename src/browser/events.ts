/** Defines group, edge, and pane position for browser events. */

import { groupsOf, railEdge, floatingActive, dockedGroup } from './layout';
import type { BrowserLayout, DockEvents, FloatingLayout } from './types';

function indexFloatingPanes(tree: FloatingLayout, path: string, positions: Map<string, string>) {
  if (tree.type === 'leaf') {
    tree.tabs.forEach((id, index) => positions.set(id, path + '/' + index));
    return;
  }
  indexFloatingPanes(tree.first, path + '0', positions);
  indexFloatingPanes(tree.second, path + '1', positions);
}

function panelStates(layout: BrowserLayout) {
  return new Map(
    groupsOf(layout).flatMap((group) => {
      const positions = new Map<string, string>();
      for (const tree of Object.values(group.floatingLayouts ?? {})) indexFloatingPanes(tree, '', positions);
      const activeTab = dockedGroup(group).activeTab;
      return group.tabs.map((id, index) => {
        const floating = group.floatingTabs?.[id];
        return [
          id,
          {
            group: group.groupId,
            index,
            edge: railEdge(group, id),
            floating,
            panePosition: positions.get(id),
            floatGroup: group.floatingGroups?.[id],
            active: floating ? floatingActive(group, id) === id : activeTab === id,
            title: group.tabNames?.[id],
            data: group.tabData?.[id],
          },
        ] as const;
      });
    }),
  );
}

export class WorkspaceEvents {
  private listeners = new Map<keyof DockEvents, Set<(event: never) => void>>();

  on<K extends keyof DockEvents>(type: K, handler: (event: DockEvents[K]) => void) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(handler);
    this.listeners.set(type, set);
    return () => {
      set.delete(handler);
      if (!set.size && this.listeners.get(type) === set) this.listeners.delete(type);
    };
  }
  emit<K extends keyof DockEvents>(type: K, event: DockEvents[K]) {
    for (const handler of [...(this.listeners.get(type) ?? [])]) handler(event as never);
  }
  allowsLayoutChange(previous: BrowserLayout, next: BrowserLayout) {
    if (!this.has('beforeLayoutChange')) return true;
    let cancelled = false;
    this.emit('beforeLayoutChange', { previous, next, preventDefault() { cancelled = true; } });
    return !cancelled;
  }
  changed(previous: BrowserLayout, layout: BrowserLayout, activated?: string) {
    if (!this.listeners.size) return;
    if (activated) this.emit('panelActivated', { id: activated });
    else if ([...this.listeners.keys()].some((key) => key.startsWith('panel') && key !== 'panelLocationChanged')) {
      const old = panelStates(previous),
        next = panelStates(layout);
      for (const id of old.keys()) if (!next.has(id)) this.emit('panelRemoved', { id });
      for (const [id, state] of next) {
        const before = old.get(id);
        if (!before) this.emit('panelAdded', { id });
        else {
          if (
            before.group !== state.group ||
            before.index !== state.index ||
            before.edge !== state.edge ||
            before.panePosition !== state.panePosition ||
            before.floatGroup !== state.floatGroup ||
            JSON.stringify(before.floating) !== JSON.stringify(state.floating)
          )
            this.emit('panelMoved', { id });
          if (before.title !== state.title) this.emit('panelTitleChanged', { id, title: state.title || id });
          if (!Object.is(before.data, state.data)) this.emit('panelDataChanged', { id, data: state.data });
        }
        if (state.active && !before?.active) this.emit('panelActivated', { id });
      }
    }
    if (this.has('groupAdded') || this.has('groupRemoved') || this.has('groupChanged')) {
      const before = new Map(groupsOf(previous).map((group) => [group.groupId, group]));
      const after = new Map(groupsOf(layout).map((group) => [group.groupId, group]));
      for (const [key, group] of before) if (!after.has(key)) this.emit('groupRemoved', { group });
      for (const [key, group] of after) {
        const old = before.get(key);
        if (!old) this.emit('groupAdded', { group });
        else if (old !== group) this.emit('groupChanged', { previous: old, group });
      }
    }
    this.emit('layoutChanged', { previous, layout });
  }
  has(type: keyof DockEvents) {
    return this.listeners.has(type);
  }
  clear() {
    this.listeners.clear();
  }
}
