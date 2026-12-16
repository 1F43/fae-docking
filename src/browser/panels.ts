/** Manages pointer gestures and focus entry for panels. */

import { disposeContent, isolateContent, showMountError } from './contentLifecycle';
import { createDomId } from '@fae-suite/core';
import { AnchoredHeader } from './anchoredHeader';
import { openModal } from '@fae-suite/core/dialog';
import { drawHeader } from './header';
import type { NativePopouts } from './nativePopouts';
import type { FloatingCell } from './floatingWindow';
import { edgeShortcuts } from './gestures';
import { findDockLeaf } from '../DockTree';
import { dockedGroup, floatingActive, floatingMembers } from './layout';
import { PanelSlide, type SlidingPanel } from './panelSlide';
import type { DropPreview } from './dropPreview';
import { bindFloating, createResizeHandles, floatingOrder, setFloatingLayer } from './floating';
import { fitFloating, floatingHeaderWidth, positionFloating, type FloatingHeaderWidth } from './floatingBounds';
import { attachDockScroll } from './scroll';
import { position, type Bounds } from './geometry';
import type {
  BrowserDock,
  DockFloatBounds,
  DockAppearance,
  DockPanelContent,
  DockPanelDefinition,
} from './types';

interface Panel extends SlidingPanel {
  title: HTMLElement;
  headerOptions?: DockAppearance;
  headerPosition?: DockAppearance['tabPosition'];
  headerGroup?: import('./types').BrowserGroup;
  headerExpanded?: boolean;
  preserveGroupControl?: boolean;
  stopHeader?: () => void;
  content?: DockPanelContent;
  data?: unknown;
  headerTools?: HTMLElement;
  control?: HTMLElement;
  disposeHeader?: () => void;
  anchoredHeader?: AnchoredHeader;
  mountFailed?: boolean;
  headerFailed?: boolean;
  mounted: boolean;
  visible: boolean;
  modal: boolean;
  closeModal?: () => void;
  resizeGrip: HTMLElement;
  floatHeaderWidth: FloatingHeaderWidth;
  disposeFloating(): void;
  disposeScroll(): void;
}

function syncAttribute(element: HTMLElement, name: string, value: string | null) {
  if (element.getAttribute(name) === value) return;
  if (value === null) element.removeAttribute(name);
  else element.setAttribute(name, value);
}

export class PanelHosts {
  readonly parking: HTMLElement;
  private readonly idPrefix = createDomId('ui-dock') + '-';
  readonly domId = (id: string) => this.idPrefix + encodeURIComponent(id);
  get(id: string) { return this.panels.get(id); }
  private front = 0;
  nextLayer() {
    this.front += 4;
    return this.front;
  }
  private readonly panels = new Map<string, Panel>();

  constructor(
    private readonly root: HTMLElement,
    private readonly native: NativePopouts,
    private readonly dismiss: () => void,
    private readonly dock: BrowserDock,
    private readonly preview: DropPreview,
    private readonly available: () => Bounds,
    private readonly menus: import('./types').DockMenuProvider,
    private readonly definition: (id: string) => DockPanelDefinition,
    private readonly addTab: import('./types').DockWorkspaceOptions['onAddTab'],
    private readonly groupActions: import('./types').DockWorkspaceOptions['groupActions'],
    private readonly raiseWindow: (key: string) => void,
    private readonly dropGroupAtEdge: (id: string, edge: import('./types').DockEdge) => void,
    private readonly allowDrag: (
      id: string,
      group: boolean,
      event: PointerEvent,
      target?: import('./types').DockTarget,
    ) => boolean,
    private readonly sizeObserver?: ResizeObserver,
  ) {
    this.parking = root.ownerDocument.createElement('div');
    this.parking.hidden = true;
    root.append(this.parking);
  }

  private moveHeader(target: HTMLElement, tools: HTMLElement, before: Element | null = null) {
    if (tools.parentElement === target) return;
    if (
      tools.isConnected &&
      tools.ownerDocument === target.ownerDocument &&
      target.isConnected &&
      'moveBefore' in target &&
      typeof target.moveBefore === 'function'
    )
      target.moveBefore(tools, before);
    else target.insertBefore(tools, before);
  }

  parkHeaders(header: HTMLElement) {
    const parking = header.closest('.ui-native-workspace')?.querySelector<HTMLElement>('[data-header-parking]');
    for (const tools of header.querySelectorAll<HTMLElement>('.ui-header-actions > .ui-panel-tools'))
      this.moveHeader(parking ?? this.parking, tools);
  }

  private create(id: string): Panel {
    const doc = this.root.ownerDocument;
    const shell = doc.createElement('dialog');
    shell.className = 'ui-panel-host';
    this.sizeObserver?.observe(shell);
    shell.dataset.panel = id;
    shell.id = this.domId(id);
    const title = doc.createElement('header');
    title.className = 'dock-header ui-group-header ui-detached-header';
    title.setAttribute('part', 'header detached-header');
    const body = doc.createElement('div');
    body.className = 'ui-panel-body';
    body.setAttribute('part', 'panel');
    const scrollFrame = doc.createElement('div');
    scrollFrame.className = 'ui-panel-scroll';
    scrollFrame.append(body);
    const resizeGrip = doc.createElement('div');
    resizeGrip.className = 'ui-float-resize';
    resizeGrip.hidden = true;
    shell.append(title, scrollFrame, resizeGrip);
    const disposeFloating = bindFloating(
      this.root,
      shell,
      title,
      resizeGrip,
      (bounds) => this.dock.floatPanel(id, bounds),
      this.available,
      () => this.dock.options,
      {
        allow: (event, target) => {
          const group = findDockLeaf(this.dock.layout, id);
          return this.allowDrag(id, !!group && floatingMembers(group, id).length > 1, event, target);
        },
        beginDrag: () => this.preview.beginDrag(this.dock.getGroupPanelIds(id)),
        endDrag: () => this.preview.endDrag(),
        hover: (x, y) => this.preview.show(x, y, id, true),
        clear: () => this.preview.clear(),
        drop: (target) => {
          const source = findDockLeaf(this.dock.layout, id);
          const whole = !!source && floatingMembers(source, id).length > 1;
          if (target.autoHide && target.edge) {
            if (whole) this.dock.autoHideGroup(id, target.edge);
            else this.dock.autoHide(id, target.edge);
          } else if (target.edge) {
            if (whole) this.dropGroupAtEdge(id, target.edge);
            else this.dock.dockToEdge(id, target.edge);
          } else {
            if (whole) this.dock.moveGroup(id, target.anchor!, target.side);
            else this.dock.move(id, target.anchor!, target.side);
          }
        },
      },
    );
    const raise = () => {
      if (shell.dataset.floatWindow) this.raiseWindow(shell.dataset.floatWindow);
      else if (shell.hasAttribute('data-floating')) setFloatingLayer(shell, this.nextLayer());
    };
    shell.addEventListener('pointerdown', raise, true);
    shell.addEventListener('focusin', raise);
    const disposeScroll = attachDockScroll(scrollFrame, body, { measureOnMount: false });
    shell.addEventListener('pointerdown', (event) => {
      if (event.target !== shell || !shell.matches(':modal')) return;
      const box = shell.getBoundingClientRect();
      if (
        event.clientX < box.left ||
        event.clientX > box.right ||
        event.clientY < box.top ||
        event.clientY > box.bottom
      )
        this.dismiss();
    });
    const panel = {
      shell,
      title,
      body,
      scrollFrame,
      disposeScroll,
      disposeFloating,
      resizeGrip,
      mounted: false,
      floatHeaderWidth: { minimum: 0, preferred: 0 },
      visible: false,
      modal: false,
    };
    this.panels.set(id, panel);
    return panel;
  }

  show(
    id: string,
    label: string,
    spec: DockPanelDefinition,
    box: Bounds,
    visible: boolean,
    modal: boolean,
    floating: DockFloatBounds | undefined,
    options: DockAppearance,
    headerHeight: number,
    expanded: boolean,
    flyout: { bounds: Bounds; edge: import('./types').DockEdge } | undefined,
    headerActions: HTMLElement | null,
    group: import('./types').BrowserGroup,
    cell?: FloatingCell,
  ) {
    const p = this.panels.get(id) ?? this.create(id);
    const inset = headerHeight + 'px';
    if (p.shell.style.getPropertyValue('--ui-panel-tab-inset') !== inset)
      p.shell.style.setProperty('--ui-panel-tab-inset', inset);
    const native = this.native.session(id);
    const attached = !!native || visible || (spec.renderer ?? options.renderer) === 'always';
    if (attached && !p.shell.parentNode) this.root.append(p.shell);
    if (modal || flyout || native || group.folded || p.modal || p.shell.hasAttribute('data-flyout') ||
        p.shell.hasAttribute('data-floating') !== !!floating) {
      p.slide?.cancel();
    } else if (p.visible && !visible) {
      const pane = cell?.pane ?? (floating
        ? { tabs: floatingMembers(group, id), activeTab: floatingActive(group, id) }
        : dockedGroup(group));
      this.slideOut(p, id, pane.tabs, pane.activeTab, group.pinnedTabs);
    }
    const flyoutHeader = flyout && !modal && headerActions?.parentElement;
    if (flyoutHeader && flyoutHeader.parentElement !== p.shell) p.shell.prepend(flyoutHeader);
    if (p.modal && !modal) {
      p.closeModal?.();
      p.closeModal = undefined;
    }
    const headerPosition = group.headerPosition ?? options.tabPosition;
    if (p.headerPosition !== headerPosition) {
      p.headerPosition = headerPosition;
      p.shell.dataset.headerPosition = headerPosition;
    }
    const afloat = !!floating && !modal;
    syncAttribute(p.shell, 'data-float-window', (afloat && cell?.window.key) || null);
    if (afloat && !p.shell.hasAttribute('data-floating')) setFloatingLayer(p.shell, this.nextLayer());
    if (!afloat) {
      p.shell.style.removeProperty('z-index');
      p.shell.style.removeProperty(floatingOrder);
    }
    p.shell.toggleAttribute('data-floating', afloat);
    syncAttribute(p.shell, 'data-flyout', flyout?.edge ?? null);
    p.shell.toggleAttribute('data-expanded', expanded && afloat);
    if (modal) p.shell.dataset.dialogSize = spec.dialogSize ?? options.dialogSize ?? 'medium';
    const resizeHidden = !afloat || expanded || !!cell;
    if (p.resizeGrip.hidden !== resizeHidden) p.resizeGrip.hidden = resizeHidden;
    if (!resizeHidden && !p.resizeGrip.childElementCount)
      createResizeHandles(p.resizeGrip, this.dock.translate);
    const titleTabIndex = afloat ? '0' : '-1';
    syncAttribute(p.title, 'tabindex', titleTabIndex);
    syncAttribute(p.title, 'aria-keyshortcuts', this.dock.keyboardShortcuts && afloat ? edgeShortcuts : null);
    syncAttribute(p.shell, 'role', modal || afloat || flyout ? 'dialog' : 'tabpanel');
    syncAttribute(p.shell, 'aria-label', label);
    const dockedTab = !modal && !afloat && !flyout && !group.edgeTabs?.[id] && !group.autoHideTabs?.[id];
    syncAttribute(p.shell, 'aria-labelledby', dockedTab ? p.shell.id + '-docked-tab' : null);
    const titleHidden = !modal && !afloat;
    if (p.title.hidden !== titleHidden) p.title.hidden = titleHidden;
    if (visible && !titleHidden) {
      const members = modal ? [id] : cell?.pane.tabs ?? floatingMembers(group, id);
      if (p.headerOptions !== options || p.headerGroup !== group || modal !== p.modal || p.headerExpanded !== expanded) {
        this.parkHeaders(p.title);
        p.stopHeader?.();
        const control = (native || p.preserveGroupControl) && p.title.querySelector<HTMLElement>('[data-group-actions]');
        p.stopHeader = drawHeader(p.title, {
          group: { ...group, tabs: members, activeTab: id }, options, dock: this.dock,
          panel: this.definition, panelDomId: this.domId, contextMenu: this.menus, onAddTab: this.addTab,
          groupActions: control ? () => control : this.groupActions,
          maximized: expanded, detached: modal ? 'dialog' : 'floating',
          openDialog: tab => this.dock.showDialog(tab),
        });
        p.headerExpanded = expanded;
        p.preserveGroupControl = false;
        p.headerOptions = options;
        p.headerGroup = group;
      }
    } else if (p.stopHeader) {
      this.parkHeaders(p.title);
      p.stopHeader();
      p.stopHeader = undefined;
      p.headerGroup = undefined;
      p.title.replaceChildren();
    }
    const header = afloat || modal ? (visible ? p.title.querySelector<HTMLElement>('.ui-header-actions') : null) : headerActions;
    this.placeHeader(id, p, spec, header, native);
    if (modal && !p.modal) {
      p.shell.tabIndex = -1;
      p.closeModal = openModal(p.shell, () => ({ initialFocus: p.shell, closeOnEscape: true, onClose: this.dismiss }));
      p.shell.focus({ preventScroll: true });
    } else if (!modal && p.shell.open !== visible) {
      p.shell.open = visible;
    }
    p.modal = modal;
    if (cell && !modal) {
      positionFloating(p.shell, cell.bounds, this.native.bounds(id) ?? this.available());
      cell.window.attach(id, p.shell);
    } else if (floating && !modal) {
      const nativeBounds = this.native.bounds(id);
      const area = nativeBounds ?? this.available();
      p.floatHeaderWidth = floatingHeaderWidth(p.title);
      positionFloating(
        p.shell,
        nativeBounds || expanded ? area : fitFloating(floating, area, options, p.floatHeaderWidth),
        area,
      );
    } else if (!modal) position(p.shell, flyout?.bounds ?? box);
    this.updateContent(id, p, spec, visible, options, group);
    p.anchoredHeader?.align();
    this.finishPlacement(p, attached);
    return p.shell;
  }

  private placeHeader(id: string, p: Panel, spec: DockPanelDefinition, header: HTMLElement | null,
    native?: ReturnType<NativePopouts['session']>) {
    if ((header || spec.allowNativePopout) && (spec.mountHeader || spec.headerControl) && !p.headerTools) {
      p.headerTools = this.root.ownerDocument.createElement('div');
      p.headerTools.className = 'ui-panel-tools';
      p.headerTools.setAttribute('part', 'header-controls');
      try {
        p.disposeHeader = spec.mountHeader?.(p.headerTools, id, this.dock) || undefined;
      } catch (error) {
        p.headerFailed = true;
        showMountError(p.headerTools, error);
      }
      if (!('moveBefore' in p.shell) && p.headerTools.querySelector('iframe,object,embed'))
        p.anchoredHeader = new AnchoredHeader(p.headerTools, p.shell);
    }
    if (p.control !== spec.headerControl) {
      p.control?.remove();
      p.control = spec.headerControl;
      if (p.control) p.headerTools?.append(p.control);
    }
    if (p.anchoredHeader) p.anchoredHeader.place(header);
    else if (p.headerTools) {
      if (native?.pending.has(id)) this.moveHeader(this.parking, p.headerTools);
      else this.moveHeader(
        header ?? native?.parking ?? this.parking,
        p.headerTools,
        header?.firstElementChild ?? null,
      );
    }
  }

  private updateContent(id: string, p: Panel, spec: DockPanelDefinition, visible: boolean, options: DockAppearance,
    group: import('./types').BrowserGroup) {
    if (!p.mounted && (visible || !(spec.lazyMount ?? options.lazyMount))) {
      p.data = group.tabData?.[id];
      try {
        p.content = isolateContent(spec.mount(p.body, id, this.dock), error => {
          p.mountFailed = true;
          showMountError(p.body, error);
        });
      } catch (error) {
        p.mountFailed = true;
        showMountError(p.body, error);
      }
      p.mounted = true;
      p.content?.visibilityChanged?.(visible);
    } else if (p.visible !== visible) {
      if (!visible && p.slide) p.hideAfterSlide = () => p.content?.visibilityChanged?.(false);
      else if (visible && p.hideAfterSlide) p.hideAfterSlide = undefined;
      else p.content?.visibilityChanged?.(visible);
    }
    if (p.mounted && !Object.is(p.data, group.tabData?.[id])) {
      p.data = group.tabData?.[id];
      p.content?.dataChanged?.(p.data);
    }
    p.visible = visible;
  }

  private slideOut(p: Panel, id: string, tabs: readonly string[], active: string, pinned?: readonly string[]) {
    const next = this.panels.get(active);
    if (!next || next === p || !tabs.includes(id) || !tabs.includes(active)) {
      p.slide?.cancel();
      return;
    }
    const vertical = p.headerPosition === 'left' || p.headerPosition === 'right';
    const wasPinned = pinned?.includes(id);
    const forward = pinned?.includes(active) === wasPinned
      ? tabs.indexOf(active) > tabs.indexOf(id) : !!wasPinned;
    PanelSlide.start(p, next, p.headerPosition === 'left' ? !forward : forward, vertical);
  }

  private finishPlacement(p: Panel, attached: boolean) {
    p.detachAfterSlide = !attached;
    if (!attached && !p.slide) p.shell.remove();
  }

  selectDocked(id: string, spec: DockPanelDefinition, visible: boolean, options: DockAppearance,
    group: import('./types').BrowserGroup, header: HTMLElement | null) {
    const p = this.panels.get(id)!;
    const attached = visible || (spec.renderer ?? options.renderer) === 'always';
    if (attached && !p.shell.parentNode) this.root.append(p.shell);
    if (p.visible && !visible && !group.folded) this.slideOut(p, id, group.tabs, group.activeTab, group.pinnedTabs);
    this.placeHeader(id, p, spec, header);
    p.shell.open = visible;
    this.updateContent(id, p, spec, visible, options, group);
    p.anchoredHeader?.align();
    this.finishPlacement(p, attached);
  }

  invalidateHeaders(ids?: readonly string[]) {
    for (const id of ids ?? this.panels.keys()) {
      const panel = this.panels.get(id);
      if (panel) {
        panel.headerGroup = undefined;
        if (panel.headerFailed) {
          panel.headerTools?.remove();
          panel.headerTools = undefined;
          panel.headerFailed = false;
        }
        if (panel.mountFailed) {
          panel.body.replaceChildren();
          panel.mountFailed = false;
          panel.mounted = false;
        }
      }
    }
  }

  localize() {
    const t = this.dock.translate;
    for (const p of this.panels.values()) {
      p.headerGroup = undefined;
      p.resizeGrip.querySelector('button')?.setAttribute('aria-label', t('Resize floating panel'));
    }
  }

  positionFloat(id: string, bounds: Bounds) {
    const panel = this.panels.get(id)!;
    const area = this.available();
    const fitted = fitFloating(bounds, area, this.dock.options, panel.floatHeaderWidth);
    positionFloating(panel.shell, fitted, area);
    return fitted;
  }

  release(id: string) {
    const p = this.panels.get(id);
    if (!p) return;
    p.slide?.cancel();
    this.panels.delete(id);
    this.sizeObserver?.unobserve(p.shell);
    p.stopHeader?.();
    p.anchoredHeader?.dispose();
    p.headerTools?.remove();
    disposeContent(p.disposeHeader);
    p.disposeFloating();
    p.disposeScroll();
    p.closeModal?.();
    try {
      p.content?.dispose?.();
    } finally {
      p.shell.remove();
    }
  }

  retain(ids: Set<string>, retained?: (id: string) => boolean) {
    for (const [id, panel] of this.panels) {
      if (ids.has(id)) continue;
      if (!retained?.(id)) { this.release(id); continue; }
      panel.slide?.cancel();
      if (panel.modal) { panel.closeModal?.(); panel.modal = false; panel.closeModal = undefined; }
      panel.shell.open = false;
      if (panel.visible) panel.content?.visibilityChanged?.(false);
      panel.visible = false;
      if (panel.anchoredHeader) panel.anchoredHeader.place(null);
      else if (panel.headerTools) this.moveHeader(this.parking, panel.headerTools);
    }
  }
}
