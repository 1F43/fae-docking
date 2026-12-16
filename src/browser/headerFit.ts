/** Measures the dock header and updates which controls fit in it. */

import type { DockAppearance, DockHeaderButton } from './types';

const custom = '[data-dock-hide="when-narrow"],[data-dock-hide-when-narrow]:not([data-dock-hide-when-narrow="false"])';
const restoreDisplay = Symbol('restoreDisplay');
const measureCompact = Symbol('measureCompact');
type HeaderElement = HTMLElement & {
  [restoreDisplay]?: () => void;
  [measureCompact]?: (measure: () => number, preferred: number) => number;
};

export function compactHeaderWidth(header: HTMLElement, measure: () => number, preferred: number) {
  return (header as HeaderElement)[measureCompact]?.(measure, preferred) ?? preferred;
}

export function hiddenByHeaderFit(element?: HTMLElement) {
  return !!element && !!(element as HeaderElement)[restoreDisplay];
}

export function fitHeader(header: HTMLElement, options: DockAppearance, hasDefaultMenu: () => boolean) {
  const hidden = new Set<HTMLElement>();
  let frame = 0;
  let stopped = false;
  const view = header.ownerDocument.defaultView!;
  const resize = new ResizeObserver(schedule);
  const changes = new MutationObserver(observe);

  function schedule() {
    if (!frame && !stopped) frame = view.requestAnimationFrame(fit);
  }

  function observe() {
    changes.disconnect();
    const roots = [header, ...Array.from(header.querySelectorAll('slot')).flatMap(slot =>
      slot.assignedElements({ flatten: true }) as HTMLElement[])];
    for (const root of roots) changes.observe(root, { subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ['data-dock-hide', 'data-dock-hide-when-narrow', 'hidden'] });
    schedule();
  }

  function restore() {
    for (const el of hidden) (el as HeaderElement)[restoreDisplay]?.();
    hidden.clear();
  }

  function hide(el: HTMLElement) {
    (el as HeaderElement)[restoreDisplay]?.();
    const display = el.style.getPropertyValue('display');
    const priority = el.style.getPropertyPriority('display');
    el.style.setProperty('display', 'none', 'important');
    hidden.add(el);
    (el as HeaderElement)[restoreDisplay] = () => {
      if (el.style.display === 'none' && el.style.getPropertyPriority('display') === 'important')
        el.style.setProperty('display', display, priority);
      hidden.delete(el);
      delete (el as HeaderElement)[restoreDisplay];
    };
  }

  const canHideAdd = options.hideWhenNarrow === true ||
    (Array.isArray(options.hideWhenNarrow) && options.hideWhenNarrow.includes('add'));

  function candidates() {
    const { hideWhenNarrow, showMenuButton } = options;
    const allShortcuts = hideWhenNarrow === true && hasDefaultMenu();
    const entries: HTMLElement[] = [];
    function collect(root: HTMLElement) {
      for (const el of root.querySelectorAll<HTMLElement>(custom + ',[data-dock-shortcut],slot')) {
        if (el.localName === 'slot') {
          for (const child of (el as HTMLSlotElement).assignedElements({ flatten: true }) as HTMLElement[]) {
            if (child.matches(custom)) entries.push(child);
            else collect(child);
          }
        } else if (el.matches(custom) || (el.dataset.dockShortcut === 'add' && canHideAdd) ||
          (showMenuButton !== false && (allShortcuts ||
          (Array.isArray(hideWhenNarrow) && hideWhenNarrow.includes(el.dataset.dockShortcut as DockHeaderButton))))) {
          entries.push(el);
        }
      }
    }
    collect(header);
    return entries;
  }

  function fit() {
    frame = 0;
    restore();
    if (!header.clientWidth) return;
    const tabs = header.querySelector<HTMLElement>('.ui-tab-strip > [role="tablist"]');
    const title = tabs?.querySelector<HTMLElement>('[aria-selected="true"]');
    const short = () => header.scrollWidth > header.clientWidth + 1 ||
      (!!tabs && !!title && title.offsetWidth > tabs.clientWidth + 1);
    const add = canHideAdd && header.querySelector<HTMLElement>(':scope > [data-dock-shortcut="add"]');
    if (add && add.offsetWidth && !add.matches(':focus-within') &&
        (short() || (tabs && tabs.scrollWidth > tabs.clientWidth + 1))) {
      hide(add);
    }
    if (!short()) return;
    for (const el of candidates().reverse()) {
      if (!short()) break;
      if (!el.getClientRects().length || el.matches(':focus-within')) continue;
      hide(el);
    }
  }

  resize.observe(header);
  if (header.matches('.ui-detached-header')) (header as HeaderElement)[measureCompact] = (measure, preferred) => {
    const items = candidates().filter(el => el.offsetWidth && !el.matches(':focus-within'));
    if (!items.length) return preferred;
    items.forEach(hide);
    try { return measure(); }
    finally {
      for (const el of items) (el as HeaderElement)[restoreDisplay]?.();
    }
  };
  for (const el of header.children) resize.observe(el);
  header.addEventListener('slotchange', observe);
  header.addEventListener('focusout', schedule);
  observe();
  return Object.assign(() => {
    stopped = true;
    view.cancelAnimationFrame(frame);
    changes.disconnect();
    resize.disconnect();
    delete (header as HeaderElement)[measureCompact];
    header.removeEventListener('slotchange', observe);
    header.removeEventListener('focusout', schedule);
    restore();
  }, { schedule });
}
