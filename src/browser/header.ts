/** Manages click actions for header. */

import { windowAction } from './windowAction';
import { createMenu } from '@fae-suite/core/menu';
import { dockIcon } from './dockIcon';
import { bindPanelMenu } from './panelMenu';
import { drawTabList } from './tabList';
import { tabOverflow } from './tabOverflow';
import { fitHeader, hiddenByHeaderFit } from './headerFit';
import { hasDefaultCommands } from './menuDefaults';
import { railMembers } from './layout';
import type { BrowserDock, BrowserGroup, DockAppearance, DockPanelDefinition } from './types';

interface HeaderConfig {
  group: BrowserGroup;
  options: DockAppearance;
  dock: BrowserDock;
  panel(id: string): DockPanelDefinition;
  panelDomId(id: string): string;
  contextMenu?: import('./types').DockMenuProvider;
  onAddTab?: import('./types').DockWorkspaceOptions['onAddTab'];
  groupActions?(group: BrowserGroup, dock: BrowserDock): HTMLElement | undefined;
  maximized: boolean;
  detached?: 'floating' | 'dialog';
  flyoutEdge?: import('./types').DockEdge;
  openDialog(id: string): void;
}

function action(doc: Document, label: string, icon: Parameters<typeof dockIcon>[1], run?: () => void) {
  const button = doc.createElement('button');
  button.type = 'button';
  button.dataset.uiTooltip = label;
  button.setAttribute('aria-label', label);
  button.append(dockIcon(doc, icon));
  if (run) button.addEventListener('click', run);
  return button;
}

interface HeaderTabs {
  tabs: HTMLElement;
  list: ReturnType<typeof drawTabList>;
  overflow: ReturnType<typeof tabOverflow>;
}

export function drawHeader(header: HTMLElement, config: HeaderConfig, reuse?: HeaderTabs) {
  const { group, options, dock } = config,
    doc = header.ownerDocument;
  header.dataset.headerPosition = group.headerPosition ?? options.tabPosition;
  const t = dock.translate;
  const tabs = reuse?.tabs ?? doc.createElement('div'),
    actions = doc.createElement('div');
  tabs.classList.add('dock-tabs');
  tabs.classList.toggle('ui-floating-tabs', !!config.detached);
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', t('Panels'));
  actions.className = 'ui-header-actions';
  const list = reuse?.list ?? drawTabList(tabs, group, dock, config.panel, config.panelDomId,
    config.detached ?? (config.flyoutEdge ? 'flyout' : 'docked'));
  const { sorted, editors, title } = list;
  const previousTab = header.dataset.anchor;
  list.select(group.activeTab);
  header.dataset.anchor = group.activeTab;
  let menu: ReturnType<typeof bindPanelMenu> | undefined;
  let active = group.activeTab;
  let handle: HTMLButtonElement | undefined;
  let selectorLabel: HTMLSpanElement | undefined;
  let selector: HTMLButtonElement | undefined;
  let tabMenu: ReturnType<typeof createMenu> | undefined;
  let custom: HTMLElement | undefined;
  const showPin = (id: string) => !config.detached && options.showPinButton !== false &&
    !!(config.flyoutEdge || group.dockEdge || options.showGroupPin) && dock.canPerform(id, config.flyoutEdge ? 'dock' : 'autoHide');
  const showMaximize = (id: string) => !!options.showMaximize && !config.flyoutEdge && config.detached !== 'dialog' &&
    (config.maximized || dock.canPerform(id, 'maximize', true));
  const showClose = (id: string) => !!options.showClose && config.panel(id).canClose?.(id) !== false;
  const hasPin = !!active && showPin(active), hasMaximize = !!active && showMaximize(active), hasClose = !!active && showClose(active);
  let add: HTMLButtonElement | undefined;
  if (group.tabs.length) {
    if (options.tabOverflow === 'menu') {
      const label = t('Select a tab');
      const button = selector = doc.createElement('button');
      button.type = 'button';
      button.className = 'ui-tabs-menu';
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-haspopup', 'menu');
      button.setAttribute('aria-expanded', 'false');
      selectorLabel = doc.createElement('span');
      selectorLabel.textContent = title(active);
      button.append(selectorLabel, dockIcon(doc, 'down'));
      button.onclick = () => {
        if (!tabMenu) {
          tabMenu = createMenu(header, { className: 'ui-group-menu', checkIcon: doc => dockIcon(doc, 'check') });
          const surface = tabMenu.element;
          surface.addEventListener('toggle', () => {
            button.setAttribute('aria-expanded', String(surface.matches(':popover-open')));
          });
        }
        if (tabMenu.element.matches(':popover-open')) {
          tabMenu.dismiss();
          return;
        }
        const rect = button.getBoundingClientRect();
        const items = sorted.map(id => ({ id, label: title(id), checked: id === active, run: () => dock.activate(id) }));
        tabMenu.open(items, label, rect.right, rect.bottom, true);
      };
      actions.append(button);
    }
    if (config.groupActions) {
      custom = config.groupActions(group, dock);
      if (custom) {
        custom.dataset.groupActions = '';
        actions.append(custom);
      }
    }
    let pin: HTMLButtonElement | undefined;
    const addTab = () => {
      const anchor = hiddenByHeaderFit(add) ? handle : add;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      config.onAddTab?.(active, dock, { element: anchor, x: rect.left, y: rect.bottom, aboveY: rect.top });
    };
    menu = bindPanelMenu(
      header,
      (command, target) => {
        const id = target.closest<HTMLElement>('[data-tab]')?.dataset.tab ?? active;
        if (config.detached === 'dialog') {
          command('Close dialog', () => dock.showDialog(null), 'close');
          return;
        }
        if (config.detached === 'floating') {
          command('Rename tab', () => editors.get(id)?.(), 'rename');
          command('Show panel as dialog', () => config.openDialog(id), 'dialog');
          if (dock.canPerform(id, 'dock')) command('Dock panel', () => dock.dockPanel(id), 'dock');
          if (config.panel(id).allowNativePopout && !header.closest('.ui-native-workspace'))
            command('Open group in new window', () => dock.popoutGroup(id), 'float');
          if (dock.getGroupPanelIds(id).length > 1) {
            if (dock.canPerform(id, 'dock', true)) command('Dock group', () => dock.dockGroup(id), 'dock');
            command('Close panel', () => dock.closePane(id), 'close', true);
          }
          if (options.showMaximize && (config.maximized || dock.canPerform(id, 'maximize', true)))
            command(config.maximized ? 'Restore panel' : 'Maximize panel',
              () => dock.maximize(config.maximized ? null : id), config.maximized ? 'restore' : 'maximize');
          if (config.panel(id).canClose?.(id) !== false)
            command('Close tab', () => dock.close(id), 'close', true);
          return;
        }
        if (config.flyoutEdge) {
          if (dock.canPerform(id, 'dock')) command('Pin panel', () => dock.dockPanel(id), 'pin');
          if (railMembers(dock.layout, config.flyoutEdge).length > 1 && dock.canPerform(id, 'dock', true))
            command('Pin group', () => dock.dockGroup(id), 'pin');
          if (dock.canPerform(id, 'float')) command('Float panel', () => dock.floatPanel(id), 'float');
          if (config.panel(id).canClose?.(id) !== false)
            command('Close tab', () => dock.close(id), 'close', true);
          return;
        }
        const pinned = group.pinnedTabs?.includes(id);
        if (dock.canPerform(active, 'autoHide') && hiddenByHeaderFit(pin)) command('Auto-hide panel', () => dock.autoHide(active), 'pin');
        command('Rename tab', () => editors.get(id)?.(), 'rename');
        command('Show panel as dialog', () => config.openDialog(id), 'dialog');
        if (dock.canPerform(id, 'float')) command('Float panel', () => dock.floatPanel(id), 'float');
        if (config.panel(id).allowNativePopout && !header.closest('.ui-native-workspace'))
          command('Open group in new window', () => dock.popoutGroup(id), 'float');
        command(pinned ? 'Unpin tab' : 'Pin tab', () => dock.pin(id, !pinned), 'pin');
        if (!target.closest('[data-tab]')) {
          if (group.tabs.length > 1) {
            command('Float group', () => dock.floatGroup(active), 'float');
            command('Close panel', () => dock.closeGroup(active), 'close', true);
          }
          if ((group.dockEdge || options.showGroupPin) && group.tabs.length > 1)
            command('Auto-hide group', () => dock.autoHideGroup(active), 'pin');
          command(
            group.folded ? 'Expand group' : 'Collapse group',
            () => dock.fold(active, !group.folded),
            group.folded ? 'down' : 'up',
          );
        }
        if (options.showMaximize && (config.maximized || dock.canPerform(id, 'maximize', true)))
          command(
            config.maximized ? 'Restore group' : 'Maximize group',
            () => dock.maximize(config.maximized ? null : id),
            config.maximized ? 'restore' : 'maximize',
          );
        if (config.panel(id).canClose?.(id) !== false)
          command('Close tab', () => dock.close(id), 'close', true);
      },
      (target) => ({
        panelId: target.closest<HTMLElement>('[data-tab]')?.dataset.tab ?? active,
        location: config.detached ?? (config.flyoutEdge ? 'flyout' : target.closest('[data-tab]') ? 'tab' : 'header'),
        dock,
      }),
      config.contextMenu,
    );
    if (config.detached !== 'dialog' && options.showAddButton && config.onAddTab) {
      add = action(doc, t('Add tab'), 'add', addTab);
      add.dataset.dockShortcut = 'add';
      add.className = 'ui-add-tab';
    }
    if (!config.detached && !config.flyoutEdge && options.showCollapseButton !== false) {
      const fold = action(
        doc,
        t(group.folded ? 'Expand group' : 'Collapse group'),
        group.folded ? 'down' : 'up',
        () => dock.fold(active, !group.folded),
      );
      fold.className = 'ui-fold-button';
      fold.dataset.dockShortcut = 'collapse';
      fold.setAttribute('aria-expanded', String(!group.folded));
      actions.append(fold);
    }
    if (options.showMenuButton !== false) {
      handle = action(doc, t('Group actions'), 'more');
      menu.attachTrigger(handle);
      handle.className = options.allowDrag && config.detached !== 'dialog' ? 'ui-group-handle' : 'ui-menu-trigger';
      handle.dataset.anchor = active;
      handle.dataset.uiTooltip = t(options.allowDrag && config.detached !== 'dialog' ? 'Drag group or click for actions' : 'Group actions');
      actions.append(handle);
    }
    const edge = group.dockEdge;
    if (config.detached === 'floating' && options.showDockButton !== false && dock.canPerform(active, 'dock')) {
      const button = action(doc, t('Dock'), 'dock', () => dock.dockPanel(active));
      button.className = 'dock-button';
      button.dataset.dockShortcut = 'dock';
      button.dataset.uiTooltip = t('Return panel to its dock');
      actions.append(button);
    }
    if (hasPin) {
      const label = config.flyoutEdge ? t('Pin') : edge ? t('Unpin from ' + edge) : t('Auto-hide panel');
      const unpin = action(doc, label, 'pin', () => config.flyoutEdge ? dock.dockPanel(active) : dock.autoHide(active));
      unpin.className = 'ui-unpin-button';
      pin = unpin;
      pin.dataset.dockShortcut = 'pin';
      actions.append(unpin);
    }
    if (hasMaximize)
      actions.append(
        windowAction(
          doc,
          config.maximized ? 'restore' : 'maximize',
          t(config.detached ? (config.maximized ? 'Restore panel' : 'Maximize panel') : (config.maximized ? 'Restore group' : 'Maximize group')),
          () => dock.maximize(config.maximized ? null : active),
        ),
      );
    if (config.detached === 'dialog') {
      if (options.showDialogCloseButton !== false)
        actions.append(windowAction(doc, 'close', t('Close dialog'), () => dock.showDialog(null)));
    } else if (hasClose)
      actions.append(windowAction(doc, 'close', t('Close tab'), () => dock.close(active)));
  }
  const previous = reuse ? 0 : header.querySelector<HTMLElement>('.dock-tabs')?.scrollLeft ?? 0;
  const wraps = options.tabOverflow === 'wrap';
  const overflow = reuse?.overflow ?? tabOverflow(tabs, !wraps && options.showTabScrollButtons !== false, t, wraps);
  if (reuse) {
    while (header.lastElementChild && header.lastElementChild !== overflow.strip) header.lastElementChild.remove();
    header.append(...(add ? [add] : []), actions);
  } else header.replaceChildren(overflow.strip, ...(add ? [add] : []), actions);
  for (const button of actions.querySelectorAll<HTMLElement>(':scope > [data-window-action]'))
    button.dataset.dockShortcut = button.dataset.windowAction === 'close' ? 'close' : 'maximize';
  const stopFit = fitHeader(header, options, () => hasDefaultCommands(config.contextMenu, active));
  if (previous) tabs.scrollLeft = previous;
  if (previousTab && previousTab !== active) overflow.reveal(list.button(active));

  function select(next: BrowserGroup) {
    const id = next.activeTab;
    if (config.detached || config.flyoutEdge || showPin(id) !== hasPin ||
        showMaximize(id) !== hasMaximize || showClose(id) !== hasClose) return false;
    const nextCustom = config.groupActions?.(next, dock);
    if (nextCustom !== custom) {
      if (nextCustom) {
        nextCustom.dataset.groupActions = '';
        actions.insertBefore(nextCustom, custom ?? (selector ? selector.nextSibling : actions.firstChild));
      }
      custom?.remove();
      custom = nextCustom;
    }
    menu?.dismiss();
    active = id;
    list.select(id);
    overflow.reveal(list.button(id));
    header.dataset.anchor = id;
    if (handle) handle.dataset.anchor = id;
    if (selectorLabel) selectorLabel.textContent = title(id);
    stopFit.schedule();
    return true;
  }
  const dispose = (keepTabs = false) => {
    stopFit();
    menu?.dispose();
    tabMenu?.dispose();
    if (!keepTabs) {
      overflow.dispose?.();
      list.dispose();
    }
  };
  return Object.assign(dispose, { select, strip: { tabs, list, overflow } });
}
