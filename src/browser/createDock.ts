/** Creates the docking workspace and coordinates layout, panels, and gestures. */

import { linkWorkspaces, registerEndpoint, releaseBorrowed, transferGroup, unregisterEndpoint, type WorkspaceEndpoint } from './groupTransfer';
import { createPanelRegistry } from './panelRegistry';
import { observePanelLocations } from './panelLocations';
import { createTabCommands } from './tabCommands';
import { deserializeDockLayout, serializeDockLayout } from '../DockSerialization';
import { addDockTab, createDockLeaf, findDockLeaf, updateDockLeaf } from '../DockTree';
import { readWindowPlacements } from './windowPlacements';
import { createPanelHandle } from './panelHandle';
import { bindWorkspaceKeyboard, focusNeighbor } from './keyboard';
import { dockTheme, resolveAppearance } from './appearance';
import { WorkspaceEvents } from './events';
import { bindExternalDrop } from './externalDrop';
import { dockIntoFloat, returnFloatingLayout } from './floatingLayout';
import { bindWorkspaceGestures, workspaceDragPolicy } from './workspaceInput';
import {
  clearPlacement,
  dockedGroup,
  groupMembers,
  groupFloating,
  groupsOf,
  identifyGroups,
  joinRailTab,
  openPanel,
  placeFloatingPanel,
  placeGroupAtEdge,
  railEdge,
  railMembers,
  withoutPanel
} from './layout';
import { createDockTranslator } from './localization';
import { createPlacementCommands } from './placementCommands';
import { DockSurfaceView, type Maximized } from './surface';
import {
  type BrowserDock,
  type BrowserDockOptions,
  type BrowserLayout,
  type DockAppearance,
  type DockPanelOptions,
} from './types';

interface LayoutChangeOptions {
  onAccepted?: () => void;
  remember?: boolean;
  fromResize?: boolean;
  notify?: boolean;
  outbound?: readonly string[];
  transferring?: boolean;
  force?: boolean;
  activation?: string;
}

export function createDock(parent: HTMLElement, config: BrowserDockOptions): BrowserDock {
  if (config.layout && config.initialPanels) throw new Error('Choose a saved layout or initialPanels');
  let layout = identifyGroups(
    config.layout ??
      config.initialPanels?.reduce((tree, tab) => openPanel(tree, tab), createDockLeaf([]) as BrowserLayout) ??
      createDockLeaf([]),
  );
  const borrowed: WorkspaceEndpoint['borrowed'] = new Map(), lent: WorkspaceEndpoint['lent'] = new Map();
  const registry = createPanelRegistry(config, layout, id => borrowed.get(id)?.definition);
  const { fixedBars, barIds, panel, blocked } = registry;
  const closed = new Map<string, DockPanelOptions>();
  let options = resolveAppearance(dockTheme(parent), config.appearance ?? {});
  let maximized: Maximized = null,
    dialog: string | null = null;
  let translate = createDockTranslator(config.localeScope?.locale ?? config.locale, config.messages);
  let stopLocale: (() => void) | undefined;
  const events = new WorkspaceEvents();
  let disposed = false;
  const panelObservers = new Map<string, Set<() => void>>();
  const ownerListeners = new Map<string, Set<() => void>>();
  function cleanPanelObservers(id: string) {
    for (const stop of panelObservers.get(id) ?? []) stop();
    panelObservers.delete(id);
    ownerListeners.delete(id);
  }
  const undo: BrowserLayout[] = [],
    redo: BrowserLayout[] = [];
  const locations = observePanelLocations(parent, events, () => api, () => surface.popouts, () => dialog);
  const { location, notifyLocations } = locations;
  const renderLayout = (activation?: string) => {
    if (disposed) return;
    surface.popouts.sync(layout, options);
    const selected = !!activation && !maximized && !dialog && surface.selectTab(layout, activation);
    if (!selected) surface.render(layout, maximized, dialog);
    notifyLocations(selected);
    return selected;
  };
  const refresh = () => renderLayout();
  const present = (id: string | null) => {
    surface.cancelResize();
    const previous = dialog;
    dialog = id;
    refresh();
    if (id !== previous) events.emit('dialogChanged', { id });
    if (previous && id === null)
      surface.tabElement(previous)?.focus({ preventScroll: true });
  };
  function commit(next: BrowserLayout, options?: LayoutChangeOptions) {
    if (layout.flyoutSizes && !next.flyoutSizes) next = { ...next, flyoutSizes: layout.flyoutSizes };
    if (layout.fixedBarState && !next.fixedBarState) next = { ...next, fixedBarState: layout.fixedBarState };
    return applyLayout(next, options);
  }
  function place(next: BrowserLayout, id: string, reference?: string) {
    const onAccepted = reference ? () => surface.popouts.addedTab(reference, id, next) : undefined;
    if (commit(next, { onAccepted })) surface.revealPlacement(id);
  }
  function applyLayout(next: BrowserLayout, options?: LayoutChangeOptions) {
    return prepareLayout(next, options)?.();
  }
  function prepareLayout(next: BrowserLayout, {
    remember = true, fromResize = false, notify = true, outbound = [],
    transferring = false, force = false, activation, onAccepted,
  }: LayoutChangeOptions = {}) {
    if (disposed || next === layout) return;
    if (!activation) next = identifyGroups(next);
    if (!transferring && [...lent.keys()].some(id => findDockLeaf(next, id))) return;
    const nextKeys = activation && !config.resolveComponent ? registry.keys : registry.registrations(next);
    const previous = layout;
    const removed: string[] = [];
    if (nextKeys !== registry.keys) {
      for (const [id, name] of registry.keys) {
        if (nextKeys.get(id) !== name) removed.push(id);
      }
    }
    for (const bar of fixedBars) {
      if (bar.persist && next.fixedBarState?.[bar.id]?.hidden && !previous.fixedBarState?.[bar.id]?.hidden) {
        if (bar.closable === false) return;
        removed.push(bar.id);
      }
    }
    const reasons = removed.filter(id => !outbound.includes(id)).map(blocked).filter((reason): reason is string => reason !== null);
    if (reasons.length) {
      config.onCloseBlocked?.({ closed: 0, blocked: reasons.length, reason: reasons.find(Boolean) ?? null });
      return;
    }
    if (!force && !events.allowsLayoutChange(previous, next)) return;
    if (layout !== previous || disposed) return;
    return (deferred?: (() => void)[]) => {
      onAccepted?.();
      if (!fromResize) surface.cancelResize();
      gestures.cancel();
      if (remember) {
        undo.push(layout);
        if (undo.length > 100) undo.shift();
        redo.length = 0;
      }
      if (nextKeys !== registry.keys) {
        for (const [id, name] of registry.keys) if (nextKeys.has(id) && nextKeys.get(id) !== name) surface.release(id);
        for (const id of nextKeys.keys()) closed.delete(id);
        registry.keys = nextKeys;
      }
      for (const id of removed) {
        if (closed.has(id) || lent.has(id)) continue;
        registry.clearContributions(id);
        cleanPanelObservers(id);
      }
      layout = next;
      const previousMaximized = maximized;
      const previousDialog = dialog;
      if (maximized) {
        const current = maximized;
        const exists =
          'panel' in current
            ? Object.prototype.hasOwnProperty.call(
                findDockLeaf(next, current.panel)?.floatingTabs ?? {},
                current.panel,
              )
            : groupsOf(next).some((group) => group.groupId === current.group && dockedGroup(group).tabs.length);
        if (!exists) maximized = null;
      }
      if (dialog && !findDockLeaf(next, dialog)) dialog = null;
      const deliver = () => {
        const selected = renderLayout(removed.length ? undefined : activation);
        for (const id of removed) if (!outbound.includes(id) && !closed.has(id)) releaseBorrowed(endpoint, id);
        if (previousMaximized && !maximized) events.emit('maximizedChanged', { id: null });
        if (previousDialog && !dialog) events.emit('dialogChanged', { id: null });
        events.changed(previous, next, selected ? activation : undefined);
        if (notify) config.onLayoutChange?.(next);
      };
      if (deferred) deferred.push(deliver); else deliver();
      return true;
    };
  }
  function travel(from: BrowserLayout[], to: BrowserLayout[]) {
    let next = from[from.length - 1];
    if (!next) return;
    for (const group of groupsOf(layout)) {
      for (const [id, data] of Object.entries(group.tabData ?? {})) {
        next = updateDockLeaf(next, id, saved => Object.is(saved.tabData?.[id], data) ? saved :
          { ...saved, tabData: { ...saved.tabData, [id]: data } });
      }
    }
    applyLayout(next, {
      remember: false,
      onAccepted() {
        from.pop();
        to.push(layout);
      },
    });
  }
  function closePanels(ids: readonly string[]) {
    const allowed: string[] = [];
    const reasons: string[] = [];
    for (const id of ids) {
      const reason = blocked(id);
      if (reason === null) allowed.push(id);
      else reasons.push(reason);
    }
    let closedCount = 0;
    if (allowed.length) {
      const next = allowed.reduce(withoutPanel, layout);
      function retainClosedPanels() {
        for (const id of allowed) {
          if ((panel(id).closeBehavior ?? config.closeBehavior) !== 'retain') continue;
          const group = findDockLeaf(layout, id)!;
          const reference = group.tabs.find(tab => !allowed.includes(tab));
          closed.set(id, { id, component: registry.keys.get(id), title: api.getPanelTitle(id), data: group.tabData?.[id],
            position: reference ? { referencePanel: reference, direction: 'center' } : undefined });
        }
      }
      const remaining = { ...next, fixedBarState: layout.fixedBarState, flyoutSizes: layout.flyoutSizes };
      if (applyLayout(remaining, { onAccepted: retainClosedPanels })) {
        closedCount = allowed.length;
        for (const id of allowed) config.onPanelClosed?.(id);
      }
    }
    if (reasons.length) config.onCloseBlocked?.({ closed: closedCount, blocked: reasons.length, reason: reasons.find(Boolean) ?? null });
  }
  function defaultBounds() {
    return {
      x: 24,
      y: 24,
      width: Math.max(1, Math.min(560, parent.clientWidth * 0.7)),
      height: Math.max(1, Math.min(400, parent.clientHeight * 0.7)),
    };
  }
  function editNativePane(id: string, target: string, side: import('../DockTree').DockDropSide,
    added?: DockPanelOptions, before?: string) {
    const session = surface.popouts.session(target);
    if (!session || (!added && surface.popouts.session(id) !== session)) return false;
    const home = findDockLeaf(layout, target)!;
    const docked = !home.floatingTabs?.[target];
    if (docked && side === 'center') return false;
    let next = docked ? groupFloating(layout, session.group.ids, target, session.group.bounds) : layout;
    if (added) next = openPanel(next, { ...added, position: { referencePanel: target, direction: 'center' } });
    next = dockIntoFloat(next, createDockLeaf(id), target, side, before);
    commit(next, { onAccepted: () => surface.popouts.edited(target, next, docked) });
    return true;
  }
  const placements = createPlacementCommands(() => layout, commit, place, defaultBounds,
    (id, op, group) => api.canPerform(id, op, group));
  const api: BrowserDock = {
    keyboardShortcuts: config.keyboardShortcuts !== false,
    translate: (key, parameters) => translate(key, parameters),
    setLocale(locale, messages) {
      translate = createDockTranslator(locale, messages);
      gestures.cancel();
      surface.localize();
      refresh();
    },
    on: locations.on,
    canPerform(id, operation, wholeGroup = false) {
      if (!registry.keys.has(id)) return false;
      const ids = wholeGroup ? api.getGroupPanelIds(id) : [id];
      return ids.every(tab => panel(tab).capabilities?.[operation] !== false);
    },
    canDrop(id, target, wholeGroup = false) {
      const group = target.anchor ? findDockLeaf(layout, target.anchor) : undefined;
      const autoHide = target.autoHide || (group && target.anchor && target.side === 'center' && railEdge(group, target.anchor));
      if (id && (!api.canPerform(id, autoHide ? 'autoHide' : 'dock', wholeGroup) ||
          (target.anchor && group?.floatingTabs?.[target.anchor] && !surface.popouts.session(target.anchor) &&
            !api.canPerform(id, 'float', wholeGroup)))) return false;
      if (target.anchor && !group || group?.locked === 'no-drop-target' || group?.locked && target.side === 'center') return false;
      return config.canDrop?.(id, target, wholeGroup) !== false;
    },
    focusPanel(id) {
      if (!registry.keys.has(id)) return false;
      if (location(id)?.kind === 'autoHide') api.openFlyout(id);
      else api.activate(id);
      const tab = surface.tabElement(id);
      if (!tab?.getClientRects().length) return false;
      tab.focus({ preventScroll: true });
      return true;
    },
    focusNextPanel: (id, direction = 'next') => focusNeighbor(api, id, direction),
    getPanelLocation: location,
    getPopouts: () => surface.popouts.list(),
    openFlyout: id => surface.rails.openFlyout(id),
    closeFlyout: () => surface.rails.closeFlyout(),
    getOpenFlyout: () => surface.rails.opened,
    contributePanel(id, options) {
      const remove = registry.contribute(id, options);
      api.refreshPanels(id);
      return () => {
        if (remove() && !disposed && registry.keys.has(id)) api.refreshPanels(id);
      };
    },
    linkWorkspace: target => linkWorkspaces(api, target),
    transferGroupTo: (id, target, position) => transferGroup(api, id, target, position),
    getClosedPanels: () => [...closed.keys()],
    reopen(id) {
      const saved = closed.get(id);
      if (!saved) return false;
      const position = saved.position && registry.keys.has(saved.position.referencePanel) ? saved.position : undefined;
      api.addPanel({ ...saved, position });
      return registry.keys.has(id);
    },
    forgetClosedPanel(id) {
      if (closed.delete(id)) { cleanPanelObservers(id); registry.clearContributions(id); surface.release(id); releaseBorrowed(endpoint, id); refresh(); }
    },
    getPanelTitle(id) { if (closed.has(id)) return closed.get(id)?.title ?? id; return findDockLeaf(layout, id)?.tabNames?.[id] || panel(id).title || id; },
    getPanelHandle(id) {
      const observers = panelObservers.get(id) ?? new Set();
      const changes = ownerListeners.get(id) ?? new Set();
      panelObservers.set(id, observers);
      ownerListeners.set(id, changes);
      return createPanelHandle(id, () => lent.get(id)?.receiver.dock ?? api,
        () => lent.get(id)?.receiver.parts(id)?.body ?? surface.panelBody(id),
        listener => { changes.add(listener); return () => { changes.delete(listener); }; }, observers);
    },
    getPanelData(id) {
      return findDockLeaf(layout, id)?.tabData?.[id];
    },
    setPanelData(id, data) {
      const group = findDockLeaf(layout, id);
      if (disposed || !group || Object.is(group.tabData?.[id], data)) return;
      const previous = layout;
      const updated = { ...group, tabData: { ...group.tabData, [id]: data } };
      const next = updateDockLeaf(previous, id, () => updated);
      if (!events.allowsLayoutChange(previous, next) || layout !== previous || disposed) return;
      layout = next;
      surface.updatePanelData(id, data, group, updated);
      events.emit('panelDataChanged', { id, data });
      events.emit('groupChanged', { previous: group, group: updated });
      events.emit('layoutChanged', { previous, layout: next, dataOnly: true });
      config.onLayoutChange?.(next);
    },
    popoutGroup(id, bounds) {
      const result = disposed ? 'unavailable' : surface.popoutGroup(id, bounds);
      if (!disposed) events.emit('popoutResult', { id, result });
      return result;
    },
    returnPopoutTab(id) { surface.popouts.session(id)?.returnTab(id); },
    setPaneSize(id, size, axis = 'width') {
      if (!Number.isFinite(size) || size <= 0 || maximized || !['docked', 'floating', 'popout'].includes(location(id)?.kind ?? '')) return false;
      const next = surface.resizedLayout(id, size, axis);
      return !!next && (next === layout || !!commit(next));
    },
    getPanePanelIds(id) { return location(id)?.tabs ?? []; },
    closePane(id) { closePanels(api.getPanePanelIds(id)); },
    returnPopout(id) {
      surface.popouts.returnGroup(id);
    },
    showDialog(id) {
      if (id === null || findDockLeaf(layout, id)) present(id);
    },
    get layout() {
      return layout;
    },
    get options() {
      return options;
    },
    get canUndo() {
      return undo.length > 0;
    },
    get canRedo() {
      return redo.length > 0;
    },
    setOptions(patch) {
      const next = resolveAppearance(options, patch);
      if ((Object.keys(next) as (keyof DockAppearance)[]).every(key => next[key] === options[key])) return;
      gestures.cancel();
      surface.cancelResize();
      options = next;
      refresh();
      events.emit('optionsChanged', { options });
    },
    saveLayout({ includePopouts = false } = {}) {
      const snapshot = serializeDockLayout(layout);
      if (!includePopouts) return snapshot;
      const popouts = api.getPopouts().map(({ window, panelIds }) => ({
        panelIds, returnDocked: surface.popouts.session(panelIds[0])?.returnDocked || undefined,
        bounds: { x: window.screenX, y: window.screenY, width: window.innerWidth, height: window.innerHeight },
      }));
      return JSON.stringify({ ...JSON.parse(snapshot), popouts });
    },
    restoreLayout(snapshot, { restorePopouts = false, existingPanels = 'close', unavailablePanels = 'configured' } = {}) {
      let next: BrowserLayout = deserializeDockLayout(snapshot);
      if (unavailablePanels === 'skip' && config.panels) {
        for (const group of groupsOf(next)) for (const id of group.tabs) {
          const name = group.tabComponents?.[id] ?? config.resolveComponent?.(id) ?? id;
          if (!Object.prototype.hasOwnProperty.call(config.panels, name)) next = withoutPanel(next, id);
        }
      }
      if (existingPanels === 'keep') {
        for (const group of groupsOf(layout)) for (const id of group.tabs) if (!findDockLeaf(next, id)) {
          const reference = group.tabs.find(tab => findDockLeaf(next, tab));
          next = openPanel(next, { id, component: registry.keys.get(id), data: group.tabData?.[id], title: group.tabNames?.[id],
            position: reference ? { referencePanel: reference, direction: 'center' } : undefined });
        }
      }
      const saved = restorePopouts ? readWindowPlacements(snapshot, next) : [];
      function closeUnlistedPopouts() {
        for (const { panelIds } of api.getPopouts()) {
          const keep = saved.some(entry => entry.panelIds.length === panelIds.length &&
            entry.panelIds.every(id => panelIds.includes(id)));
          if (!keep) surface.popouts.session(panelIds[0])?.finish(true);
        }
      }
      if (!applyLayout(next, { onAccepted: restorePopouts ? closeUnlistedPopouts : undefined })) return;
      for (const { panelIds, bounds, returnDocked } of saved) {
        const anchor = panelIds[0];
        if (api.popoutGroup(anchor, bounds) !== 'opened') continue;
        const session = surface.popouts.session(anchor)!;
        session.returnDocked = returnDocked;
        for (const id of session.group.ids.slice())
          if (!panelIds.includes(id)) api.returnPopoutTab(id);
      }
    },
    setFixedBarVisible(id, visible) {
      surface.bars.setVisible(id, visible);
    },
    setFixedBarFolded(id, folded) {
      surface.bars.setFolded(id, folded);
    },
    refreshPanels(id) {
      for (const missing of registry.availablePlaceholders(id)) surface.release(missing);
      surface.invalidateHeaders(id);
      refresh();
    },
    getGroupPanelIds(id) {
      const group = findDockLeaf(layout, id);
      if (!group) return [];
      const edge = railEdge(group, id);
      const partition = surface.popouts.partition(group.groupId!);
      if (partition && !edge && !group.floatingTabs?.[id]) {
        return dockedGroup(surface.popouts.session(id) ? partition.child : partition.workspace).tabs.slice();
      }
      return edge ? railMembers(layout, edge) : [...groupMembers(group, id)];
    },
    getGroupElement(id) { return surface.groupElement(id); },
    setHighlightedPanels(ids) { surface.setHighlightedPanels(ids); },
    getTabElement(id) { return surface.tabElement(id); },
    getMenuElement(id, command) { return surface.menuElement(id, command); },
    syncLayout(next) {
      return next === layout || !!applyLayout(next, {
        remember: false,
        notify: false,
        onAccepted() { undo.length = redo.length = 0; },
      });
    },
    setLayout(next) {
      applyLayout(next);
    },
    ...createTabCommands(() => layout, commit, id => api.getPanePanelIds(id),
      (next, id) => applyLayout(next, { activation: id })),
    addTab: duplicateTab,
    addPanel(tab) {
      const { id, position } = tab;
      const target = position && findDockLeaf(layout, position.referencePanel);
      const capabilities = panel(id, tab.component ?? config.resolveComponent?.(id) ?? id).capabilities;
      if (target && position && !surface.popouts.session(position.referencePanel) &&
          (target.floatingTabs?.[position.referencePanel] && capabilities?.float === false ||
           position.direction === 'center' && railEdge(target, position.referencePanel) && capabilities?.autoHide === false)) return;
      if (position && editNativePane(id, position.referencePanel, position.direction, tab)) return;
      if (target && position && target.floatingTabs?.[position.referencePanel]) {
        const next = openPanel(layout, { ...tab, position: { ...position, direction: 'center' } });
        place(dockIntoFloat(next, createDockLeaf(id), position.referencePanel, position.direction), id);
        return;
      }
      const floating = !position && options.defaultPanelPlacement === 'floating' && capabilities?.float !== false;
      let next = openPanel(layout, tab, floating ? undefined : options.defaultDockEdge);
      if (floating) {
        const previousTab = groupsOf(layout)[0].activeTab;
        next = placeFloatingPanel(next, id, defaultBounds());
        if (previousTab) next = updateDockLeaf(next, id, group => ({ ...group, activeTab: previousTab }));
      } else if (target && position?.direction === 'center') {
        const edge = railEdge(target, position.referencePanel);
        if (edge) next = joinRailTab(next, id, position.referencePanel, edge);
      }
      place(next, id, position?.direction === 'center' ? position.referencePanel : undefined);
    },
    add(id, target) {
      if (config.panels) panel(id);
      if (!id) throw new Error('A panel needs a nonempty ID');
      if (target && findDockLeaf(layout, target)?.floatingTabs?.[target])
        return api.addPanel({ id, position: { referencePanel: target, direction: 'center' } });
      if (!target && !registry.keys.has(id)) return api.addPanel({ id });
      place(addDockTab(layout, target ?? groupsOf(layout)[0].activeTab, id), id, target);
    },
    close(id) {
      if (barIds.has(id)) return surface.bars.setVisible(id, false);
      if (registry.keys.has(id)) closePanels([id]);
    },
    closeGroup(id) {
      closePanels(api.getGroupPanelIds(id));
    },
    ...placements,
    moveGroup(id, target, side) {
      if (api.canDrop(id, { anchor: target, side }, true)) placements.moveGroup(id, target, side);
    },
    move(id, target, side, before) {
      if (id === target || !api.canDrop(id, { anchor: target, side })) return;
      if (!editNativePane(id, target, side, undefined, before)) placements.move(id, target, side, before);
    },
    maximize(id) {
      if (id && !api.canPerform(id, 'maximize', true)) return;
      surface.cancelResize();
      const group = id === null ? undefined : findDockLeaf(layout, id);
      maximized =
        !group || id === null
          ? null
          : Object.prototype.hasOwnProperty.call(group.floatingTabs ?? {}, id)
            ? { panel: id }
            : { group: group.groupId! };
      refresh();
      events.emit('maximizedChanged', { id: group ? id : null });
    },
    undo() {
      travel(undo, redo);
    },
    redo() {
      travel(redo, undo);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stopLocale?.();
      for (const id of panelObservers.keys()) cleanPanelObservers(id);
      disposeKeyboard();
      disposeExternal();
      const popouts = events.has('popoutClosed') ? surface.popouts.list() : [];
      gestures.dispose();
      closed.clear();
      registry.clearContributions();
      surface.dispose();
      unregisterEndpoint(endpoint);
      for (const popup of popouts) events.emit('popoutClosed', popup);
      events.clear();
      locations.clear();
      undo.length = redo.length = 0;
    },
  };
  let nextTab = 0;
  function duplicateTab(reference: string) {
    const component = registry.keys.get(reference);
    if (!component) return;
    let id: string;
    do {
      id = component + ':' + ++nextTab;
    } while (registry.keys.has(id) || barIds.has(id));
    api.addPanel({
      id,
      component,
      title: panel(reference).title ?? component,
      position: { referencePanel: reference, direction: 'center' },
    });
  }
  const allowDragEvent = workspaceDragPolicy(() => api, events);
  const surface = new DockSurfaceView(
    parent,
    { ...config, fixedBars, panel, closeBlockedReason: blocked, retained: id => closed.has(id) || lent.has(id), onAddTab: config.onAddTab ?? duplicateTab,
      changeBarState(id, state) {
        applyLayout({ ...layout, fixedBarState: { ...layout.fixedBarState, [id]: state } });
      },
    },
    api,
    {
      openDialog: present,
      onDialogReturned(id) {
        if (dialog !== id) return;
        dialog = null;
        if (!disposed) events.emit('dialogChanged', { id: null });
      },
      refresh,
      preview: next => surface.render(next, maximized, dialog, true),
      commit: next => commit(next, { fromResize: true }),
      dropGroupAtEdge(id, edge) {
        const next = findDockLeaf(layout, id)?.floatingTabs?.[id]
          ? returnFloatingLayout(layout, id, undefined, 'center', edge)
          : placeGroupAtEdge(layout, id, edge);
        place(next, id);
      },
      allowDrag: allowDragEvent,
      returnTab(id, accepted) {
        const next = updateDockLeaf(layout, id, home => ({
          ...(home.floatingTabs?.[id] ? clearPlacement(home, id) : home), activeTab: id, folded: false,
        }));
        applyLayout(next, { onAccepted: () => accepted(next) });
      },
    },
  );
  const endpoint: WorkspaceEndpoint = {
    dock: api, document: parent.ownerDocument, root: surface.root, preview: surface.dropPreview, links: new Set(), borrowed, lent,
    parts: id => surface.panelParts(id), definition: panel, component: id => registry.keys.get(id),
    prepare(next, outbound) {
      const apply = prepareLayout(next, { remember: false, outbound, transferring: true });
      return apply && (deferred => { undo.length = redo.length = 0; apply(deferred); });
    },
    discard(id) {
      if (closed.has(id)) { api.forgetClosedPanel(id); return; }
      const next = withoutPanel(layout, id);
      if (next !== layout) prepareLayout(next, { remember: false, outbound: [id], transferring: true, force: true })?.();
      borrowed.delete(id);
      undo.length = redo.length = 0;
    },
    forget(id) { cleanPanelObservers(id); registry.clearContributions(id); surface.release(id); },
    ownerChanged(id) { for (const listener of [...(ownerListeners.get(id) ?? [])]) listener(); },
    canReceive(id, position) {
      if (disposed || barIds.has(id) || closed.has(id)) return false;
      if (!position) return true;
      const leaf = findDockLeaf(layout, position.referencePanel);
      return !!leaf && leaf.locked !== 'no-drop-target' && !(leaf.locked && position.direction === 'center') &&
        location(position.referencePanel)?.kind === 'docked' &&
        config.canDrop?.(id, { anchor: position.referencePanel, side: position.direction }, true) !== false;
    },
  };
  registerEndpoint(endpoint);
  const disposeKeyboard = config.keyboardShortcuts === false ? () => {} : bindWorkspaceKeyboard(surface.root, api, allowDragEvent);
  const disposeExternal = bindExternalDrop(surface.root, surface.dropPreview, events);
  const gestures = bindWorkspaceGestures(surface, api, allowDragEvent, place, commit, refresh, () => { for (const other of endpoint.links) other.preview.clear(); });
  try {
    refresh();
    stopLocale = config.localeScope?.subscribe(locale => api.setLocale(locale, config.messages));
  } catch (error) {
    api.dispose();
    throw error;
  }
  return api;
}
