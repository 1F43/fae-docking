/** Manages pointer gestures, click actions, and keyboard navigation for edge rails. */

import { bindTabOverflow } from './tabOverflow';
import { bindPanelMenu } from './panelMenu';
import { dockEdges } from './layout';
import { position, type Bounds } from './geometry';
import type { BrowserLayout, DockEdge } from './types';
import { layoutFlyout } from './flyoutResize';

export interface RailTab {
  id: string;
  title: string;
  edge: DockEdge;
  color?: string;
  minimum?: number;
}

interface RailTarget {
  id: string;
  bounds: Bounds;
}

function contains(box: Bounds, x: number, y: number) {
  return x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
}

export class EdgeRails {
  private readonly menus = new Map<string, ReturnType<typeof bindPanelMenu>>();
  private readonly lanes = new Map<DockEdge, RailTarget>();
  private flyout?: RailTarget;
  private held = false;
  private readonly bars = new Map<DockEdge, HTMLElement>();
  private readonly strips = new Map<DockEdge, { viewport: HTMLElement; dispose?: () => void; arrows?: boolean }>();
  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly events = new AbortController();
  private timer?: number;
  private openId?: string;

  constructor(
    private root: HTMLElement,
    private refresh: () => void,
    translate: (key: string) => string,
    private readonly dock: import('./types').BrowserDock,
    private readonly contextMenu: import('./types').DockMenuProvider,
    private readonly canClose: (id: string) => boolean,
  ) {
    for (const edge of dockEdges) {
      const bar = root.ownerDocument.createElement('nav');
      bar.className = 'ui-edge-rail';
      bar.dataset.edge = edge;
      bar.setAttribute('aria-label', translate(edge + ' auto-hidden panels'));
      bar.hidden = true;
      const viewport = root.ownerDocument.createElement('div');
      viewport.className = 'ui-rail-tabs';
      bar.append(viewport);
      this.strips.set(edge, { viewport });
      root.append(bar);
      this.bars.set(edge, bar);
    }
    const doc = root.ownerDocument;
    const signal = this.events.signal;
    const dismissAfterLeave = () => {
      this.cancelTimer();
      this.timer = window.setTimeout(() => {
        const focus = (root.getRootNode() as Document | ShadowRoot).activeElement;
        if (!this.held && !root.dataset.gesture && !focus?.closest('[data-flyout]')) this.open();
      }, 350);
    };
    const inside = (event: Event) =>
      event
        .composedPath()
        .some(
          (node) =>
            node instanceof HTMLElement &&
            node.matches('.ui-edge-rail,[data-flyout]') &&
            root.contains(node),
        );
    let pressedResizeHandle = false;
    doc.addEventListener(
      'pointerdown',
      (event) => {
        pressedResizeHandle = event
          .composedPath()
          .some(
            (node) =>
              node instanceof HTMLElement && node.matches('.ui-flyout-resize') && root.contains(node),
          );
      },
      { capture: true, signal },
    );
    doc.addEventListener(
      'click',
      (e) => {
        if (this.openId && !inside(e) && !(pressedResizeHandle && e.detail)) this.open();
        pressedResizeHandle = false;
      },
      { capture: true, signal },
    );
    doc.addEventListener(
      'keydown',
      (e) => {
        if (this.openId && !root.dataset.gesture && e.key === 'Escape') {
          const button = this.buttons.get(this.openId);
          this.open();
          button?.focus();
        }
      },
      { signal },
    );
    root.addEventListener(
      'pointerover',
      (e) => {
        if (this.held || !this.openId || e.pointerType === 'touch') return;
        this.cancelTimer();
        if (!inside(e)) dismissAfterLeave();
      },
      { signal },
    );
    root.addEventListener(
      'pointerleave',
      () => {
        if (this.openId && !this.held) dismissAfterLeave();
      },
      { signal },
    );
  }
  private cancelTimer() {
    window.clearTimeout(this.timer);
  }
  private open(id?: string, held = false) {
    this.cancelTimer();
    this.held = held;
    if (id !== this.openId) {
      this.openId = id;
      this.refresh();
    }
  }
  get opened() { return this.openId; }
  openFlyout(id: string) {
    if (!this.buttons.has(id)) return false;
    this.open(id, true);
    return true;
  }
  closeFlyout() { this.open(); }
  closeForDrag(id: string) {
    if (!this.openId) return;
    const tab = this.buttons.get(id);
    const open = this.buttons.get(this.openId);
    if (tab && tab.parentElement === open?.parentElement) this.open();
  }
  render(tabs: RailTab[], box: Bounds, size: number, gap: number, sizes: BrowserLayout['flyoutSizes']) {
    const ids = new Set(tabs.map((t) => t.id));
    if (this.openId && !ids.has(this.openId)) {
      this.openId = undefined;
      this.held = false;
    }
    this.lanes.clear();
    this.flyout = undefined;
    for (const [id, button] of this.buttons)
      if (!ids.has(id)) {
        this.menus.get(id)?.dispose();
        this.menus.delete(id);
        button.remove();
        this.buttons.delete(id);
      }
    const available = { ...box };
    for (const edge of ['top', 'bottom', 'left', 'right'] as const) {
      const bar = this.bars.get(edge)!;
      const items = tabs.filter((t) => t.edge === edge);
      bar.hidden = !items.length;
      if (bar.hidden) continue;
      const vertical = edge === 'left' || edge === 'right';
      const strip = this.strips.get(edge)!;
      const arrows = this.dock.options.showTabScrollButtons !== false;
      if (strip.arrows !== arrows) {
        strip.dispose?.();
        strip.arrows = arrows;
        strip.dispose = bindTabOverflow(bar, strip.viewport, arrows, this.dock.translate, vertical);
      }
      const axis = vertical ? 'width' : 'height',
        offset = vertical ? 'x' : 'y';
      const width = Math.min(size, available[axis]);
      const leading = edge === 'left' || edge === 'top';
      const bounds = {
        ...available,
        [axis]: width,
        [offset]: available[offset] + (leading ? 0 : available[axis] - width),
      };
      position(bar, bounds);
      this.lanes.set(edge, { id: items[0].id, bounds });
      const reserved = Math.min(width + gap, available[axis]);
      available[axis] -= reserved;
      if (leading) available[offset] += reserved;
      for (const [i, tab] of items.entries()) {
        let button = this.buttons.get(tab.id);
        if (!button) {
          button = this.root.ownerDocument.createElement('button');
          button.type = 'button';
          button.dataset.railTab = tab.id;
          button.onclick = () => {
            if (this.held && this.openId === tab.id) this.open();
            else this.open(tab.id, true);
          };
          button.onpointerenter = (e) => {
            if (!this.held && !this.root.dataset.gesture && e.pointerType === 'mouse') this.open(tab.id);
          };
          this.menus.set(
            tab.id,
            bindPanelMenu(
              button,
              (command) => {
                if (this.dock.canPerform(tab.id, 'dock')) command('Pin panel', () => this.dock.dockPanel(tab.id), 'pin');
                if (this.dock.canPerform(tab.id, 'float')) command('Float panel', () => this.dock.floatPanel(tab.id), 'float');
                if (this.canClose(tab.id)) command('Close tab', () => this.dock.close(tab.id), 'close', true);
              },
              () => ({ dock: this.dock, location: 'tab', panelId: tab.id }),
              this.contextMenu,
            ),
          );
          this.buttons.set(tab.id, button);
        }
        button.toggleAttribute('data-group-start', i === 0);
        button.toggleAttribute('data-group-end', i === items.length - 1);
        button.style.setProperty('--ui-tab-accent', tab.color ?? '');
        if (button.firstChild?.nodeType === Node.TEXT_NODE) {
          if (button.firstChild.nodeValue !== tab.title) button.firstChild.nodeValue = tab.title;
        }
        else button.prepend(tab.title);
        button.setAttribute('aria-expanded', String(this.openId === tab.id));
        const viewport = strip.viewport;
        if (viewport.children[i] !== button) viewport.insertBefore(button, viewport.children[i] ?? null);
      }
    }
    const tab = tabs.find((t) => t.id === this.openId);
    if (!tab) return { available };
    const flyout = layoutFlyout(tab.id, tab.edge, available, sizes?.[tab.edge], tab.minimum);
    this.flyout = flyout;
    return { available, flyout };
  }
  targetOnEdge(edge: DockEdge) {
    return this.lanes.get(edge);
  }
  dropTarget(x: number, y: number, source: string): RailTarget | undefined {
    for (const lane of this.lanes.values()) {
      if (contains(lane.bounds, x, y)) return lane;
    }
    if (this.flyout && this.flyout.id !== source && contains(this.flyout.bounds, x, y)) return this.flyout;
  }

  localize(translate: (key: string) => string) {
    for (const [edge, bar] of this.bars) {
      bar.setAttribute('aria-label', translate(edge + ' auto-hidden panels'));
      this.strips.get(edge)!.arrows = undefined;
    }
  }
  dispose() {
    this.cancelTimer();
    this.events.abort();
    for (const strip of this.strips.values()) strip.dispose?.();
    this.lanes.clear();
    this.flyout = undefined;
    for (const menu of this.menus.values()) menu.dispose();
    this.menus.clear();
    this.buttons.clear();
  }
}
