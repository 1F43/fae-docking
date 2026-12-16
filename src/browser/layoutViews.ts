/** Mounts the layout views and updates their dimensions as the workspace changes. */

import { createDomId } from '@fae-suite/core';
import { createDisclosureButton } from './disclosureButton';
import {
  createDockColumn,
  createDockLeaf,
  createDockRow,
  updateDockLeaf, findDockLeaf, insertDockLeaf, removeDockTab,
  type DockSplitDirection,
} from '../DockTree';
import { resizedPane } from './paneSize';
import { validateDockLayout } from '../DockSerialization';
import { groupsOf } from './layoutGroups';
import { DockDividers } from './dividers';
import { attachDockScroll } from './scroll';
import { arrange, position } from './geometry';
import { createDockTranslator } from './localization';
import { disposeContent } from './contentLifecycle';
import { dockTheme } from './appearance';
import { type BrowserLayout, type DockGroupData, type DockEdge } from './types';

export interface LayoutPane {
  id: string;
  title?: string;
  minimumWidth?: number;
  minimumHeight?: number;
  mount(host: HTMLElement): void | (() => void);
}

export type GridRegion =
  string | { direction: DockSplitDirection; first: GridRegion; second: GridRegion; ratio?: number };
export interface LayoutViewOptions {
  gap?: number;
  headerHeight?: number;
  resizeThumbSize?: number;
  locale?: string;
}
export interface LayoutView {
  readonly layout: BrowserLayout;
  setLayout(layout: BrowserLayout): void;
  addPane(pane: LayoutPane, options?: { reference?: string; side?: DockEdge }): void;
  removePane(id: string): boolean;
  setPaneSize(id: string, size: number, axis?: 'width' | 'height'): boolean;
  onLayoutChange(handler: (layout: BrowserLayout) => void): () => void;
  dispose(): void;
}
export interface Paneview extends LayoutView {
  setExpanded(id: string, expanded: boolean): void;
}

function stack(ids: string[], direction: DockSplitDirection): GridRegion | undefined {
  if (!ids.length) return;
  return ids.reduceRight<GridRegion>(
    (next, id, index) =>
      index === ids.length - 1 ? id : { direction, first: id, second: next, ratio: 1 / (ids.length - index) },
    ids[ids.length - 1],
  );
}

export function createSplitview(
  host: HTMLElement,
  panes: readonly LayoutPane[],
  options: LayoutViewOptions & { direction?: DockSplitDirection } = {},
): LayoutView {
  return mountView(
    host,
    panes,
    stack(
      panes.map((p) => p.id),
      options.direction ?? 'row',
    ),
    options, undefined, options.direction === 'column' ? 'bottom' : 'right',
  );
}

export function createGridview(
  host: HTMLElement,
  panes: readonly LayoutPane[],
  layout: GridRegion,
  options: LayoutViewOptions = {},
): LayoutView {
  return mountView(host, panes, layout, options);
}

export function createPaneview(
  host: HTMLElement,
  panes: readonly (LayoutPane & { expanded?: boolean })[],
  options: LayoutViewOptions = {},
): Paneview {
  return mountView(
    host,
    panes,
    stack(
      panes.map((p) => p.id),
      'column',
    ),
    options,
    new Set(panes.filter((p) => p.expanded === false).map((p) => p.id)),
  );
}

function mountView(
  host: HTMLElement,
  panes: readonly LayoutPane[],
  region: GridRegion | undefined,
  options: LayoutViewOptions,
  folded?: Set<string>,
  defaultSide: DockEdge = folded ? 'bottom' : 'right',
): Paneview {
  const specs = new Map(panes.map((p) => [p.id, p]));
  const used = new Set<string>();
  function tree(node: GridRegion): BrowserLayout {
    if (typeof node === 'string') {
      if (!node || !specs.has(node) || used.has(node))
        throw new Error('Unknown or repeated layout pane: ' + node);
      used.add(node);
      return createDockLeaf(node, node, { folded: folded?.has(node) });
    }
    const split = node.direction === 'row' ? createDockRow : createDockColumn;
    return split(node.ratio ?? 0.5, tree(node.first), tree(node.second));
  }
  let layout: BrowserLayout = region === undefined ? createDockLeaf([]) : tree(region);
  if (used.size !== panes.length) throw new Error('Each layout pane must appear once');
  const doc = host.ownerDocument;
  const root = doc.createElement('div');
  root.className = 'ui-browser-dock ui-layout-view';
  const defaults = dockTheme(host);
  const gap = options.gap ?? defaults.gap;
  const headerHeight = folded ? (options.headerHeight ?? defaults.tabHeight) : 0;
  const thumbSize = options.resizeThumbSize ?? defaults.resizeThumbSize;
  root.style.setProperty('--dock-group-size', thumbSize + 'px');
  root.style.setProperty('--dock-tab-height', headerHeight + 'px');
  const views = new Map<string, { frame: HTMLElement; setExpanded?: (expanded: boolean) => void }>();
  const cleanup = new Map<string, () => void>();
  const listeners = new Set<(layout: BrowserLayout) => void>();
  let disposed = false;
  function changed(next: BrowserLayout) {
    layout = next;
    draw(layout, false);
    for (const listener of [...listeners]) listener(next);
  }
  host.append(root);
  const dividers = new DockDividers(root, {
    current: () => layout,
    enabled: () => true,
    translate: createDockTranslator(options.locale),
    preview: (next) => draw(next, true),
    commit: changed,
  });
  function measure(next: BrowserLayout) {
    return arrange(
      next,
      { x: 0, y: 0, width: root.clientWidth, height: root.clientHeight },
      (id) => specs.get(id)!,
      headerHeight,
      gap,
    );
  }
  function draw(next: BrowserLayout, preview: boolean) {
    if (!views.size) { dividers.render([], gap, thumbSize); return; }
    const { groups, dividers: bands } = measure(next);
    for (const { group, bounds } of groups) {
      const view = views.get(group.activeTab)!;
      position(view.frame, bounds);
      view.setExpanded?.(!group.folded);
    }
    if (preview) dividers.preview(bands);
    else dividers.render(bands, gap, thumbSize);
  }
  function setExpanded(id: string, expanded: boolean) {
    if (!folded || !views.has(id) || !!findDockLeaf(layout, id)?.folded === !expanded) return;
    dividers.cancel();
    changed(updateDockLeaf(layout, id, (pane) => ({ ...pane, folded: !expanded })));
  }
  const win = doc.defaultView!;
  function resize() {
    dividers.cancel();
    draw(layout, false);
  }
  const observer = win.ResizeObserver ? new win.ResizeObserver(resize) : undefined;
  function dispose() {
    if (disposed) return;
    disposed = true;
    listeners.clear();
    observer?.disconnect();
    if (!observer) win.removeEventListener('resize', resize);
    dividers.dispose();
    let failed = false;
    let failure: unknown;
    try {
      for (const stop of cleanup.values()) {
        try {
          stop();
        } catch (error) {
          if (!failed) failure = error;
          failed = true;
        }
      }
    } finally {
      cleanup.clear();
      views.clear();
      specs.clear();
      root.remove();
    }
    if (failed) throw failure;
  }
  function mount(pane: LayoutPane) {
    const frame = doc.createElement('section');
    frame.className = 'ui-layout-pane';
    frame.setAttribute('part', 'pane');
    frame.setAttribute('aria-label', pane.title ?? pane.id);
    const body = doc.createElement('div');
    body.className = 'ui-layout-pane-body';
    const scroll = doc.createElement('div');
    scroll.className = 'ui-panel-scroll';
    let expanded = !folded?.has(pane.id);
    const caption = folded ? doc.createElement('span') : undefined;
    if (caption) caption.textContent = pane.title ?? pane.id;
    const settings = {
      className: 'ui-pane-toggle',
      content: caption,
      active: expanded,
      onClick: () => setExpanded(pane.id, !expanded),
    };
    const toggle = folded ? createDisclosureButton(frame, settings) : undefined;
    const button = toggle ? frame.lastElementChild as HTMLButtonElement : undefined;
    if (button) {
      scroll.id = createDomId('ui-pane-content');
      button.setAttribute('aria-controls', scroll.id);
      scroll.hidden = !expanded;
    }
    scroll.append(body);
    frame.append(scroll);
    root.append(frame);
    views.set(pane.id, {
      frame,
      setExpanded: toggle && (next => {
        if (next === expanded) return;
        expanded = next;
        const owner = scroll.getRootNode() as Document | ShadowRoot;
        if (!expanded && scroll.contains(owner.activeElement)) button?.focus({ preventScroll: true });
        scroll.hidden = !expanded;
        toggle.update({ ...settings, active: expanded });
      }),
    });
    const unscroll = attachDockScroll(scroll, body);
    function unmountView() {
      unscroll();
      toggle?.dispose();
      frame.remove();
    }
    let unmount: void | (() => void);
    try {
      unmount = pane.mount(body);
    } catch (error) {
      views.delete(pane.id);
      unmountView();
      throw error;
    }
    cleanup.set(pane.id, () => {
      try { unmount?.(); } finally { unmountView(); }
    });
  }
  function addPane(pane: LayoutPane, { reference, side = defaultSide }: { reference?: string; side?: DockEdge } = {}) {
    if (disposed) throw new Error('Layout view is disposed');
    if (!pane.id || specs.has(pane.id)) throw new Error('Missing or repeated pane ID: ' + pane.id);
    if (reference !== undefined && !specs.has(reference)) throw new Error('Unknown reference pane: ' + reference);
    const last = Array.from(specs.keys()).pop();
    const leaf = createDockLeaf<string, DockGroupData>(pane.id);
    const next = last ? insertDockLeaf(layout, reference ?? last, leaf, side) : leaf;
    dividers.cancel();
    mount(pane);
    specs.set(pane.id, pane);
    changed(next);
  }
  function removePane(id: string) {
    if (disposed || !views.has(id)) return false;
    dividers.cancel();
    const [next] = removeDockTab(layout, id);
    const stop = cleanup.get(id)!;
    cleanup.delete(id);
    specs.delete(id);
    views.delete(id);
    try { stop(); } finally { changed(next ?? createDockLeaf([])); }
    return true;
  }
  function setPaneSize(id: string, size: number, axis: 'width' | 'height' = defaultSide === 'bottom' ? 'height' : 'width') {
    if (disposed || !views.has(id)) return false;
    dividers.cancel();
    const next = resizedPane(layout, measure(layout), id, size, axis);
    if (next && next !== layout) changed(next);
    return !!next;
  }
  try {
    for (const pane of panes) mount(pane);
    draw(layout, false);
    if (observer) observer.observe(root);
    else win.addEventListener('resize', resize);
    return {
      get layout() { return layout; },
      setLayout(next) {
        if (disposed) return;
        validateDockLayout(next);
        const groups = groupsOf(next);
        if ((!views.size && (next.type !== 'leaf' || next.tabs.length)) ||
            (views.size && (groups.length !== views.size || groups.some(group => group.tabs.length !== 1 || !views.has(group.activeTab)))))
          throw new Error('The layout must contain each registered pane exactly once');
        dividers.cancel();
        changed(next);
      },
      addPane, removePane, setPaneSize, setExpanded, dispose,
      onLayoutChange(handler) {
        if (!disposed) listeners.add(handler);
        return () => { listeners.delete(handler); };
      },
    };
  } catch (error) {
    disposeContent(dispose);
    throw error;
  }
}
