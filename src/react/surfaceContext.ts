/** Defines render leaf, render empty, and is fixed leaf used by surface context. */

import React from 'react';
import type { DockLeafProps, DockMinimumSizeResolver, LeafNode } from './types';
import type { MinimumSizeMap } from '../splitter/minimumSizes';
export interface DockSurfaceSlots {
  renderLeaf: (props: DockLeafProps) => React.ReactNode;
  renderEmpty?: () => React.ReactNode;
  isFixedLeaf?: (leaf: LeafNode) => boolean;
  onLayoutSizeChanged?: () => void;
  getPanelMinimumSize?: DockMinimumSizeResolver;
  rootRef: React.RefObject<HTMLDivElement | null>;
}
export const DockSurfaceContext = React.createContext<DockSurfaceSlots>(null!);
export const DockMinimumSizesContext = React.createContext<MinimumSizeMap | undefined>(undefined);
export const useDockSurface = () => React.useContext(DockSurfaceContext);
