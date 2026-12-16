/** Observes dock panel positions so callers can react when a panel moves between regions. */

import { findDockLeaf } from '../DockTree';
import type { WorkspaceEvents } from './events';
import { groupsOf, railEdge } from './layout';
import type { NativePopouts } from './nativePopouts';
import type { BrowserDock, DockPanelLocation, DockPopout } from './types';

export function observePanelLocations(
  parent: HTMLElement,
  events: WorkspaceEvents,
  getDock: () => BrowserDock,
  getPopouts: () => NativePopouts,
  getDialog: () => string | null,
) {
  function location(
    id: string,
    home = findDockLeaf(getDock().layout, id),
    members?: Map<unknown, readonly string[]>,
  ): DockPanelLocation | undefined {
    if (!home) return;
    const session = getPopouts().session(id);
    const edge = railEdge(home, id);
    const floating = home.floatingTabs?.[id];
    const stack = home.floatingGroups?.[id];
    const tree = stack && home.floatingLayouts?.[stack];
    const pane = tree && findDockLeaf(tree, id);
    const key =
      pane || session || (floating ? (stack ? JSON.stringify([home.groupId, stack]) : floating) : (edge ?? home));
    let tabs = members?.get(key);
    if (!tabs) {
      tabs = pane ? pane.tabs.slice() : getDock().getGroupPanelIds(id);
      members?.set(key, tabs);
    }
    return {
      kind: session ? 'popout' : getDialog() === id ? 'dialog' : floating ? 'floating' : edge ? 'autoHide' : 'docked',
      groupId: home.groupId!,
      floatingGroup: stack,
      edge,
      tabs,
      window: session?.child ?? parent.ownerDocument.defaultView!,
    };
  }
  function locations() {
    const result = new Map<string, DockPanelLocation>();
    const members = new Map<unknown, readonly string[]>();
    for (const group of groupsOf(getDock().layout))
      for (const id of group.tabs) result.set(id, location(id, group, members)!);
    return result;
  }
  let knownLocations = new Map<string, DockPanelLocation>();
  let knownPopouts: readonly DockPopout[] = [];
  function notifyLocations(unchanged = false) {
    if (!unchanged && events.has('panelLocationChanged')) {
      const previous = knownLocations;
      knownLocations = locations();
      const equalTabs = new WeakMap<readonly string[], readonly string[]>();
      function sameTabs(a: readonly string[], b: readonly string[]) {
        if (equalTabs.get(a) === b) return true;
        if (a.length !== b.length || a.some((tab, index) => tab !== b[index])) return false;
        equalTabs.set(a, b);
        return true;
      }
      for (const id of new Set([...previous.keys(), ...knownLocations.keys()])) {
        const a = previous.get(id),
          b = knownLocations.get(id);
        if (
          !a ||
          !b ||
          a.window !== b.window ||
          a.kind !== b.kind ||
          a.groupId !== b.groupId ||
          a.edge !== b.edge ||
          a.floatingGroup !== b.floatingGroup ||
          !sameTabs(a.tabs, b.tabs)
        )
          events.emit('panelLocationChanged', { id, previous: a, location: b });
      }
    }
    if (events.has('popoutClosed')) {
      const previous = knownPopouts;
      knownPopouts = getPopouts().list();
      for (const popup of previous)
        if (!knownPopouts.some((next) => next.window === popup.window)) events.emit('popoutClosed', popup);
    }
  }
  const on: BrowserDock['on'] = (type, handler) => {
    if (!events.has(type)) {
      if (type === 'panelLocationChanged') knownLocations = locations();
      if (type === 'popoutClosed') knownPopouts = getPopouts().list();
    }
    const stop = events.on(type, handler);
    return () => {
      stop();
      if (!events.has('panelLocationChanged')) knownLocations.clear();
      if (!events.has('popoutClosed')) knownPopouts = [];
    };
  };
  function clear() {
    knownLocations.clear();
    knownPopouts = [];
  }
  return { location, notifyLocations, clear, on };
}
