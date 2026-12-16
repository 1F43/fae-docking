/** Builds the panel action menu and supports keyboard navigation among its actions. */

import { createMenu, type MenuItem } from '@fae-suite/core/menu';
import { dockIcon, type DockIconName } from './dockIcon';

import type { DockMenuItem, DockMenuContext, DockMenuProvider } from './types';

type MenuCommand = (label: string, run: () => void, icon: DockIconName, destructive?: boolean) => void;

export function bindPanelMenu(
  header: HTMLElement,
  populate: (command: MenuCommand, target: Element) => void,
  getContext: (target: Element) => Omit<DockMenuContext, 'anchor'>,
  customize?: DockMenuProvider,
) {
  function command(item: DockMenuItem): MenuItem {
    if (item.type === 'heading' || item.type === 'separator') return item;
    if (item.type === 'submenu') return { ...item, items: item.items.map(command) };
    const icon = item.icon;
    return { ...item, icon: typeof icon === 'string' ? (doc: Document) => dockIcon(doc, icon) : icon };
  }
  let surface: ReturnType<typeof createMenu> | undefined;
  let triggerButton: HTMLButtonElement | undefined;
  function open(target: Element, x: number, y: number, alignRight = false) {
    const current: DockMenuContext = { ...getContext(target), anchor: { element: target, x, y } };
    const defaults: DockMenuItem[] = [];
    populate(
      (label, run, icon, destructive) =>
        defaults.push({
          id: label.toLowerCase().replace(/ /g, '-'),
          label: current.dock.translate(label),
          run,
          icon,
          destructive,
        }),
      target,
    );
    const items = customize?.(current, defaults) ?? defaults;
    if (items === false) return true;
    const host = header.tagName === 'BUTTON' ? header.parentElement : header;
    if (!host) return false;
    surface ??= createMenu(host, { className: 'ui-group-menu', group: true, checkIcon: doc => dockIcon(doc, 'check') });
    if (triggerButton) triggerButton.popoverTargetElement = surface.element;
    surface.element.dataset.menuPanel = current.panelId;
    return surface.open(items.map(command), current.dock.translate('Panel actions'), x, y, alignRight);
  }
  function trigger(target: EventTarget | null) {
    const el = target as Element | null;
    if (
      el?.closest(
        '.ui-group-menu, .ui-panel-tools, [data-group-actions], input, select, textarea, [contenteditable]',
      )
    )
      return null;
    return el;
  }
  function context(event: MouseEvent) {
    const el = trigger(event.target);
    if (!el || event.defaultPrevented) return;
    open(el, event.clientX, event.clientY);
    event.preventDefault();
    event.stopPropagation();
  }
  function key(event: KeyboardEvent) {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
    const el = trigger(event.target);
    if (!el || event.defaultPrevented) return;
    const rect = el.getBoundingClientRect();
    if (!open(el, rect.left, rect.bottom)) return;
    event.preventDefault();
    event.stopPropagation();
  }
  header.addEventListener('contextmenu', context);
  header.addEventListener('keydown', key);
  return {
    dismiss() {
      surface?.dismiss();
    },
    attachTrigger(handle: HTMLButtonElement) {
      triggerButton = handle;
      handle.onclick = (event) => {
        event.preventDefault();
        if (surface?.element.matches(':popover-open')) surface.dismiss();
        else {
          const rect = handle.getBoundingClientRect();
          open(handle, rect.right, rect.bottom, true);
        }
      };
    },
    dispose() {
      header.removeEventListener('contextmenu', context);
      header.removeEventListener('keydown', key);
      surface?.dispose();
    },
  };
}
