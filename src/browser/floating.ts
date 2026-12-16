/** Manages pointer movement and keyboard navigation for floating. */

import type { DropTarget } from './dropPreview';
import { snapFloating } from './floatingSnap';
import type { Bounds } from './geometry';
import {
  fitFloating,
  floatingHeaderWidth,
  positionFloating,
  resizeDirections,
  resizeFloating,
  type ResizeDirection,
  type FloatingHeaderWidth,
} from './floatingBounds';
import type { DockAppearance, DockFloatBounds } from './types';

export const floatingOrder = '--_dock-floating-order';

export function setFloatingLayer(element: HTMLElement, layer: number) {
  element.style.setProperty(floatingOrder, String(layer));
  element.style.zIndex = `calc(var(--dock-floating-z-index, 20) + var(${floatingOrder}))`;
}

export function createResizeHandles(layer: HTMLElement, translate: (key: string) => string) {
  for (const direction of resizeDirections) {
    const handle = layer.ownerDocument.createElement(direction === 'se' ? 'button' : 'span');
    handle.dataset.resizeEdge = direction;
    if (handle.tagName === 'BUTTON') {
      handle.setAttribute('type', 'button');
      handle.setAttribute('aria-label', translate('Resize floating panel'));
    }
    layer.append(handle);
  }
}

export function bindFloating(
  root: HTMLElement,
  shell: HTMLElement,
  header: HTMLElement,
  grip: HTMLElement,
  commit: (bounds: DockFloatBounds) => void,
  available: () => Bounds,
  options: () => DockAppearance,
  docking: {
    beginDrag(): void;
    endDrag(): void;
    allow(event: PointerEvent, target?: DropTarget): boolean;
    hover(x: number, y: number): DropTarget | undefined;
    previewBounds?(bounds: Bounds): void;
    clear(): void;
    drop(target: DropTarget): void;
  },
) {
  let cancel: (() => void) | undefined;
  const bounds = () => ({
    x: shell.offsetLeft,
    y: shell.offsetTop,
    width: shell.offsetWidth,
    height: shell.offsetHeight,
  });
  function change(
    original: Bounds,
    edge: ResizeDirection | undefined,
    dx: number,
    dy: number,
    headerWidth: FloatingHeaderWidth,
  ) {
    return edge
      ? resizeFloating(original, edge, dx, dy, available(), options(), headerWidth)
      : fitFloating(
          { ...original, x: original.x + dx, y: original.y + dy },
          available(),
          options(),
          headerWidth,
        );
  }
  function start(event: PointerEvent) {
    if (
      shell.hasAttribute('data-float-window') ||
      shell.hasAttribute('data-expanded') ||
      !shell.hasAttribute('data-floating') ||
      shell.ownerDocument !== root.ownerDocument ||
      event.button !== 0 ||
      !event.isPrimary ||
      cancel
    )
      return;
    if (event.currentTarget === header) {
      const control = (event.target as Element).closest('button,input,select,textarea,[contenteditable],.ui-panel-tools,[data-group-actions]');
      if (control && !control.matches('[role=tab]:only-child')) return;
      const tabs = control?.parentElement;
      if (event.pointerType === 'touch' && tabs && tabs.scrollWidth > tabs.clientWidth + 1) return;
    }
    const target = event.currentTarget === grip ? (event.target as HTMLElement) : header;
    const edge = target.dataset.resizeEdge as ResizeDirection | undefined;
    if (edge ? !options().allowResize : !options().allowDrag) return;
    const original = bounds(),
      area = root.getBoundingClientRect();
    const origin = shell.getBoundingClientRect();
    const headerWidth = floatingHeaderWidth(header);
    const neighbors =
      !edge && options().snapFloatingGroups
        ? Array.from(
            root.querySelectorAll<HTMLElement>(
              ':scope > .ui-floating-window, :scope > dialog[open][data-floating]:not([data-float-window])',
            ),
          )
            .filter((el) => el !== shell)
            .map((el) => ({
              x: el.offsetLeft,
              y: el.offsetTop,
              width: el.offsetWidth,
              height: el.offsetHeight,
            }))
        : [];
    let next = original,
      moved = false,
      canDock = false,
      drop: DropTarget | undefined;
    const events = new AbortController();
    const { signal } = events;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return;
      const dx = ((e.clientX - event.clientX) * root.clientWidth) / (area.width || 1);
      const dy = ((e.clientY - event.clientY) * root.clientHeight) / (area.height || 1);
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved && !edge && !docking.allow(e)) {
        finish(false);
        return;
      }
      if (!moved && !edge) docking.beginDrag();
      moved = true;
      if (!edge) {
        canDock ||=
          Math.hypot(dx, dy) > 2 * options().tabHeight ||
          e.clientX < origin.left ||
          e.clientX > origin.right ||
          e.clientY < origin.top ||
          e.clientY > origin.bottom;
        if (!canDock || e.altKey) {
          docking.clear();
          drop = undefined;
        } else drop = docking.hover(e.clientX, e.clientY);
      }
      if (!edge && !drop && options().snapFloatingGroups) {
        const area = available();
        const proposed = { ...original, x: original.x + dx, y: original.y + dy };
        next = fitFloating(
          snapFloating(proposed, area, neighbors, options().gap),
          area,
          options(),
          headerWidth,
        );
      } else next = change(original, edge, dx, dy, headerWidth);
      positionFloating(shell, next, available());
      docking.previewBounds?.(next);
    };
    function finish(save: boolean) {
      events.abort();
      cancel = undefined;
      if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
      if (!edge && moved) docking.endDrag();
      if (save && moved) {
        if (drop) docking.drop(drop);
        else commit(next);
      } else {
        positionFloating(shell, fitFloating(original, available(), options(), headerWidth), available());
        docking.previewBounds?.(original);
      }
    }
    cancel = () => finish(false);
    event.preventDefault();
    target.setPointerCapture(event.pointerId);
    target.addEventListener('pointermove', move, { signal });
    target.addEventListener(
      'pointerup',
      (e) => {
        if (e.pointerId === event.pointerId) {
          move(e);
          if (cancel) finish(!drop || docking.allow(e, drop));
        }
      },
      { signal },
    );
    target.addEventListener('lostpointercapture', cancel, { signal });
    root.ownerDocument.defaultView!.addEventListener('blur', cancel, { signal });
    root.ownerDocument.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          finish(false);
        }
      },
      { signal },
    );
  }
  header.addEventListener('pointerdown', start);
  grip.addEventListener('pointerdown', start);
  const key = (event: KeyboardEvent) => {
    if (
      event.altKey ||
      shell.ownerDocument !== root.ownerDocument ||
      shell.hasAttribute('data-float-window') ||
      shell.hasAttribute('data-expanded') ||
      !shell.hasAttribute('data-floating') ||
      (event.currentTarget === header && event.target !== header)
    )
      return;
    const step = event.shiftKey ? 32 : 8;
    const dx = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
    const dy = event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0;
    if (!dx && !dy) return;
    if (event.currentTarget === grip ? !options().allowResize : !options().allowDrag) return;
    event.preventDefault();
    commit(
      change(bounds(), event.currentTarget === grip ? 'se' : undefined, dx, dy, floatingHeaderWidth(header)),
    );
  };
  header.addEventListener('keydown', key);
  grip.addEventListener('keydown', key);
  return () => {
    cancel?.();
    header.removeEventListener('pointerdown', start);
    grip.removeEventListener('pointerdown', start);
    header.removeEventListener('keydown', key);
    grip.removeEventListener('keydown', key);
  };
}
