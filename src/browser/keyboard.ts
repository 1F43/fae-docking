/** Manages keyboard navigation and pointer gestures for keyboard. */

import type { BrowserDock, DockEdge, DockTarget } from './types';
import { groupsOf } from './layout';

const arrows: Readonly<Record<string, DockEdge | undefined>> = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'top', ArrowDown: 'bottom',
};

function visibleGroups(dock: BrowserDock, doc: Document) {
  const groups = new Map<HTMLElement, string>();
  for (const home of groupsOf(dock.layout)) for (const id of home.tabs) {
    const frame = dock.getGroupElement(id);
    const tab = dock.getTabElement(id);
    if (!frame || !tab || frame.ownerDocument !== doc || !tab.getClientRects().length) continue;
    if (!groups.has(frame) || tab.getAttribute('aria-selected') === 'true') groups.set(frame, id);
  }
  return Array.from(groups, ([frame, id]) => ({ frame, id }));
}

export function focusNeighbor(dock: BrowserDock, id: string, direction: DockEdge | 'next' | 'previous') {
  const frame = dock.getGroupElement(id);
  if (!frame) return false;
  const groups = visibleGroups(dock, frame.ownerDocument);
  const index = groups.findIndex(group => group.frame === frame);
  if (index < 0 || groups.length < 2) return false;
  if (direction === 'next' || direction === 'previous') {
    const offset = direction === 'next' ? 1 : -1;
    return dock.focusPanel(groups[(index + offset + groups.length) % groups.length].id);
  }
  const origin = frame.getBoundingClientRect();
  const horizontal = direction === 'left' || direction === 'right';
  const sign = direction === 'left' || direction === 'top' ? -1 : 1;
  let nearest: string | undefined, best = Infinity;
  for (const group of groups) {
    const box = group.frame.getBoundingClientRect();
    const dx = box.left + box.width / 2 - origin.left - origin.width / 2;
    const dy = box.top + box.height / 2 - origin.top - origin.height / 2;
    const forward = sign * (horizontal ? dx : dy);
    const distance = forward + 2 * Math.abs(horizontal ? dy : dx);
    if (forward > 0 && distance < best) { nearest = group.id; best = distance; }
  }
  return nearest !== undefined && dock.focusPanel(nearest);
}

export function bindWorkspaceKeyboard(root: HTMLElement, dock: BrowserDock,
  allow: (id: string, group: boolean, event: KeyboardEvent, target?: DockTarget) => boolean,
) {
  const doc = root.ownerDocument;
  const status = doc.createElement('span');
  status.className = 'dock-announcement';
  status.setAttribute('role', 'status');
  root.append(status);
  const overlay = doc.createElement('div');
  overlay.className = 'dock-drop-region ui-group-drop-region';
  overlay.setAttribute('aria-hidden', 'true');
  const fill = doc.createElement('div');
  fill.className = 'dock-drop-preview';
  overlay.append(fill);
  let source: string | undefined, target: DockTarget | undefined;
  function cancel() {
    source = target = undefined;
    status.textContent = '';
    overlay.remove();
  }
  function choices() {
    const entries = visibleGroups(dock, doc).filter(({ id }) => {
      const kind = dock.getPanelLocation(id)?.kind;
      return id !== source && kind !== 'dialog';
    });
    const current = dock.getPanelLocation(source!);
    const sibling = current?.tabs.find(id => id !== source);
    const frame = dock.getGroupElement(source!);
    if (sibling && frame && current?.kind !== 'autoHide' && !entries.some(entry => entry.frame === frame))
      entries.push({ frame, id: sibling });
    return entries;
  }
  function preview(id: string, side: DockTarget['side']) {
    if (dock.getPanelLocation(id)?.kind === 'autoHide') side = 'center';
    target = { anchor: id, side };
    const allowed = dock.canDrop(source, target);
    overlay.remove();
    if (allowed) {
      overlay.dataset.side = side;
      const frame = dock.getGroupElement(id);
      (frame?.querySelector(':scope > .ui-group-chrome') ?? frame)?.append(overlay);
    }
    const label = dock.getTabElement(id)?.textContent?.trim() || id;
    status.textContent = [label, dock.translate(side), allowed ? dock.translate('Enter to dock') : dock.translate('Unavailable')].join(', ');
  }
  function keydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing) return;
    const path = event.composedPath().filter((node): node is HTMLElement => 'dataset' in node);
    if (path.find(node => node.matches('.ui-browser-dock')) !== root) return;
    const id = path.find(node => node.dataset.tab || node.dataset.railTab || node.dataset.panel);
    if (event.key !== 'F6' && path.some(node => node.matches('input, textarea, select, [contenteditable=true]'))) return;
    const panel = id?.dataset.tab ?? id?.dataset.railTab ?? id?.dataset.panel;
    if (source) {
      if (event.key === 'Escape') cancel();
      else if (event.key === 'Tab') {
        const entries = choices();
        if (!entries.length) { cancel(); return; }
        const index = entries.findIndex(entry => entry.id === target?.anchor);
        preview(entries[(index + (event.shiftKey ? -1 : 1) + entries.length) % entries.length].id, 'center');
      } else if (arrows[event.key] || event.key === 'Home') preview(target!.anchor!, arrows[event.key] ?? 'center');
      else if (event.key === 'Enter') {
        const id = source, drop = target!;
        cancel();
        if (dock.options.allowDrag && allow(id, false, event, drop)) {
          dock.move(id, drop.anchor!, drop.side);
          dock.focusPanel(id);
        }
      } else return;
    } else if (panel && event.key === 'F6' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (!dock.focusNextPanel(panel, event.shiftKey ? 'previous' : 'next')) return;
    } else if (panel && id?.matches('[role=tab],[data-rail-tab]') && event.altKey && arrows[event.key] && !event.shiftKey) {
      if (!dock.focusNextPanel(panel, arrows[event.key]!)) return;
    } else if (panel && id?.matches('[role=tab],[data-rail-tab]') && event.ctrlKey && !event.altKey &&
        !event.metaKey && event.key.toLowerCase() === 'm' && dock.options.allowDrag) {
      if (!allow(panel, false, event)) return;
      source = panel;
      const first = choices()[0];
      if (!first) { cancel(); return; }
      preview(first.id, 'center');
      status.textContent = dock.translate('Tab selects a panel. Arrows choose a side. Home selects center. Escape cancels.') + ' ' + status.textContent;
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }
  root.addEventListener('keydown', keydown, true);
  root.addEventListener('pointerdown', cancel);
  doc.defaultView!.addEventListener('blur', cancel);
  const stop = dock.on('layoutChanged', event => { if (!event.dataOnly) cancel(); });
  return () => {
    stop();
    cancel();
    status.remove();
    root.removeEventListener('keydown', keydown, true);
    root.removeEventListener('pointerdown', cancel);
    doc.defaultView?.removeEventListener('blur', cancel);
  };
}
