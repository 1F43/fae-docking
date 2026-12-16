/** Provides dock tab metadata, layout node, and leaf node for splitter types. */

import type { DockLayoutNode, DockLeafNode, DockSplitNode, DockDropSide } from '../DockTree';

export interface DockTabMetadata { tabNames?: Record<string, string>; tabLinkColors?: Record<string, string>; }
export type LayoutNode = DockLayoutNode<string, DockTabMetadata>;
export type LeafNode = DockLeafNode<string, DockTabMetadata>;
export type SplitNode = DockSplitNode<string, DockTabMetadata>;
export type PanelId = string;
export type DropSide = DockDropSide;
/** Minimum outer docked-panel size in CSS pixels, including its header/chrome. */
export interface DockMinimumSize { width?: number; height?: number; }
export type DockMinimumSizeResolver = (panelId: PanelId) => DockMinimumSize | undefined;
