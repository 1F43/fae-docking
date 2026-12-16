/** Mounts the browser tab bar in React and forwards tabs and anchor tab ID. */

import { navigationIndex, navigationKey } from '@fae-suite/core/navigation';
import { attachInlineRename } from '@fae-suite/core/tabs';
import { attachScrollArea } from '@fae-suite/core/scroll';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDragCtx } from './contexts';
import { useDragThreshold } from './useDragThreshold';
import { TAB_BAR_H } from '../splitter/layoutConstants';
import { useDockText } from './LocaleProvider';

export interface TabBarProps {
  tabs: string[]; activeTab: string; labels?: Record<string, string>; onActivate: (id: string) => void;
  anchorTabId: string; showMergeTarget: boolean; extraRight?: React.ReactNode; isFolded?: boolean;
  onFoldToggle?: () => void; onTabContextMenu?: (id: string, x: number, y: number) => void;
  onBarContextMenu?: (x: number, y: number) => void; tabLinkColors?: Record<string, string>; tabNames?: Record<string, string>;
  editingTabId?: string | null; onEditingTabIdChange?: (id: string | null) => void;
  getLabel: (id: string) => string; allowDocking?: boolean; highlighted?: boolean;
  renderOverflow?: (children: React.ReactNode) => React.ReactNode;
}
export function TabBar({ tabs, activeTab, onActivate, anchorTabId, showMergeTarget, extraRight, isFolded, onFoldToggle,
  onTabContextMenu, onBarContextMenu, tabLinkColors, tabNames, editingTabId, onEditingTabIdChange, getLabel,
  allowDocking = true, highlighted, renderOverflow }: TabBarProps) {
  const defaultOverflow = !renderOverflow;
  const scrollFrame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = scrollFrame.current;
    const tabs = frame?.firstElementChild;
    if (frame && tabs) return attachScrollArea(frame, tabs as HTMLElement, {
      axis: 'x', observeContent: true, measureOnMount: !frame.ownerDocument.defaultView?.ResizeObserver,
    });
  }, [defaultOverflow]);
  const { dragItem, startTabDrag, startPanelDrag, dropOnTabBar, dropOnCenter, renameTab } = useDragCtx();
  const beginGesture = useDragThreshold(), text = useDockText();
  const [localEdit, setLocalEdit] = useState<string | null>(null);
  const editing = editingTabId === undefined ? localEdit : editingTabId;
  const input = useRef<HTMLInputElement>(null), bar = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const label = (id: string) => tabNames?.[id]?.trim() || getLabel(id) || id;
  const edit = (id: string | null) => {
    if (editingTabId === undefined) setLocalEdit(id);
    onEditingTabIdChange?.(id);
  };
  const finish = useRef<(value: string | null) => void>(() => {});
  useLayoutEffect(() => {
    finish.current = value => {
      if (editing && value) renameTab(editing, value);
      edit(null);
    };
  });
  useLayoutEffect(() => {
    if (editingTabId !== undefined) setLocalEdit(editingTabId);
  }, [editingTabId]);
  useLayoutEffect(() => {
    if (editing && input.current) return attachInlineRename(input.current, value => finish.current(value));
  }, [editing]);
  const tabElements = tabs.map((id, index) => <div key={id} className="app-tab dock-tab" role="tab" aria-selected={id === activeTab}
    tabIndex={id === activeTab ? 0 : -1} data-dock-tab={id}
    onContextMenu={e => { e.preventDefault(); e.stopPropagation(); onTabContextMenu?.(id, e.clientX, e.clientY); }}
    onDoubleClick={() => edit(id)}
    onPointerDown={e => { if (editing === id) return; if (!allowDocking) { onActivate(id); return; } beginGesture(e, () => startTabDrag(id), () => onActivate(id)); }}
    onKeyDown={e => {
      if (editing === id || e.defaultPrevented || e.nativeEvent.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
      const rtl = e.currentTarget.ownerDocument.defaultView?.getComputedStyle(e.currentTarget).direction === 'rtl';
      const next = navigationIndex(navigationKey(e.key, false, rtl), index, tabs.length);
      if (next !== undefined) { e.preventDefault(); onActivate(tabs[next]); const elements = bar.current?.querySelectorAll<HTMLElement>('[role="tab"]'); elements?.[next]?.focus(); elements?.[next]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onActivate(id); }
      if (e.key === 'F2') { e.preventDefault(); edit(id); }
    }} style={{ padding: 'calc(var(--space-2) + var(--space-half)) var(--space-7)', fontSize: 'var(--font-size)', cursor: 'pointer', touchAction: 'none',
      color: id === activeTab ? 'var(--text-primary)' : 'var(--text-secondary)', whiteSpace: 'nowrap',
      borderBottom: id === activeTab ? `var(--indicator-width) solid ${tabLinkColors?.[id] ?? 'var(--accent-color)'}` : 'var(--indicator-width) solid transparent' }}>
    {editing === id ? <input ref={input} aria-label={text.tabName} defaultValue={label(id)}
      onInput={e => { e.currentTarget.style.width = Math.max(4, e.currentTarget.value.length + 1) + 'ch'; }}
      style={{ width: Math.max(4, label(id).length + 1) + 'ch', maxWidth: '100%', color: 'inherit', font: 'inherit', background: 'var(--surface-elevated)', border: 'var(--border-width) solid var(--border-color)' }} /> : label(id)}
  </div>);
  return <div ref={bar} className="dock-header" onContextMenu={e => { e.preventDefault(); onBarContextMenu?.(e.clientX, e.clientY); }}
    style={{ display: 'flex', alignItems: 'stretch', flexShrink: 0, position: 'relative', zIndex: 110, height: TAB_BAR_H,
      borderBottom: 'var(--border-width) solid var(--border-color)', background: highlighted ? 'var(--dock-highlight, var(--selection-highlight-bg))' : 'var(--surface-secondary)' }}>
    {renderOverflow ? renderOverflow(<div role="tablist" style={{ display: 'flex' }}>{tabElements}</div>)
      : <div ref={scrollFrame} className="ui-tab-scroll-frame"><div role="tablist" className="dock-tabs">{tabElements}</div></div>}
    {extraRight ? <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', padding: '0 var(--space-2)', flexShrink: 0 }}>{extraRight}</div> : null}
    {onFoldToggle ? <button type="button" onClick={onFoldToggle} data-ui-tooltip={isFolded ? text.expandPanel : text.collapsePanel} aria-label={isFolded ? text.expandPanel : text.collapsePanel} style={{ width: 'var(--control-size-mini)' }}>{isFolded ? '▼' : '▲'}</button> : null}
    {allowDocking ? <div className="dock-drag-handle" aria-label={text.dragPanel} data-ui-tooltip={text.dragPanel}
      onPointerDown={e => beginGesture(e, () => startPanelDrag(tabs[0]))}
      style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', padding: '0 var(--space-5)', touchAction: 'none' }}>
      {[0, 1, 2].map(i => <div key={i} className="dock-drag-dot" style={{ width: 'var(--dock-drag-dot-size)', height: 'var(--dock-drag-dot-size)', borderRadius: 'var(--round-radius)', background: 'currentColor' }} />)}
    </div> : null}
    {showMergeTarget ? <div data-dock-header-merge-target="true" data-dock-drop="center" data-dock-anchor={anchorTabId}
      className={`dock-header-merge${hovered ? ' dock-header-merge--active' : ''}`}
      onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
      onPointerUp={e => { e.preventDefault(); e.stopPropagation(); if (dragItem?.kind === 'tab') dropOnTabBar(anchorTabId); else dropOnCenter(anchorTabId); }}
    >
      {hovered ? <span className="dock-header-merge-label">{text.merge}</span> : null}
    </div> : null}
  </div>;
}
