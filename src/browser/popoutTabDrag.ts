/** Manages pointer movement and click actions for popout tab drag. */

import { paneSide } from './dropPreview';
import type { BrowserDock, DockTarget } from './types';
import { tabPointerIntent, tabScrollAxis } from './tabGesture';

export function bindPopoutTabDrag(
  root: HTMLElement,
  bar: HTMLElement,
  allow: (id: string, event: PointerEvent, phase: 'start' | 'preview' | 'drop', target?: DockTarget) => boolean,
  returnTab: (id: string) => void,
  dock: BrowserDock,
) {
  const win = root.ownerDocument.defaultView!;
  const overlay = root.ownerDocument.createElement('div');
  overlay.className = 'dock-drop-region ui-group-drop-region';
  overlay.setAttribute('aria-hidden', 'true');
  const fill = root.ownerDocument.createElement('div');
  fill.className = 'dock-drop-preview';
  overlay.append(fill);
  let cancel: (() => void) | undefined;
  function down(start: PointerEvent) {
    const tab = (start.target as Element).closest<HTMLElement>('.dock-tab');
    const id = tab?.dataset.tab;
    if (!tab || !id || tab.closest('.ui-browser-dock') !== root || !start.isPrimary || start.button ||
        start.defaultPrevented || !root.hasAttribute('data-draggable')) return;
    cancel?.();
    const axis = tabScrollAxis(tab.closest('[role=tablist]'), start);
    const events = new win.AbortController();
    const options = { signal: events.signal };
    let dragging = false;
    const inside = (e: PointerEvent) => {
      const box = bar.getBoundingClientRect();
      return e.clientY >= box.top && e.clientY < box.bottom && e.clientX >= box.left && e.clientX < box.right;
    };
    function destination(e: PointerEvent) {
      const hit = root.ownerDocument.elementFromPoint(e.clientX, e.clientY);
      const frame = hit?.closest<HTMLElement>('[data-panel],[data-group]');
      if (!frame || !root.contains(frame)) return;
      const header = frame.querySelector<HTMLElement>('header');
      let anchor = hit?.closest<HTMLElement>('[data-tab]')?.dataset.tab ?? frame.dataset.panel ?? header?.dataset.anchor;
      if (anchor === id) anchor = dock.getPanePanelIds(id!).find(sibling => sibling !== id);
      if (!anchor) return;
      const side = paneSide(e.clientX, e.clientY, frame.getBoundingClientRect(), header?.getBoundingClientRect(), dock.options.edgeActivationSize);
      return { frame, target: { anchor, side } };
    }
    const finish = () => {
      overlay.remove();
      events.abort();
      delete bar.dataset.tabDrag;
      delete tab.dataset.dragSource;
      if (dragging && tab.hasPointerCapture(start.pointerId)) tab.releasePointerCapture(start.pointerId);
      cancel = undefined;
    };
    cancel = finish;
    win.addEventListener('pointermove', e => {
      if (e.pointerId !== start.pointerId) return;
      if (!dragging) {
        const intent = tabPointerIntent(e.clientX - start.clientX, e.clientY - start.clientY, axis);
        if (intent === 'pending') return;
        if (intent === 'scroll' || !allow(id, e, 'start')) return finish();
        dragging = true;
        tab.setPointerCapture(start.pointerId);
        if (e.pointerType === 'touch') {
          tab.addEventListener('touchmove', move => {
            if (move.cancelable && move.touches.length === 1) move.preventDefault();
          }, { ...options, passive: false });
        }
        tab.dataset.dragSource = '';
      }
      const home = inside(e);
      const picked = !home && destination(e);
      if (picked && allow(id, e, 'preview', picked.target)) {
        overlay.dataset.side = picked.target.side;
        const host = picked.frame.querySelector(':scope > .ui-group-chrome') ?? picked.frame;
        if (overlay.parentElement !== host) host.append(overlay);
      } else overlay.remove();
      bar.dataset.tabDrag = home && allow(id, e, 'preview') ? 'over' : 'ready';
    }, options);
    win.addEventListener('pointerup', e => {
      if (e.pointerId !== start.pointerId) return;
      const drop = dragging && inside(e);
      const picked = dragging && !drop && destination(e);
      finish();
      if (dragging) {
        const suppress = (event: MouseEvent) => { event.preventDefault(); event.stopImmediatePropagation(); };
        tab.addEventListener('click', suppress, { capture: true, once: true });
        win.setTimeout(() => tab.removeEventListener('click', suppress, true), 0);
      }
      if ((drop || picked) && allow(id, e, 'drop', picked ? picked.target : undefined)) {
        const commit = () => {
          if (!root.contains(tab)) return;
          if (picked) dock.move(id, picked.target.anchor, picked.target.side);
          else returnTab(id);
        };
        if (e.pointerType === 'touch' && 'ontouchend' in win) {
          // Moving the tab on pointerup detaches the target before its native touchend.
          tab.addEventListener('touchend', end => {
            if (end.cancelable) end.preventDefault();
            commit();
          }, { once: true, passive: false });
        } else commit();
      }
    }, options);
    tab.addEventListener('lostpointercapture', e => { if (e.pointerId === start.pointerId) finish(); }, options);
    win.addEventListener('pointercancel', e => { if (e.pointerId === start.pointerId) finish(); }, options);
    win.addEventListener('blur', finish, options);
    win.addEventListener('keydown', e => { if (e.key === 'Escape') finish(); }, options);
  }
  root.addEventListener('pointerdown', down);
  return () => { cancel?.(); root.removeEventListener('pointerdown', down); };
}
