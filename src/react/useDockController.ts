/** Connects React workspace state to panel placement, tab moves, and layout edits. */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collectDockTabIds, createDockLeaf, findDockLeaf, insertDockLeaf, removeDockLeaf, removeDockTab, updateDockLeaf } from '../DockTree';
import type { DockPolicy, DragCtx, DragItem, DropSide, LayoutNode, LeafNode } from './types';
import { usePanelCloseGuardRegistry } from './PanelCloseGuardContext';

const selectTabs = (source: LeafNode, tabs: string[]): LeafNode => ({ ...source, tabs, activeTab: tabs.includes(source.activeTab) ? source.activeTab : tabs[0] ?? '',
  tabNames: Object.fromEntries(tabs.filter(id => source.tabNames?.[id] !== undefined).map(id => [id, source.tabNames![id]])),
  tabLinkColors: Object.fromEntries(tabs.filter(id => source.tabLinkColors?.[id] !== undefined).map(id => [id, source.tabLinkColors![id]])) });
const mergeTabs = (target: LeafNode, source: LeafNode): LeafNode => ({ ...target, tabs: [...target.tabs, ...source.tabs], activeTab: source.activeTab,
  tabNames: { ...target.tabNames, ...source.tabNames }, tabLinkColors: { ...target.tabLinkColors, ...source.tabLinkColors } });

export function useDockController({ layout, onLayoutChange, policy = {}, rootRef }: {
  layout: LayoutNode; onLayoutChange: (layout: LayoutNode) => void; policy?: DockPolicy;
  rootRef: React.RefObject<HTMLDivElement | null>;
}) {
  const guards = usePanelCloseGuardRegistry();
  const layoutRef = useRef(layout), options = useRef({ onLayoutChange, policy, guards });
  layoutRef.current = layout; options.current = { onLayoutChange, policy, guards };
  const [dragItem, setDragItem] = useState<DragItem | null>(null);
  const drag = useRef<DragItem | null>(null);
  const restore = useRef<(() => void) | null>(null);
  const commitLayout = useCallback((next: LayoutNode) => {
    next = options.current.policy.normalizeLayout?.(next) ?? next;
    if (next === layoutRef.current) return;
    layoutRef.current = next;
    options.current.onLayoutChange(next);
  }, []);
  const endDrag = useCallback(() => { drag.current = null; setDragItem(null); restore.current?.(); restore.current = null; }, []);
  const start = useCallback((item: DragItem) => {
    const id = item.kind === 'tab' ? item.tabId : item.anchorTabId;
    if (options.current.policy.canDock?.(id) === false || !findDockLeaf(layoutRef.current, id)) return;
    restore.current?.();
    const body = rootRef.current?.ownerDocument.body;
    if (body) { const cursor = body.style.cursor, select = body.style.userSelect; body.style.cursor = 'grabbing'; body.style.userSelect = 'none';
      restore.current = () => { body.style.cursor = cursor; body.style.userSelect = select; }; }
    drag.current = item; setDragItem(item);
  }, [rootRef]);
  const move = useCallback((target: string | null, side: DropSide) => {
    const item = drag.current, root = layoutRef.current, p = options.current.policy;
    if (!item) return;
    const id = item.kind === 'tab' ? item.tabId : item.anchorTabId;
    const source = findDockLeaf(root, id), destination = target === null ? null : findDockLeaf(root, target);
    if (!source || p.canDock?.(id) === false || (target !== null && (!destination || p.canDock?.(target) === false))
      || (item.kind === 'panel' && source === destination) || (side === 'center' && source === destination)
      || (target === id)) { endDrag(); return; }
    const selected = (p.selectTabs ?? selectTabs)(source, item.kind === 'tab' ? [id] : source.tabs);
    const [remaining] = item.kind === 'tab' ? removeDockTab(root, id) : removeDockLeaf(root, id);
    let next: LayoutNode;
    if (target === null) {
      const first = side === 'left' || side === 'top';
      next = remaining ? { type: 'split', direction: side === 'left' || side === 'right' ? 'row' : 'column', ratio: first ? 0.25 : 0.75,
        first: first ? selected : remaining, second: first ? remaining : selected } : selected;
    } else {
      if (!remaining || !findDockLeaf(remaining, target)) { endDrag(); return; }
      next = side === 'center' || target === '' ? updateDockLeaf(remaining, target, leaf => (p.mergeTabs ?? mergeTabs)(leaf, selected))
        : insertDockLeaf(remaining, target, selected, side);
    }
    // Drop and close operations must not retain metadata belonging to moved tabs.
    const sourceTabs = new Set(source.tabs);
    const prune = (node: LayoutNode): LayoutNode => {
      if (node.type === 'leaf') return node.tabs.some(tab => sourceTabs.has(tab)) ? (p.selectTabs ?? selectTabs)(node, node.tabs) : node;
      const first = prune(node.first), second = prune(node.second);
      return first === node.first && second === node.second ? node : { ...node, first, second };
    };
    commitLayout(prune(next)); endDrag();
  }, [commitLayout, endDrag]);
  const close = useCallback((ids: string[]) => {
    const p = options.current.policy;
    const root = layoutRef.current, source = ids.length ? findDockLeaf(root, ids[0]) : null;
    if (!source) return;
    // Both callers close tabs from one group. Filter it once, rather than
    // rebuilding the tree and copying its metadata for every removed tab.
    const remaining = new Set(source.tabs);
    let reason: string | null = null, blocked = 0, closed = 0;
    for (const id of ids) {
      const guard = options.current.guards.getBlockedReason(id);
      if (p.canClose?.(id) === false || guard) { blocked++; reason ??= guard; continue; }
      if (remaining.delete(id)) { closed++; p.onClosed?.(id); }
    }
    if (closed) {
      const tabs = source.tabs.filter(id => remaining.has(id));
      const next = tabs.length
        ? updateDockLeaf(root, source.tabs[0], leaf => (p.selectTabs ?? selectTabs)({ ...leaf, tabs,
          activeTab: remaining.has(leaf.activeTab) ? leaf.activeTab : tabs[0] }, tabs))
        : removeDockLeaf(root, source.tabs[0])[0];
      commitLayout(next ?? createDockLeaf<string, {}>([]));
    }
    if (blocked) p.onCloseBlocked?.({ closed, blocked, reason });
  }, [commitLayout]);
  const addTab = useCallback((anchor: string, id: string) => {
    const root = layoutRef.current;
    if (!findDockLeaf(root, anchor)) return;
    const existing = findDockLeaf(root, id);
    if (existing) { drag.current = { kind: 'tab', tabId: id }; move(anchor, 'center'); return; }
    commitLayout(updateDockLeaf(root, anchor, leaf => ({ ...leaf, tabs: [...leaf.tabs, id], activeTab: id })));
  }, [commitLayout, move]);
  const actions = useRef<DragCtx>(null!);
  if (!actions.current) actions.current = {
    dragItem: null, startPanelDrag: id => start({ kind: 'panel', anchorTabId: id }), startTabDrag: id => start({ kind: 'tab', tabId: id }),
    dropOnSide: (id, side) => move(id, side), dropOnTabBar: id => move(id, 'center'), dropOnCenter: id => move(id, 'center'), endDrag,
    closeTab: id => close([id]), closeLeaf: id => close(findDockLeaf(layoutRef.current, id)?.tabs ?? []), addTab,
    addNewPanel: (anchor, type) => {
      const existing = collectDockTabIds(layoutRef.current);
      let id = options.current.policy.createPanelId?.(type, existing) ?? type;
      if (!options.current.policy.createPanelId) { const used = new Set(existing); let n = 2; while (used.has(id)) id = `${type}:${n++}`; }
      addTab(anchor, id);
    },
    renameTab: (id, name) => commitLayout(updateDockLeaf(layoutRef.current, id, leaf => {
      if ((leaf.tabNames?.[id] ?? '') === name.trim()) return leaf;
      const tabNames = { ...leaf.tabNames }; if (name.trim()) tabNames[id] = name.trim(); else delete tabNames[id];
      return { ...leaf, tabNames };
    })),
  };
  useEffect(() => {
    if (!dragItem) return;
    const root = rootRef.current, doc = root?.ownerDocument, view = doc?.defaultView;
    if (!root || !doc || !view) return;
    const up = (e: PointerEvent) => {
      if (!drag.current) return;
      const hit = doc.elementFromPoint?.(e.clientX, e.clientY)?.closest<HTMLElement>('[data-dock-drop]');
      if (hit && root.contains(hit)) move(hit.dataset.dockAnchor ?? '', hit.dataset.dockDrop as DropSide);
      else {
        for (const zone of root.querySelectorAll<HTMLElement>('[data-freed-space-anchor]')) {
          const r = zone.getBoundingClientRect();
          if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { move(zone.dataset.freedSpaceAnchor!, 'bottom'); return; }
        }
        endDrag();
      }
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') endDrag(); };
    view.addEventListener('pointerup', up); view.addEventListener('blur', endDrag);
    doc.addEventListener('pointercancel', endDrag); doc.addEventListener('keydown', key);
    return () => { view.removeEventListener('pointerup', up); view.removeEventListener('blur', endDrag); doc.removeEventListener('pointercancel', endDrag); doc.removeEventListener('keydown', key); };
  }, [dragItem, endDrag, move, rootRef]);
  useEffect(() => () => { restore.current?.(); drag.current = null; }, []);
  const dragValue = useMemo(() => ({ ...actions.current, dragItem }), [dragItem]);
  return { layoutRef, commitLayout, dragValue, dropOnBackground: useCallback((side: DropSide) => move(null, side), [move]) };
}
