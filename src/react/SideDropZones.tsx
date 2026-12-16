/** Renders side drop zones in React with all leaves folded and first leaf key. */

import React from 'react';
import { TAB_BAR_H } from '../splitter/layoutConstants';
import type { DropSide, LayoutNode } from './types';

export function allLeavesFolded(node: LayoutNode, folded: Set<string>): boolean {
  if (!node || typeof node !== 'object' || !('type' in node)) return false;
  if (node.type === 'leaf') return folded.has(node.tabs[0]);
  if (!node.first || !node.second) return false;
  return allLeavesFolded(node.first, folded) && allLeavesFolded(node.second, folded);
}

/** The first leaf's tabs[0] in the subtree — used as FreedSpaceZone anchor. */
export function firstLeafKey(node: LayoutNode): string {
  if (!node || typeof node !== 'object' || !('type' in node)) return '';
  if (node.type === 'leaf') return node.tabs[0];
  if (!node.first) return '';
  return firstLeafKey(node.first);
}

export const SIDE_ZONES: { side: DropSide; hit: React.CSSProperties; highlight: React.CSSProperties }[] = [
  { side: 'left',
    hit:       { position: 'absolute', left: 0, top: 0, width: '20%', height: '100%' },
    highlight: { position: 'absolute', left: 0, top: 0, width: '50%', height: '100%' } },
  { side: 'right',
    hit:       { position: 'absolute', right: 0, top: 0, width: '20%', height: '100%' },
    highlight: { position: 'absolute', right: 0, top: 0, width: '50%', height: '100%' } },
  { side: 'top',
    hit:       { position: 'absolute', left: '20%', top: TAB_BAR_H, width: '60%', height: '20%' },
    highlight: { position: 'absolute', left: 0, top: 0, width: '100%', height: '50%' } },
  { side: 'bottom',
    hit:       { position: 'absolute', left: '20%', bottom: 0, width: '60%', height: '20%' },
    highlight: { position: 'absolute', left: 0, bottom: 0, width: '100%', height: '50%' } },
];
