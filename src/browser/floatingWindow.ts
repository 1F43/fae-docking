/** Manages pointer gestures and focus entry for floating window. */

import { resizedPane } from './paneSize';
import { collectDockTabIds } from '../DockTree';
import { DockDividers } from './dividers';
import { bindFloating, createResizeHandles, setFloatingLayer } from './floating';
import { fitFloating, floatingHeaderWidth, positionFloating } from './floatingBounds';
import { arrange, type Bounds } from './geometry';
import type { BrowserDock, BrowserGroup, DockPanelDefinition, DockTarget, FloatingLayout } from './types';

export interface FloatingCell {
  pane: BrowserGroup;
  bounds: Bounds;
  window: FloatingWindow;
  touchesHandle: boolean;
}

interface WindowInput {
  dock: BrowserDock;
  root: HTMLElement;
  available(): Bounds;
  nativeBounds(id: string): Bounds | undefined;
  panel(id: string): DockPanelDefinition;
  nextLayer(): number;
  allow(id: string, group: boolean, event: PointerEvent, target?: DockTarget): boolean;
  hover(x: number, y: number, id: string, frame: string): DockTarget | undefined;
  clear(): void;
  beginDrag(ids: readonly string[], chrome: readonly HTMLElement[]): void;
  endDrag(): void;
  drop(id: string, target: DockTarget): void;
  save(id: string, tree: FloatingLayout): void;
}

export class FloatingWindow {
  readonly frame: HTMLElement;
  readonly cells = new Map<string, FloatingCell>();
  private readonly background: HTMLElement;
  private readonly header: HTMLElement;
  private readonly grip: HTMLElement;
  private readonly dividers: DockDividers;
  private readonly stop: () => void;
  private readonly shells = new Map<string, HTMLElement>();
  private layer: number;
  private handleHeight = 0;
  private tree!: FloatingLayout;
  private anchor = '';
  private bounds!: Bounds;

  constructor(
    readonly key: string,
    private input: WindowInput,
  ) {
    const { root, dock } = input,
      doc = root.ownerDocument;
    this.background = doc.createElement('div');
    this.background.className = 'ui-floating-background';
    this.frame = doc.createElement('section');
    this.frame.className = 'ui-floating-window';
    this.frame.dataset.floating = '';
    this.frame.dataset.window = key;
    this.header = doc.createElement('header');
    this.header.className = 'ui-floating-title';
    this.header.tabIndex = 0;
    this.grip = doc.createElement('div');
    this.grip.className = 'ui-float-resize';
    createResizeHandles(this.grip, dock.translate);
    this.frame.append(this.header, this.grip);
    root.append(this.background, this.frame);
    this.layer = input.nextLayer();
    this.frame.addEventListener('pointerdown', () => this.raise(), true);
    this.frame.addEventListener('focusin', () => this.raise());
    this.dividers = new DockDividers(this.frame, {
      translate: dock.translate,
      current: () => this.tree,
      enabled: () => dock.options.allowResize,
      preview: (tree) => this.arrange(tree, this.bounds, true),
      commit: (tree) => input.save(this.anchor, tree),
    });
    this.stop = bindFloating(
      root,
      this.frame,
      this.header,
      this.grip,
      (rect) => dock.floatPanel(this.anchor, rect),
      input.available,
      () => dock.options,
      {
        allow: (event, target) => input.allow(this.anchor, true, event, target),
        hover: (x, y) => input.hover(x, y, this.anchor, this.key),
        clear: input.clear,
        beginDrag: () => input.beginDrag(collectDockTabIds(this.tree), this.elements),
        endDrag: input.endDrag,
        drop: (target) => input.drop(this.anchor, target),
        previewBounds: (rect) => this.arrange(this.tree, rect, false),
      },
    );
  }

  get elements() { return [this.background, this.frame]; }

  update(tree: FloatingLayout, home: BrowserGroup, rect: Bounds, expanded: boolean) {
    if (this.tree !== tree) this.dividers.cancel();
    this.tree = tree;
    const ids = collectDockTabIds(tree);
    this.anchor = ids[0];
    const names = ids.map((id) => home.tabNames?.[id] || this.input.panel(id).title || id);
    const label = names.join(' · ');
    this.header.setAttribute('aria-label', this.input.dock.translate('Move floating group') + ' — ' + label);
    this.frame.setAttribute('aria-label', label);
    this.grip.hidden = expanded || !this.input.dock.options.allowResize;
    this.grip
      .querySelector('button')
      ?.setAttribute('aria-label', this.input.dock.translate('Resize floating panel'));
    this.frame.toggleAttribute('data-expanded', expanded);
    this.shells.clear();
    this.handleHeight = this.header.offsetHeight;
    this.background.style.setProperty('--ui-handle-extent', this.handleHeight + 'px');
    const native = this.input.nativeBounds(this.anchor);
    const area = native ?? this.input.available();
    this.arrange(
      tree,
      native || expanded ? area : fitFloating(rect, area, this.input.dock.options, floatingHeaderWidth(this.header)),
      false,
    );
  }

  resizePane(id: string, size: number, axis: 'width' | 'height') {
    const { dock } = this.input, { width, height } = this.bounds;
    const top = Math.min(height, this.handleHeight);
    return resizedPane(this.tree, arrange(this.tree, { x: 0, y: top, width, height: height - top },
      this.input.panel, dock.options.tabHeight, dock.options.gap), id, size, axis);
  }

  private arrange(tree: FloatingLayout, bounds: Bounds, preview: boolean) {
    this.bounds = bounds;
    const { dock } = this.input;
    const available = this.input.nativeBounds(this.anchor) ?? this.input.available();
    positionFloating(this.frame, bounds, available);
    positionFloating(this.background, bounds, available);
    setFloatingLayer(this.frame, this.layer + 2);
    setFloatingLayer(this.background, this.layer);
    const top = Math.min(bounds.height, this.handleHeight);
    const { groups, dividers } = arrange(
      tree,
      { x: 0, y: top, width: bounds.width, height: Math.max(0, bounds.height - top) },
      this.input.panel,
      dock.options.tabHeight,
      dock.options.gap,
    );
    let joins = 0;
    for (const divider of dividers) {
      const seam = divider.bounds;
      if (!divider.horizontal || seam.y !== top || !seam.width) continue;
      let join = this.background.children[joins++] as HTMLElement | undefined;
      if (!join) {
        join = this.frame.ownerDocument.createElement('i');
        join.className = 'ui-floating-join';
        this.background.append(join);
      }
      join.style.left = seam.x - 1 + 'px';
      join.style.top = top - 1 + 'px';
      join.style.width = seam.width + 'px';
      join.style.setProperty('--ui-join-radius', Math.min(seam.width / 2, seam.height) + 'px');
    }
    while (this.background.children.length > joins) this.background.lastElementChild!.remove();
    this.cells.clear();
    for (const { group: pane, bounds: local } of groups) {
      const box = { ...local, x: bounds.x + local.x, y: bounds.y + local.y };
      const cell = { window: this, pane, bounds: box, touchesHandle: local.y === top };
      for (const tab of pane.tabs) this.cells.set(tab, cell);
      const shell = this.shells.get(pane.activeTab);
      if (shell) {
        this.shapePane(shell, cell);
        positionFloating(shell, box, available);
      }
    }
    if (preview) this.dividers.preview(dividers);
    else this.dividers.render(dividers, dock.options.gap, dock.options.resizeThumbSize);
  }

  attach(id: string, shell: HTMLElement) {
    this.shells.set(id, shell);
    this.shapePane(shell, this.cells.get(id)!);
    setFloatingLayer(shell, this.layer + 1);
  }
  private shapePane(shell: HTMLElement, cell: FloatingCell) {
    shell.toggleAttribute('data-float-top', cell.touchesHandle);
    if (!cell.touchesHandle) return;
    const window = this.bounds,
      pane = cell.bounds;
    shell.style.setProperty(
      '--ui-window-outline',
      `inset(${window.y - pane.y}px ${pane.x + pane.width - window.x - window.width}px ${pane.y + pane.height - window.y - window.height}px ${window.x - pane.x}px round var(--ui-card-radius))`,
    );
  }
  raise() {
    this.layer = this.input.nextLayer();
    setFloatingLayer(this.frame, this.layer + 2);
    setFloatingLayer(this.background, this.layer);
    for (const shell of this.shells.values()) setFloatingLayer(shell, this.layer + 1);
  }
  cancelResize() {
    this.dividers.cancel();
  }
  dispose() {
    this.stop();
    this.dividers.dispose();
    this.frame.remove();
    this.background.remove();
    this.shells.clear();
  }
}
