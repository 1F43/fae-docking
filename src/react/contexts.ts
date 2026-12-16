/** Defines React contexts shared by the docking components. */

import { createContext, useContext } from 'react';
import type { DragCtx, FoldCtx } from './types';
export const DragContext = createContext<DragCtx>(null!);
export const FoldContext = createContext<FoldCtx>({ folded: new Set(), toggle: () => {} });
export const useDragCtx = () => useContext(DragContext);
export const useFoldCtx = () => useContext(FoldContext);
