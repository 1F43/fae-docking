/** Tracks and applies highlight feedback to panels when the workspace requests attention. */

import type { PanelHosts } from './panels';
import type { DockSurfaceView } from './surface';

export class PanelHighlights {
  ids: readonly string[] = [];
  private elements = new Set<HTMLElement>();

  update(ids: readonly string[], surface: Pick<DockSurfaceView, 'tabElement' | 'groupElement'>, hosts: PanelHosts) {
    this.ids = ids;
    const next = new Set<HTMLElement>();
    for (const id of ids) {
      const tab = surface.tabElement(id);
      if (tab) next.add(tab);
      const active = tab?.closest<HTMLElement>('header[data-anchor]')?.dataset.anchor ?? id;
      const host = hosts.get(active);
      if (host?.visible) next.add(host.scrollFrame);
      if (!tab && !host) {
        const bar = surface.groupElement(id);
        if (bar) next.add(bar);
      }
    }
    for (const el of this.elements) if (!next.has(el)) el.removeAttribute('data-dock-highlighted');
    for (const el of next) if (!this.elements.has(el)) el.dataset.dockHighlighted = '';
    this.elements = next;
  }
}
