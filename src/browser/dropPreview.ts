/** Shows the proposed drop region while a panel is being dragged. */

import type { DockDropSide } from '../DockTree';
import { position, sameBounds, type Bounds, type GroupPlacement } from './geometry';
import { dockedGroup, dockEdges } from './layout';
import { dockIcon } from './dockIcon';
import type { DockEdge, DockTarget } from './types';
import type { EdgeRails } from './edgeRails';

export type DropTarget = DockTarget;
const arrows = { left: 'left', right: 'right', top: 'up', bottom: 'down' } as const;

function makeGuides(doc: Document, translate: (key: string) => string) {
  const layer = doc.createElement('div');
  layer.className = 'dock-guides';
  layer.setAttribute('aria-hidden', 'true');
  for (const edge of dockEdges) {
    const pair = doc.createElement('div');
    pair.className = 'ui-guide-pair';
    pair.dataset.edge = edge;
    for (const action of ['dock', 'hide']) {
      const guide = doc.createElement('span');
      guide.dataset.guide = action;
      guide.dataset.edge = edge;
      guide.append(dockIcon(doc, action === 'dock' ? arrows[edge] : 'pin'));
      const label = doc.createElement('span');
      label.textContent = translate(action === 'dock' ? 'Dock' : 'Auto-hide');
      guide.append(label);
      pair.append(guide);
    }
    layer.append(pair);
  }
  return layer;
}

function distances(x: number, y: number, b: Bounds) {
  return [x - b.x, b.x + b.width - x, y - b.y, b.y + b.height - y];
}

export function paneSide(x: number, y: number, box: DOMRect, header?: DOMRect, pixels?: number): DockDropSide {
  let top = box.top,
    bottom = box.bottom;
  if (header && header.height > 0) {
    if (y >= header.top && y <= header.bottom) return 'center';
    if (header.top - top < bottom - header.bottom) top = header.bottom;
    else bottom = header.top;
  }
  const height = Math.max(1, bottom - top);
  const edges = [
    (x - box.left) / box.width,
    (box.right - x) / box.width,
    (y - top) / height,
    (bottom - y) / height,
  ];
  if (pixels !== undefined) {
    const distances = [x - box.left, box.right - x, y - top, bottom - y];
    const scores = distances.map((value, i) => value / Math.max(0.001, Math.min(pixels, (i < 2 ? box.width : height) * 0.49)));
    const score = Math.min(...scores);
    return pixels > 0 && score < 1 ? dockEdges[scores.indexOf(score)] : 'center';
  }
  const nearest = Math.min(...edges);
  return nearest < 0.3 ? dockEdges[edges.indexOf(nearest)] : 'center';
}

export class DropPreview {
  private guides: HTMLElement;
  private activeGuide?: HTMLElement;
  private guideBounds?: Bounds;
  private readonly overlay: HTMLElement;
  private readonly workspaceOverlay: HTMLElement;
  private workspaceBounds?: Bounds;
  private readonly moving = new Set<string>();
  private readonly shaded = new Set<HTMLElement>();
  private draggingFlyout = false;
  private wholeGroup = false;
  private denied = false;
  get rejected() { return this.denied; }
  constructor(
    private root: HTMLElement,
    private groups: () => GroupPlacement[],
    private bounds: () => Bounds,
    private host: (id: string) => HTMLElement | undefined,
    private rails: EdgeRails,
    translate: (key: string) => string,
    private readonly permitted: (id: string | undefined, target: DropTarget, wholeGroup: boolean) => boolean,
    private readonly edgeSize: () => number | undefined,
  ) {
    this.guides = makeGuides(root.ownerDocument, translate);
    this.overlay = root.ownerDocument.createElement('div');
    this.overlay.className = 'dock-drop-region ui-group-drop-region';
    this.overlay.setAttribute('aria-hidden', 'true');
    const fill = root.ownerDocument.createElement('div');
    fill.className = 'dock-drop-preview';
    fill.setAttribute('part', 'drop-preview');
    this.overlay.append(fill);
    this.workspaceOverlay = root.ownerDocument.createElement('div');
    this.workspaceOverlay.className = 'ui-workspace-drop';
  }

  beginDrag(ids: readonly string[], chrome: readonly HTMLElement[] = [], wholeGroup = ids.length > 1) {
    this.endDrag();
    this.wholeGroup = wholeGroup;
    for (const id of ids) this.moving.add(id);
    const shade = (element: HTMLElement | null | undefined) => {
      if (!element || element.closest('[data-drag-source]')) return;
      element.setAttribute('data-drag-source', '');
      this.shaded.add(element);
      if (element.hasAttribute('data-flyout')) this.draggingFlyout = true;
    };
    chrome.forEach(shade);
    for (const { group } of this.groups()) {
      const tabs = dockedGroup(group).tabs;
      if (tabs.length && tabs.every(id => this.moving.has(id))) shade(this.host(group.groupId!)?.parentElement);
    }
    for (const shell of this.root.querySelectorAll<HTMLElement>(':scope > [data-panel]')) {
      if (!this.moving.has(shell.dataset.panel!)) continue;
      const siblings = shell.querySelectorAll<HTMLElement>('.ui-floating-tabs:not([hidden]) [data-tab]');
      const sharesHeader = Array.from(siblings).some(tab => !this.moving.has(tab.dataset.tab!));
      shade(sharesHeader ? shell.querySelector<HTMLElement>('.ui-panel-scroll') : shell);
    }
    for (const tab of this.root.querySelectorAll<HTMLElement>('.dock-tab[data-tab], .ui-edge-rail [data-rail-tab]')) {
      if (tab.closest('.ui-browser-dock') === this.root && this.moving.has(tab.dataset.tab ?? tab.dataset.railTab!)) shade(tab);
    }
  }

  endDrag() {
    for (const element of this.shaded) element.removeAttribute('data-drag-source');
    this.shaded.clear();
    this.moving.clear();
    this.wholeGroup = false;
    this.draggingFlyout = false;
    this.clear();
  }

  show(
    clientX: number,
    clientY: number,
    source: string,
    floating = false,
    excludeWindow?: string,
    detachingFrom?: string,
    allowTarget?: (target: DropTarget) => boolean,
  ): DropTarget | undefined {
    const target = this.locate(clientX, clientY, source, floating, excludeWindow, detachingFrom);
    this.denied = !!target && !(allowTarget ? allowTarget(target) : this.permitted(source || undefined, target, this.wholeGroup));
    this.overlay.toggleAttribute('data-forbidden', this.denied);
    this.workspaceOverlay.toggleAttribute('data-forbidden', this.denied);
    if (!this.denied) return target;
    if (!this.root.hasAttribute('data-show-forbidden')) {
      this.overlay.remove();
      this.workspaceOverlay.remove();
    }
    this.activeGuide?.removeAttribute('data-active');
    this.activeGuide = undefined;
  }

  private locate(
    clientX: number,
    clientY: number,
    source: string,
    floating: boolean,
    excludeWindow?: string,
    detachingFrom?: string,
  ): DropTarget | undefined {
    const rect = this.root.getBoundingClientRect(),
      bounds = this.bounds();
    const x = ((clientX - rect.left) * this.root.clientWidth) / (rect.width || 1);
    const y = ((clientY - rect.top) * this.root.clientHeight) / (rect.height || 1);
    const outer = distances(x, y, bounds),
      near = Math.min(...outer);
    if (!this.guides.parentNode) this.root.append(this.guides);
    if (this.guideBounds !== bounds) {
      position(this.guides, bounds);
      this.guideBounds = bounds;
    }
    const hit = (this.root.getRootNode() as Document | ShadowRoot).elementFromPoint(clientX, clientY);
    const tab =
      !floating && hit && this.root.contains(hit)
        ? hit.closest<HTMLElement>('.ui-group-header [data-tab]')?.dataset.tab
        : undefined;
    const floatTab = !floating && hit?.closest<HTMLElement>('[data-floating] [data-tab]');
    if (floatTab && floatTab.dataset.tab !== source && !this.moving.has(floatTab.dataset.tab!) && this.root.contains(floatTab)) {
      this.paintFloat(floatTab.closest<HTMLElement>('[data-floating]')!, 'center');
      return { anchor: floatTab.dataset.tab, side: 'center', before: floatTab.dataset.tab };
    }
    const candidate = hit?.closest<HTMLElement>('[data-guide]');
    const guide = candidate && this.guides.contains(candidate) ? candidate : undefined;
    if (this.activeGuide !== guide) {
      this.activeGuide?.removeAttribute('data-active');
      guide?.setAttribute('data-active', '');
      this.activeGuide = guide;
    }
    const rail = guide
      ? guide.dataset.guide === 'hide' && this.rails.targetOnEdge(guide.dataset.edge as DockEdge)
      : this.rails.dropTarget(x, y, source);
    if (rail && !this.moving.has(rail.id)) {
      this.paintWorkspace(rail.bounds, 'center');
      return { side: 'center', anchor: rail.id };
    }
    if (guide || (near >= 0 && !tab && near < (this.edgeSize() ?? 9))) {
      const edge = (guide?.dataset.edge as DockEdge | undefined) ?? dockEdges[outer.indexOf(near)];
      const autoHide = guide?.dataset.guide === 'hide';
      this.paintWorkspace(bounds, edge, edge, autoHide);
      return { side: edge, edge, autoHide };
    }
    let front: { shell: HTMLElement; box: DOMRect; anchor: string; layer: number } | undefined;
    for (const shell of this.root.querySelectorAll<HTMLElement>(':scope > [open][data-floating]')) {
      if (excludeWindow && shell.dataset.floatWindow === excludeWindow) continue;
      const anchor = shell.dataset.panel;
      if (!anchor || this.moving.has(anchor) || anchor === source) continue;
      const box = shell.getBoundingClientRect();
      if (clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom) continue;
      const layer = Number(shell.ownerDocument.defaultView?.getComputedStyle(shell).zIndex) || 0;
      if (!front || layer > front.layer) front = { shell, box, anchor, layer };
    }
    if (front) {
      const { shell, box, anchor } = front;
      const header = shell.firstElementChild?.getBoundingClientRect();
      const side = paneSide(clientX, clientY, box, header, this.edgeSize());
      this.paintFloat(shell, side);
      return { anchor, side };
    }
    for (const { group, bounds: box } of this.groups()) {
      const d = distances(x, y, box);
      if (Math.min(...d) < 0 || !box.width || !box.height) continue;
      const host = this.host(group.groupId!);
      if (!host) continue;
      const header = host.querySelector('header')?.getBoundingClientRect();
      const onHeader = header && clientY >= header.top && clientY <= header.bottom;
      const grid = dockedGroup(group);
      const before = tab && grid.tabs.includes(tab) ? tab : undefined;
      const anchor = before ?? grid.activeTab;
      if (!anchor || this.moving.has(anchor) || anchor === source) continue;
      const side = before ? 'center' : paneSide(clientX, clientY, host.getBoundingClientRect(), header, this.edgeSize());
      if (
        floating &&
        !onHeader &&
        (side === 'center' || (group.groupId === detachingFrom && Math.min(...d) > 22))
      )
        break;
      if (floating || this.draggingFlyout) {
        this.paintWorkspace(box, side);
      } else {
        this.workspaceOverlay.remove();
        this.paint(host, side);
      }
      return { anchor, side, before };
    }
    this.overlay.remove();
    this.workspaceOverlay.remove();
  }
  private paintFloat(shell: HTMLElement, side: DockDropSide) {
    this.paintWorkspace({
      x: shell.offsetLeft,
      y: shell.offsetTop,
      width: shell.offsetWidth,
      height: shell.offsetHeight,
    }, side);
  }
  private paintWorkspace(bounds: Bounds, side: DockDropSide, edge?: DockEdge, autoHide = false) {
    if (this.workspaceOverlay.parentNode !== this.root) this.root.append(this.workspaceOverlay);
    if (this.workspaceOverlay.dataset.edge !== edge) {
      if (edge) this.workspaceOverlay.dataset.edge = edge;
      else delete this.workspaceOverlay.dataset.edge;
    }
    this.workspaceOverlay.toggleAttribute('data-auto-hide', autoHide);
    if (!this.workspaceBounds || !sameBounds(this.workspaceBounds, bounds)) {
      position(this.workspaceOverlay, bounds);
      this.workspaceBounds = { ...bounds };
    }
    this.paint(this.workspaceOverlay, side);
  }
  private paint(host: HTMLElement, side: DockDropSide) {
    if (this.overlay.dataset.side !== side) this.overlay.dataset.side = side;
    if (this.overlay.parentElement !== host) host.append(this.overlay);
  }
  localize(translate: (key: string) => string) {
    this.clear();
    this.guides = makeGuides(this.root.ownerDocument, translate);
  }
  clear() {
    this.denied = false;
    this.guides.remove();
    this.guideBounds = undefined;
    this.activeGuide?.removeAttribute('data-active');
    this.activeGuide = undefined;
    this.overlay.remove();
    this.workspaceOverlay.remove();
  }
}
