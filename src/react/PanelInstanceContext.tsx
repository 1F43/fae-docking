/** Renders panel instance context in React and forwards panel instance host and panel instance registry events to the caller. */

import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { RelocatedView } from './RelocatedView';
import { PanelVisibilityProvider } from './PanelVisibilityContext';

export interface PanelInstanceEntry<T = unknown> {
  target: HTMLElement | null; node: React.ReactNode; visible: boolean;
  headerControls: React.ReactNode; contextMenuItems: readonly T[]; title: string | null;
}
const EMPTY_ITEMS: readonly unknown[] = [];
const EMPTY: PanelInstanceEntry = Object.freeze({ target: null, node: null, visible: false, headerControls: null, contextMenuItems: EMPTY_ITEMS, title: null });
const FIELDS = { target: 1, node: 2, visible: 4, headerControls: 8, contextMenuItems: 16, title: 32 };
const ALL_FIELDS = 63, CONTENT_FIELDS = 7;

/** One entry and keyed subscribers per live panel; no global entries-object publication. */
export class PanelInstanceStore {
  private entries = new Map<string, PanelInstanceEntry>();
  private listeners = new Map<string, Map<() => void, number>>();
  get = (id: string): PanelInstanceEntry => this.entries.get(id) ?? EMPTY;
  subscribe = (id: string, listener: () => void, fields = ALL_FIELDS) => {
    let set = this.listeners.get(id);
    if (!set) this.listeners.set(id, set = new Map());
    set.set(listener, fields);
    return () => { set!.delete(listener); if (!set!.size && this.listeners.get(id) === set) this.listeners.delete(id); };
  };
  private update(id: string, patch: Partial<PanelInstanceEntry>) {
    const previous = this.get(id);
    let changed = 0;
    for (const key in patch) {
      const field = key as keyof PanelInstanceEntry;
      if (previous[field] !== patch[field]) changed |= FIELDS[field];
    }
    if (!changed) return;
    const next = { ...previous, ...patch };
    // Clearing the last registration must not retain a closed ID or its React tree.
    if (!next.target && next.node == null && !next.headerControls && !next.title && !next.contextMenuItems.length) this.entries.delete(id);
    else this.entries.set(id, next);
    this.listeners.get(id)?.forEach((fields, fn) => { if (fields & changed) fn(); });
  }
  registerTarget = (id: string, target: HTMLElement | null) => this.update(id, { target });
  registerNode = (id: string, node: React.ReactNode, visible: boolean) => this.update(id, { node, visible });
  registerMount = (id: string, target: HTMLElement, node: React.ReactNode, visible: boolean) => this.update(id, { target, node, visible });
  registerHeaderControls = (id: string, headerControls: React.ReactNode) => this.update(id, { headerControls });
  registerContextMenuItems = (id: string, contextMenuItems: readonly unknown[]) => this.update(id, { contextMenuItems });
  registerTitle = (id: string, title: string | null) => this.update(id, { title });
  removeInstance = (id: string) => { if (this.entries.delete(id)) this.listeners.get(id)?.forEach((_, fn) => fn()); };
  retain = (ids: readonly string[]) => {
    const live = new Set(ids);
    for (const id of this.entries.keys()) if (!live.has(id)) this.removeInstance(id);
  };
  getDiagnostics = () => ({ entries: this.entries.size, subscriptionKeys: this.listeners.size,
    subscribers: Array.from(this.listeners.values()).reduce((n, listeners) => n + listeners.size, 0) });
  dispose = () => { this.entries.clear(); this.listeners.clear(); };
}

const PanelInstanceContext = createContext<PanelInstanceStore | null>(null);
const ViewportVisibility = createContext(true);
export function PanelInstanceProvider({ children, visible = true }: { children: React.ReactNode; visible?: boolean }) {
  const [store] = useState(() => new PanelInstanceStore());
  const generation = React.useRef(0);
  useEffect(() => {
    const current = ++generation.current;
    // A microtask distinguishes actual destruction from React's StrictMode effect replay.
    return () => queueMicrotask(() => { if (generation.current === current) store.dispose(); });
  }, [store]);
  return <PanelInstanceContext.Provider value={store}><ViewportVisibility.Provider value={visible}>{children}</ViewportVisibility.Provider></PanelInstanceContext.Provider>;
}
export function usePanelInstanceRegistry() {
  const store = useContext(PanelInstanceContext);
  if (!store) throw new Error('Panel instances require PanelInstanceProvider');
  return store;
}
export function usePanelEntry<T = unknown>(id: string): PanelInstanceEntry<T> {
  const store = usePanelInstanceRegistry();
  const subscribe = useCallback((listener: () => void) => store.subscribe(id, listener), [store, id]);
  const snapshot = useCallback(() => store.get(id), [store, id]);
  return useSyncExternalStore(subscribe, snapshot, snapshot) as PanelInstanceEntry<T>;
}
/** Subscribe only to this leaf's panels, with a cached aggregate snapshot. */
export function usePanelEntries<T = unknown>(ids: readonly string[]): Record<string, PanelInstanceEntry<T>> {
  const store = usePanelInstanceRegistry();
  const selection = useMemo(() => {
    const keys = Array.from(new Set(ids));
    let snapshot: Record<string, PanelInstanceEntry> = Object.create(null), dirty = true;
    return {
      subscribe(listener: () => void) {
        dirty = true;
        const changed = () => { dirty = true; listener(); };
        const releases = keys.map(id => store.subscribe(id, changed));
        return () => releases.forEach(fn => fn());
      },
      getSnapshot() {
        if (dirty) {
          if (keys.some(id => snapshot[id] !== store.get(id))) snapshot = Object.fromEntries(keys.map(id => [id, store.get(id)]));
          dirty = false;
        }
        return snapshot;
      },
    };
  }, [store, ids]);
  return useSyncExternalStore(selection.subscribe, selection.getSnapshot, selection.getSnapshot) as Record<string, PanelInstanceEntry<T>>;
}

/** Titles for the tab strip and controls for its active tab, independent of content. */
export function usePanelChrome(ids: readonly string[], activeId: string) {
  const store = usePanelInstanceRegistry();
  const selection = useMemo(() => {
    let titles: Record<string, string | null> = Object.create(null);
    let snapshot = { titles, headerControls: null as React.ReactNode }, dirty = true;
    return {
      subscribe(listener: () => void) {
        dirty = true;
        const changed = () => { dirty = true; listener(); };
        const releases = ids.map(id => store.subscribe(id, changed, FIELDS.title | (id === activeId ? FIELDS.headerControls : 0)));
        return () => releases.forEach(release => release());
      },
      getSnapshot() {
        if (dirty) {
          if (ids.some(id => titles[id] !== store.get(id).title)) titles = Object.fromEntries(ids.map(id => [id, store.get(id).title]));
          const headerControls = store.get(activeId).headerControls;
          if (titles !== snapshot.titles || headerControls !== snapshot.headerControls) snapshot = { titles, headerControls };
          dirty = false;
        }
        return snapshot;
      },
    };
  }, [store, ids, activeId]);
  return useSyncExternalStore(selection.subscribe, selection.getSnapshot, selection.getSnapshot);
}

function usePanelContent(id: string) {
  const store = usePanelInstanceRegistry();
  const selection = useMemo(() => {
    let snapshot: Pick<PanelInstanceEntry, 'target' | 'node' | 'visible'> = { target: null, node: null, visible: false };
    return {
      subscribe: (listener: () => void) => store.subscribe(id, listener, CONTENT_FIELDS),
      getSnapshot() {
        const entry = store.get(id);
        if (entry.target !== snapshot.target || entry.node !== snapshot.node || entry.visible !== snapshot.visible)
          snapshot = { target: entry.target, node: entry.node, visible: entry.visible };
        return snapshot;
      },
    };
  }, [store, id]);
  return useSyncExternalStore(selection.subscribe, selection.getSnapshot, selection.getSnapshot);
}
export function usePanelContextMenuItems<T>(id: string, items: readonly T[]) {
  const store = usePanelInstanceRegistry();
  useEffect(() => { store.registerContextMenuItems(id, items); }, [store, id, items]);
  useEffect(() => () => store.registerContextMenuItems(id, EMPTY_ITEMS), [store, id]);
}
export function usePanelHeaderControls(id: string | undefined, controls: React.ReactNode) {
  const store = useContext(PanelInstanceContext);
  useEffect(() => { if (store && id) store.registerHeaderControls(id, controls); }, [store, id, controls]);
  useEffect(() => () => { if (store && id) store.registerHeaderControls(id, null); }, [store, id]);
}
export function usePanelTitle(id: string, title: string | null) {
  const store = usePanelInstanceRegistry();
  useEffect(() => { store.registerTitle(id, title); }, [store, id, title]);
  useEffect(() => () => store.registerTitle(id, null), [store, id]);
}
export const PanelInstanceMount = React.memo(function PanelInstanceMount({ panelId, node, visible }: { panelId: string; node?: React.ReactNode; visible: boolean }) {
  const store = usePanelInstanceRegistry();
  const viewportVisible = useContext(ViewportVisibility);
  const effectiveVisible = viewportVisible && visible;
  const targetRef = React.useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (targetRef.current) store.registerMount(panelId, targetRef.current, node, effectiveVisible); }, [store, panelId, node, effectiveVisible]);
  useLayoutEffect(() => () => store.registerTarget(panelId, null), [store, panelId]);
  return <div ref={targetRef} data-panel-instance-host={panelId} style={{ flex: 1, minHeight: 0, minWidth: 0, height: '100%', display: effectiveVisible ? 'flex' : 'none', flexDirection: 'column' }} />;
});
export const PanelInstanceRegistry = React.memo(function PanelInstanceRegistry({ panelIds, renderPanel, lazyMount = false }: {
  panelIds: string[]; renderPanel?: (panelId: string) => React.ReactNode; lazyMount?: boolean;
}) {
  const store = usePanelInstanceRegistry();
  useEffect(() => { store.retain(panelIds); }, [store, panelIds]);
  return <div data-panel-instance-registry="true" style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }}>
    {panelIds.map((id) => <PanelInstanceHost key={id} panelId={id} renderPanel={renderPanel} lazyMount={lazyMount} />)}
  </div>;
});
const PanelInstanceHost = React.memo(function PanelInstanceHost({ panelId, renderPanel, lazyMount }: {
  panelId: string; renderPanel?: (panelId: string) => React.ReactNode; lazyMount: boolean;
}) {
  const entry = usePanelContent(panelId);
  const mounted = React.useRef(false);
  if (entry.target && (!lazyMount || entry.visible)) mounted.current = true;
  const shouldMount = mounted.current;
  const content = useMemo(() => shouldMount ? (renderPanel ? renderPanel(panelId) : entry.node) : null, [shouldMount, renderPanel, panelId, entry.node]);
  return shouldMount ? <RelocatedView target={entry.target} legacy><PanelVisibilityProvider visible={entry.visible}>
    {content}
  </PanelVisibilityProvider></RelocatedView> : null;
});
