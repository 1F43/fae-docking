/** Tracks which layout nodes belong to the React dock view. */

import { useMemo, useRef } from 'react';
import { collectDockTabIds, dedupeDockTabIds } from '../DockTree';
import { validateDockLayout } from '../DockSerialization';
import type { LayoutNode } from './types';

// Both trees are immutable. Unchanged branches were already validated. For
// activation/metadata/ratio edits, check only the changed path. New membership
// or topology still receives full duplicate/cycle/depth validation.
function preservesMembership(previous: LayoutNode, next: LayoutNode): boolean {
  if (previous === next) return true;
  if (!next || previous.type !== next.type) return false;
  if (previous.type === 'leaf' && next.type === 'leaf') {
    return next.tabs === previous.tabs && next.tabs.length > 0 && next.tabs.includes(next.activeTab);
  }
  return previous.type === 'split' && next.type === 'split'
    && (next.direction === 'row' || next.direction === 'column')
    && Number.isFinite(next.ratio) && next.ratio > 0 && next.ratio < 1
    && preservesMembership(previous.first, next.first) && preservesMembership(previous.second, next.second);
}

export interface DockLayoutMembership { layout: LayoutNode; panelIds: string[] }

// Duplicate panel IDs (e.g. from a host-side migration) are repaired by keeping
// the first occurrence instead of throwing during render and blanking the dock.
export function useDockLayoutMembership(layout: LayoutNode): DockLayoutMembership {
  const previous = useRef<{ input: LayoutNode; result: DockLayoutMembership } | null>(null);
  return useMemo(() => {
    const cached = previous.current;
    let result: DockLayoutMembership;
    if (cached && cached.result.layout === cached.input && preservesMembership(cached.input, layout)) {
      result = { layout, panelIds: cached.result.panelIds };
    } else {
      let valid = layout;
      try { validateDockLayout(layout); } catch (error) {
        valid = dedupeDockTabIds(layout);
        if (valid === layout) throw error;
        validateDockLayout(valid);
      }
      result = { layout: valid, panelIds: collectDockTabIds(valid) };
    }
    previous.current = { input: layout, result };
    return result;
  }, [layout]);
}
