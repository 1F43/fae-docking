/** Connects geometry and tab overflow for closed panels bar. */

import { position, type Bounds } from './geometry';
import { tabOverflow } from './tabOverflow';
import type { BrowserDock } from './types';

export class ClosedPanelsBar {
  private element?: HTMLElement;
  private tabs?: HTMLElement;
  private overflow?: ReturnType<typeof tabOverflow>;
  private buttons = new Map<string, HTMLButtonElement>();

  constructor(
    private readonly root: HTMLElement,
    private readonly dock: BrowserDock,
  ) {}

  arrange(area: Bounds, height: number, gap: number) {
    const ids = this.dock.options.showClosedPanels ? this.dock.getClosedPanels() : [];
    if (!ids.length) {
      this.dispose();
      return area;
    }
    if (!this.element) {
      const doc = this.root.ownerDocument;
      this.element = doc.createElement('div');
      this.element.className = 'ui-closed-panels';
      this.element.setAttribute('role', 'toolbar');
      this.tabs = doc.createElement('div');
      this.tabs.className = 'dock-tabs';
      this.overflow = tabOverflow(this.tabs, true, this.dock.translate);
      this.element.append(this.overflow.strip);
      this.root.append(this.element);
    }
    this.element.setAttribute('aria-label', this.dock.translate('Closed panels'));
    for (const [id, button] of this.buttons)
      if (!ids.includes(id)) {
        button.remove();
        this.buttons.delete(id);
      }
    for (const id of ids) {
      let button = this.buttons.get(id);
      if (!button) {
        button = this.root.ownerDocument.createElement('button');
        button.type = 'button';
        button.className = 'dock-tab';
        button.onclick = () => this.dock.reopen(id);
        this.tabs!.append(button);
        this.buttons.set(id, button);
      }
      const label = this.dock.getPanelTitle(id);
      if (button.textContent !== label) button.textContent = label;
      button.setAttribute('aria-label', this.dock.translate('Reopen {name}', { name: label }));
    }
    const extent = Math.min(height, area.height);
    position(this.element, { ...area, y: area.y + area.height - extent, height: extent });
    return { ...area, height: Math.max(0, area.height - extent - gap) };
  }
  dispose() {
    if (!this.element) return;
    this.overflow?.dispose();
    this.element.remove();
    this.buttons.clear();
    this.element = this.tabs = this.overflow = undefined;
  }
}
