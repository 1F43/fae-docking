/** Connects dock tree, aligned resize, and geometry for pane size. */

import { findDockLeaf } from '../DockTree';
import { replaceResizeNodes } from '../splitter/alignedResize';
import type { arrange } from './geometry';
import type { BrowserLayout } from './types';

export function resizedPane(layout: BrowserLayout, measured: ReturnType<typeof arrange>, id: string,
  size: number, axis: 'width' | 'height') {
  if (!Number.isFinite(size) || size < 0) throw new RangeError('Pane size must be a nonnegative number of CSS pixels');
  const pane = measured.groups.find(item => item.group.tabs.includes(id));
  if (!pane || pane.group.folded) return;
  const offset = axis === 'width' ? 'x' : 'y';
  const start = pane.bounds[offset], end = start + pane.bounds[axis];
  for (const divider of measured.dividers) {
    if (divider.horizontal !== (axis === 'width') || !findDockLeaf(divider.node, id) || !divider.extent) continue;
    const before = Math.abs(end - divider.bounds[offset]) < 1;
    const after = Math.abs(start - divider.bounds[offset] - divider.bounds[axis]) < 1;
    if (!before && !after) continue;
    const delta = (size - pane.bounds[axis]) * (before ? 1 : -1);
    const ratio = Math.max(divider.min, Math.min(divider.max, divider.ratio + delta / divider.extent));
    return Math.abs(ratio - divider.ratio) < 1e-9 ? layout :
      replaceResizeNodes(layout, new Map([[divider.node, divider.replacement(ratio)]]));
  }
}
