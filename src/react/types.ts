/** Defines react types fields for drag item, start panel drag, and start tab drag. */

import type React from 'react';
import type { DropSide, LayoutNode, LeafNode } from '../splitter/types';

export type { DockTabMetadata, LayoutNode, LeafNode, SplitNode, PanelId, DropSide, DockMinimumSize, DockMinimumSizeResolver } from '../splitter/types';

export type DragItem = { kind: 'panel'; anchorTabId: string } | { kind: 'tab'; tabId: string };
export interface DragCtx {
  dragItem: DragItem | null;
  startPanelDrag: (id: string) => void;
  startTabDrag: (id: string) => void;
  dropOnSide: (id: string, side: DropSide) => void;
  dropOnTabBar: (id: string) => void;
  dropOnCenter: (id: string) => void;
  endDrag: () => void;
  closeTab: (id: string) => void;
  closeLeaf: (id: string) => void;
  addTab: (anchor: string, id: string) => void;
  addNewPanel: (anchor: string, type: string) => void;
  renameTab: (id: string, name: string) => void;
}
export interface FoldCtx { folded: Set<string>; toggle: (key: string) => void; }
export interface DockLeafProps {
  node: LeafNode; labels: Record<string, string>;
  onUpdateNode: (node: LeafNode) => void;
  layoutRef?: React.MutableRefObject<LayoutNode>;
}
/** `reason` is the first panel close-guard reason; null when only `canClose` blocked the close. */
export interface DockCloseBlocked { closed: number; blocked: number; reason: string | null; }
export interface DockPolicy {
  canDock?: (id: string) => boolean;
  canClose?: (id: string) => boolean;
  onClosed?: (id: string) => void;
  onCloseBlocked?: (result: DockCloseBlocked) => void;
  createPanelId?: (type: string, existing: string[]) => string;
  normalizeLayout?: (layout: LayoutNode) => LayoutNode;
  /** Preserve application metadata when a group is split, moved, or merged. */
  selectTabs?: (leaf: LeafNode, tabs: string[]) => LeafNode;
  mergeTabs?: (target: LeafNode, source: LeafNode) => LeafNode;
}
