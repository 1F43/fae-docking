/** Calculates where dock windows can open within the workspace bounds. */

import { findDockLeaf } from '../DockTree';
import type { BrowserLayout, DockFloatBounds } from './types';

interface SavedWindow { panelIds: string[]; bounds: DockFloatBounds; returnDocked?: boolean }

export function readWindowPlacements(snapshot: string, layout: BrowserLayout): SavedWindow[] {
  const placements: unknown = JSON.parse(snapshot).popouts;
  if (placements === undefined) return [];
  if (!Array.isArray(placements)) throw new Error('Invalid saved pop-outs');
  const seen = new Set<string>();
  for (const placement of placements) {
    const ids: unknown = placement?.panelIds;
    const bounds = placement?.bounds;
    if (!Array.isArray(ids) || !ids.length || !bounds ||
        ![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite) ||
        bounds.width <= 0 || bounds.height <= 0 || (placement.returnDocked !== undefined && typeof placement.returnDocked !== 'boolean')) throw new Error('Invalid saved pop-out');
    const home = findDockLeaf(layout, ids[0]);
    for (const id of ids) {
      if (typeof id !== 'string' || !home?.tabs.includes(id) || seen.has(id)) throw new Error('Invalid saved pop-out tabs');
      seen.add(id);
    }
  }
  return placements;
}
