/** Manages click actions and pointer movement for gestures. */

import type { DropPreview, DropTarget } from './dropPreview';
import type { DockDropSide } from '../DockTree';
import { tabPointerIntent, tabScrollAxis } from './tabGesture';
import type { DockFloatBounds, DockEdge } from './types';

interface Inputs {
  keyboardShortcuts: boolean;
  preview: DropPreview;
  linked(x: number, y: number, id: string, whole: boolean): (() => void) | undefined;
  clearLinked(): void;
  beforeDrag(id: string, group: boolean, event: PointerEvent): boolean;
  beforeDrop(id: string, group: boolean, event: PointerEvent | KeyboardEvent, target: DropTarget): boolean;
  closeRailFlyout(id: string): void;
  isAutoHiddenGroup(id: string): boolean;
  groupMembers(id: string): readonly string[];
  hide(id: string, edge: DockEdge, group: boolean): void;
  edge(id: string, edge: DockEdge, group: boolean): void;
  moveGroup(id: string, target: string, side: DockDropSide): void;

  canDrag(): boolean;
  autoFloat(id: string, group: boolean): boolean;
  previewFloat(id: string, bounds: DockFloatBounds, wholeGroup: boolean): DockFloatBounds;
  endFloatPreview(): void;
  float(id: string, bounds: DockFloatBounds, wholeGroup: boolean): void;
  refresh(): void;
  move(id: string, target: string, side: DockDropSide, before?: string): void;
}

const arrowEdges: Partial<Record<string, DockEdge>> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'top',
  ArrowDown: 'bottom',
};
export const edgeShortcuts = Object.keys(arrowEdges)
  .map((key) => 'Alt+Shift+' + key)
  .join(' ');

export function bindGestures(root: HTMLElement, input: Inputs) {
  const view = root.ownerDocument.defaultView!;
  let stop: (() => void) | undefined;
  function down(event: PointerEvent) {
    if (event.defaultPrevented || event.button !== 0 || !event.isPrimary || !input.canDrag()) return;
    const target = event.target as Element;
    if (
      target.closest('.ui-browser-dock') !== root ||
      target.closest(
        '.ui-panel-tools, [data-group-actions], .ui-group-menu, input, select, textarea, [contenteditable], a',
      )
    )
      return;
    const tab = target.closest<HTMLElement>('.dock-tab');
    const rail = target.closest<HTMLElement>('.ui-edge-rail [data-rail-tab]');
    const viewport = rail?.parentElement ?? tab?.closest<HTMLElement>('[role=tablist]');
    const scrollAxis = tabScrollAxis(viewport, event);
    const header = target.closest<HTMLElement>('.ui-group-header');
    if (header?.parentElement?.matches(':modal')) return;
    const flyout = target.closest<HTMLElement>('[data-flyout] > .ui-group-header');
    const button = target.closest('button');
    if (button && !tab && !rail && !button.matches('.ui-group-handle')) return;
    const id =
      rail?.dataset.railTab ??
      tab?.dataset.tab ??
      flyout?.parentElement?.dataset.panel ??
      header?.dataset.anchor;
    if (!id || !(header || rail)) return;
    const wholeGroup = !tab && (flyout ? input.isAutoHiddenGroup(id) : !!header);
    stop?.();
    const pointer = event.pointerId,
      startX = event.clientX,
      startY = event.clientY;
    const rect = root.getBoundingClientRect();
    const scaleX = rect.width / (root.clientWidth || 1),
      scaleY = rect.height / (root.clientHeight || 1);
    const sourceHeader = header?.getBoundingClientRect();
    const sourceGroup = header?.closest<HTMLElement>('[data-group]')?.dataset.group;
    const canFloat = !flyout && !!sourceHeader && input.autoFloat(id, wholeGroup);
    let floated: DockFloatBounds | undefined;
    let captureTarget = target;
    captureTarget.setPointerCapture(pointer);
    let transfer: (() => void) | undefined;
    let dragging = false,
      drop: DropTarget | undefined;
    const events = new AbortController();
    let blockClick = false;
    const cleanup = () => {
      events.abort();
      input.preview.endDrag();
      input.clearLinked();
      delete root.dataset.gesture;
      stop = undefined;
      if (captureTarget.hasPointerCapture(pointer)) captureTarget.releasePointerCapture(pointer);
    };
    const cancel = () => {
      cleanup();
      if (floated) {
        input.endFloatPreview();
        input.refresh();
      }
    };
    stop = cancel;
    const sample = (e: PointerEvent) => {
      const dx = (e.clientX - startX) / scaleX,
        dy = (e.clientY - startY) / scaleY;
      if (!dragging) {
        const intent = tabPointerIntent(dx, dy, scrollAxis);
        if (intent === 'pending') return;
        if (intent === 'scroll' || !input.beforeDrag(id, wholeGroup, e)) {
          cancel();
          return;
        }
        dragging = true;
        root.dataset.gesture = 'drag';
        input.preview.beginDrag(wholeGroup ? input.groupMembers(id) : [id], [], wholeGroup);
        if (rail) input.closeRailFlyout(id);
      }
      if (
        canFloat &&
        sourceHeader &&
        (floated ||
          e.clientY < sourceHeader.top ||
          e.clientY > sourceHeader.bottom ||
          e.clientX < sourceHeader.left ||
          e.clientX > sourceHeader.right)
      ) {
        const width = floated?.width ?? Math.min(sourceHeader.width / scaleX, root.clientWidth * 0.7);
        const height =
          floated?.height ??
          Math.min(header!.closest('section,dialog')!.clientHeight, root.clientHeight * 0.7);
        if (!floated) {
          captureTarget = root;
          root.setPointerCapture(pointer);
        }
        floated = input.previewFloat(id, {
          width,
          height,
          x: (e.clientX - rect.left) / scaleX - Math.min(width / 2, (startX - sourceHeader.left) / scaleX),
          y: (e.clientY - rect.top - startY + sourceHeader.top) / scaleY,
        }, wholeGroup);
      }
      transfer = input.linked(e.clientX, e.clientY, id, wholeGroup);
      if (transfer || floated && e.altKey) {
        input.preview.clear();
        drop = undefined;
      } else
        drop = input.preview.show(
          e.clientX,
          e.clientY,
          id,
          !!floated,
          undefined,
          floated ? sourceGroup : undefined,
        );
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId === pointer) sample(e);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      sample(e);
      if (!stop) return;
      const denied = input.preview.rejected;
      cleanup();
      if (!dragging) return;
      if (floated) input.endFloatPreview();
      if (denied || drop && !input.beforeDrop(id, wholeGroup, e, drop)) {
        input.refresh();
        return;
      }
      if (transfer) transfer();
      else if (drop?.autoHide && drop.edge) input.hide(id, drop.edge, wholeGroup);
      else if (drop?.edge) input.edge(id, drop.edge, wholeGroup);
      else if (wholeGroup && drop) input.moveGroup(id, drop.anchor!, drop.side);
      else if (drop) input.move(id, drop.anchor!, drop.side, drop.before);
      else if (floated) input.float(id, floated, wholeGroup);
      if (floated) input.refresh();
      blockClick = true;
      const suppress = (click: MouseEvent) => {
        if (blockClick) {
          click.preventDefault();
          click.stopImmediatePropagation();
        }
      };
      root.addEventListener('click', suppress, { capture: true, once: true });
      view.setTimeout(() => {
        blockClick = false;
        root.removeEventListener('click', suppress, true);
      }, 0);
    };
    const signal = events.signal;
    view.addEventListener('pointermove', move, { signal });
    view.addEventListener('pointerup', up, { signal });
    view.addEventListener(
      'pointercancel',
      (e) => {
        if (e.pointerId === pointer) cancel();
      },
      { signal },
    );
    root.addEventListener(
      'lostpointercapture',
      (e) => {
        if (e.target === captureTarget && e.pointerId === pointer) cancel();
      },
      { signal },
    );
    view.addEventListener('blur', cancel, { signal });
    view.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') cancel();
      },
      { signal },
    );
  }
  function dockByKey(event: KeyboardEvent) {
    if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
    const edge = arrowEdges[event.key];
    const target = event.target as HTMLElement;
    if (!edge || target.closest('.ui-browser-dock') !== root) return;
    let id: string | undefined;
    if (target.matches('.ui-group-header .dock-tab, .ui-floating-tabs .dock-tab'))
      id = target.dataset.tab;
    if (target.matches('.ui-panel-host:not(:modal) > .ui-detached-header'))
      id = target.parentElement?.dataset.panel;
    if (!id || !input.canDrag() || !input.beforeDrop(id, false, event, { side: edge, edge })) return;
    event.preventDefault();
    input.edge(id, edge, false);
    root.querySelector<HTMLElement>('[role="tab"][data-tab="' + CSS.escape(id) + '"]')?.focus();
  }
  if (input.keyboardShortcuts) root.addEventListener('keydown', dockByKey);
  root.addEventListener('pointerdown', down);
  return {
    cancel: () => stop?.(),
    dispose() {
      stop?.();
      root.removeEventListener('pointerdown', down);
      root.removeEventListener('keydown', dockByKey);
      input.preview.clear();
    },
  };
}
