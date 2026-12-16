/** Connects folded panel state and its controls to the React dock workspace. */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { collectDockTabIds } from '../DockTree';
import type { LayoutNode } from './types';
export function useDockFolding(layout: LayoutNode, panelIds?: readonly string[]) {
  const [folded, setFolded] = useState(new Set<string>());
  const toggle = useCallback((key: string) => setFolded(previous => {
    const next = new Set(previous); if (next.has(key)) next.delete(key); else next.add(key); return next;
  }), []);
  useEffect(() => {
    setFolded(previous => {
      if (!previous.size) return previous;
      const live = new Set(panelIds ?? collectDockTabIds(layout));
      const next = new Set([...previous].filter(id => live.has(id)));
      return next.size === previous.size ? previous : next;
    });
  }, [panelIds ?? layout]);
  return useMemo(() => ({ folded, toggle }), [folded, toggle]);
}
