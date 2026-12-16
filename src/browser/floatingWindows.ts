/** Provides cells for floating windows. */

import type { FloatingCell, FloatingWindow } from './floatingWindow';
import type { Maximized } from './surface';
import type { BrowserGroup } from './types';

export class FloatingWindows {
  private readonly items = new Map<string, FloatingWindow>();
  constructor(private readonly create: (key: string) => FloatingWindow) {}

  get(key: string) {
    return this.items.get(key);
  }

  update(all: readonly BrowserGroup[], maximized: Maximized) {
    const cells = new Map<string, FloatingCell>();
    const windows = new Set<string>();
    for (const home of all)
      for (const [stack, tree] of Object.entries(home.floatingLayouts ?? {})) {
        if (tree.type !== 'split') continue;
        const key = JSON.stringify([home.groupId, stack]);
        windows.add(key);
        let window = this.items.get(key);
        if (!window) {
          window = this.create(key);
          this.items.set(key, window);
        }
        const anchor = home.tabs.find((id) => home.floatingGroups?.[id] === stack)!;
        const expanded = !!maximized && 'panel' in maximized && home.floatingGroups?.[maximized.panel] === stack;
        window.update(tree, home, home.floatingTabs![anchor], expanded);
        for (const [tab, cell] of window.cells) cells.set(tab, cell);
      }
    for (const [key, window] of this.items)
      if (!windows.has(key)) {
        window.dispose();
        this.items.delete(key);
      }
    return cells;
  }

  cancelResize() {
    for (const window of this.items.values()) window.cancelResize();
  }

  dispose() {
    for (const window of this.items.values()) window.dispose();
    this.items.clear();
  }
}
