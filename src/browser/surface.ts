/** Connects closed panels bar, panel highlights, and appearance for surface. */

import { ClosedPanelsBar } from './closedPanelsBar';
import { PanelHighlights } from './panelHighlights';
import { applySurfaceAppearance } from './appearance';
import { arrangeSurfaceEdges, arrangeSurfacePanes, type Maximized } from './surfaceLayout';
import { findDockLeaf, updateDockLeaf } from '../DockTree';
import { resizedPane } from './paneSize';
import { DockDividers } from './dividers';
import { bindWorkspaceKeyboard } from './keyboard';
import { DropPreview } from './dropPreview';
import { EdgeRails } from './edgeRails';
import { FixedBars } from './fixedBars';
import { FloatingWindow } from './floatingWindow';
import { FloatingWindows } from './floatingWindows';
import { FlyoutHeader } from './flyoutHeader';
import { FlyoutResize } from './flyoutResize';
import { arrange, position, sameBounds, type Bounds, type GroupPlacement } from './geometry';
import { GroupView } from './groupView';
import { dockedGroup, floatingActive, floatingMembers, placeFloatingPanel, railEdge } from './layout';
import { forwardingMenu, hasDefaultCommands } from './menuDefaults';
import { NativePopouts, groupForPopout } from './nativePopouts';
import { PanelHosts } from './panels';
import { inspectPopoutContent } from './projectedContent';
import { revealDestination } from './revealDestination';
import type {
  BrowserDock,
  BrowserGroup,
  BrowserLayout,
  DockAppearance,
  DockEdge,
  DockTarget,
  DockPanelDefinition,
  DockWorkspaceOptions
} from './types';

export type { Maximized } from './surfaceLayout';

interface SurfaceActions {
  openDialog(id: string | null): void;
  onDialogReturned(id: string): void;
  refresh(): void;
  preview(layout: BrowserLayout): void;
  commit(layout: BrowserLayout): void;
  dropGroupAtEdge(id: string, edge: DockEdge): void;
  allowDrag(id: string, group: boolean, event: PointerEvent | KeyboardEvent, target?: DockTarget): boolean;
  returnTab(id: string, accepted: (next: BrowserLayout) => void): void;
}

export class DockSurfaceView {
  readonly root: HTMLElement;
  readonly popouts: NativePopouts;
  placements: GroupPlacement[] = [];
  readonly dropPreview: DropPreview;
  readonly bars: FixedBars;
  private readonly closedBar: ClosedPanelsBar;
  readonly rails: EdgeRails;
  private readonly flyoutResize: FlyoutResize;
  private readonly flyoutHeader: FlyoutHeader;
  private readonly highlights = new PanelHighlights();
  private rootBounds?: Bounds;
  private gridBounds = { x: 0, y: 0, width: 0, height: 0 };
  readonly dividers: DockDividers;
  private readonly views = new Map<string | symbol, GroupView>();
  private readonly windows: FloatingWindows;
  private readonly hosts: PanelHosts;
  private dragFloat?: { id: string; bounds: Bounds; wholeGroup: boolean };
  private readonly observer: ResizeObserver;
  private readonly menus: import('./types').DockMenuProvider;
  private readonly empty: HTMLElement;
  private readonly disposeEmpty?: () => void;
  private readonly sizeObserver?: ResizeObserver;
  private appearance?: Readonly<DockAppearance>;

  constructor(
    parent: HTMLElement,
    private readonly config: DockWorkspaceOptions & {
      panel(id: string): DockPanelDefinition;
      retained(id: string): boolean;
      changeBarState(id: string, state: import('./types').DockBarState): void;
    },
    private readonly dock: BrowserDock,
    private readonly actions: SurfaceActions,
  ) {
    const { openDialog, onDialogReturned, refresh, preview, commit, dropGroupAtEdge, allowDrag, returnTab } = actions;
    const doc = parent.ownerDocument;
    this.root = doc.createElement('div');
    this.root.className = 'ui-dock ui-browser-dock';
    this.root.setAttribute('aria-label', dock.translate('Docking workspace'));
    this.empty = doc.createElement('div');
    this.empty.className = 'ui-empty-workspace';
    if (config.mountEmpty) this.disposeEmpty = config.mountEmpty(this.empty, dock) || undefined;
    else this.empty.textContent = dock.translate('No panels');
    this.root.append(this.empty);
    parent.append(this.root);
    this.dividers = new DockDividers(this.root, {
      translate: dock.translate,
      current: () => dock.layout,
      preview,
      commit,
      enabled: () => dock.options.allowResize,
    });
    const menus: import('./types').DockMenuProvider = (context, defaults) => {
      const spec = config.panel(context.panelId);
      const { panelId, location, anchor } = context;
      if ((dock.options.showAddMenuItem ?? dock.options.showAddButton) && config.onAddTab && location !== 'bar' && location !== 'dialog') {
        defaults = [...defaults, { id: 'add-tab', label: dock.translate('Add tab'), icon: 'add',
          run: () => config.onAddTab?.(panelId, dock, anchor) }];
      }
      const items = config.contextMenu?.(context, defaults) ?? defaults;
      return items === false ? false : spec.contextMenu?.(context, items) ?? items;
    };
    this.menus = forwardingMenu(menus, id => hasDefaultCommands(config.contextMenu, id) &&
      hasDefaultCommands(config.panel(id).contextMenu, id));
    this.closedBar = new ClosedPanelsBar(this.root, dock);
    this.bars = new FixedBars(this.root, config.fixedBars ?? [], config.panel, refresh, dock, menus,
      config.changeBarState, config.closeBlockedReason, config.onCloseBlocked);
    if (config.onLayoutSizeChanged) {
      this.sizeObserver = new ResizeObserver(() => config.onLayoutSizeChanged?.());
      this.sizeObserver.observe(this.root);
    }
    this.rails = new EdgeRails(
      this.root,
      refresh,
      dock.translate,
      dock,
      menus,
      (id) => config.panel(id).canClose?.(id) !== false,
    );
    this.flyoutResize = new FlyoutResize(
      this.root,
      (edge, size) => {
        const layout = dock.layout;
        commit({ ...layout, flyoutSizes: { ...layout.flyoutSizes, [edge]: size } });
      },
      dock.translate,
    );
    this.dropPreview = new DropPreview(
      this.root,
      () => this.placements,
      () => this.gridBounds,
      (id) => this.dropHost(id),
      this.rails,
      dock.translate,
      dock.canDrop,
      () => dock.options.edgeActivationSize,
    );
    this.popouts = new NativePopouts(this.root, refresh, dock, ids => {
      // Header chrome drawn in the child must bind its controls to the opener again.
      for (const id of ids) {
        const group = findDockLeaf(dock.layout, id);
        const view = group?.groupId && this.views.get(group.groupId);
        if (view) {
          view.appearance = undefined;
          view.preserveGroupControl = true;
        }
        const panel = this.hosts.get(id);
        if (panel) {
          if (panel.modal) {
            panel.closeModal?.();
            panel.closeModal = undefined;
            onDialogReturned(id);
          }
          panel.headerGroup = undefined;
          panel.preserveGroupControl = true;
        }
      }
    }, id => this.hosts.get(id), id => !!this.hosts.get(id), id => {
      const panel = this.hosts.get(id);
      const home = findDockLeaf(dock.layout, id);
      if (!panel?.mounted || !home) return;
      const definition = this.config.panel(id);
      if (!definition.allowNativePopout ||
          this.config.canPopoutPanel?.(id, home.tabComponents?.[id] ?? this.config.resolveComponent?.(id) ?? id) === false)
        return;
      return { shell: panel.shell, header: panel.headerTools, title: home.tabNames?.[id] ?? definition.title ?? id };
    }, (id, event, phase, picked) => {
      const home = findDockLeaf(dock.layout, id);
      if (!home || !dock.options.allowDrag) return false;
      const anchor = dockedGroup(home).tabs.find(tab => !this.popouts.session(tab)) ?? id;
      const target = picked ?? { anchor, side: 'center' } as const;
      return phase === 'preview' ? dock.canDrop(id, target)
        : allowDrag(id, false, event, phase === 'drop' ? target : undefined);
    }, returnTab, root => config.keyboardShortcuts === false ? () => {} : bindWorkspaceKeyboard(root, dock, allowDrag));
    this.hosts = new PanelHosts(
      this.root,
      this.popouts,
      () => openDialog(null),
      dock,
      this.dropPreview,
      () => this.gridBounds,
      menus,
      config.panel,
      config.onAddTab,
      config.groupActions,
      (key) => this.windows.get(key)?.raise(),
      dropGroupAtEdge,
      allowDrag,
      this.sizeObserver,
    );
    this.flyoutHeader = new FlyoutHeader(doc, this.hosts, {
      dock, panel: config.panel, panelDomId: this.hosts.domId, groupActions: config.groupActions, contextMenu: this.menus,
      onAddTab: config.onAddTab, openDialog,
    });
    this.windows = new FloatingWindows((key) =>
      new FloatingWindow(key, {
        root: this.root,
        dock,
        available: () => this.gridBounds,
        nativeBounds: (id) => this.popouts.bounds(id),
        panel: config.panel,
        nextLayer: () => this.hosts.nextLayer(),
        allow: allowDrag,
        hover: (x, y, id, window) => this.dropPreview.show(x, y, id, true, window),
        clear: () => this.dropPreview.clear(),
        beginDrag: (ids, chrome) => this.dropPreview.beginDrag(ids, chrome, true),
        endDrag: () => this.dropPreview.endDrag(),
        drop: (id, target) => {
          if (target.edge && target.autoHide) dock.autoHideGroup(id, target.edge);
          else if (target.edge) dropGroupAtEdge(id, target.edge);
          else if (target.anchor) dock.moveGroup(id, target.anchor, target.side);
        },
        save: (id, tree) =>
          commit(
            updateDockLeaf(dock.layout, id, (home) => ({
              ...home,
              floatingLayouts: { ...home.floatingLayouts, [home.floatingGroups![id]]: tree },
            })),
          ),
      }));
    this.observer = new ResizeObserver(() => {
      this.cancelResize();
      refresh();
    });
    this.observer.observe(this.root);
  }

  selectTab(layout: BrowserLayout, id: string) {
    if (this.dragFloat || this.rails.opened || this.popouts.list().length) return false;
    const group = findDockLeaf(layout, id);
    const view = group?.groupId && this.views.get(group.groupId);
    const previous = view && view.group;
    const options = this.dock.options;
    if (!group || !view || !previous || !view.lastBounds || view.appearance !== options ||
        previous.activeTab === id || group.activeTab !== id || options.tabOverflow === 'wrap' ||
        this.rootBounds?.width !== this.root.clientWidth || this.rootBounds.height !== this.root.clientHeight) return false;

    if (layout.type === 'split') {
      const { groups, dividers } = arrange(layout, this.gridBounds, this.config.panel, options.tabHeight, options.gap);
      if (groups.length !== this.placements.length || groups.some(({ bounds, group }, i) =>
          group.groupId !== this.placements[i].group.groupId || !sameBounds(bounds, this.placements[i].bounds))) return false;
      this.dividers.render(dividers, options.gap, options.resizeThumbSize, true);
      this.placements = groups;
    } else this.placements[0].group = group;
    this.updateHeader(view, group, group, false, false);
    const header = view.header.querySelector<HTMLElement>('.ui-header-actions');
    this.hosts.selectDocked(previous.activeTab, this.config.panel(previous.activeTab), false, options, group, null);
    this.hosts.selectDocked(id, this.config.panel(id), !group.folded, options, group, header);
    if (this.highlights.ids.length) this.setHighlightedPanels(this.highlights.ids);
    return true;
  }

  private updateHeader(view: GroupView, group: BrowserGroup, displayed: BrowserGroup, native: boolean, maximized: boolean) {
    const options = this.dock.options;
    const reused = view.updateHeader({
      group: displayed, options, dock: this.dock, panel: this.config.panel, panelDomId: this.hosts.domId,
      groupActions: this.config.groupActions, contextMenu: this.menus, onAddTab: this.config.onAddTab,
      maximized, openDialog: this.actions.openDialog,
    }, native, this.hosts, group);
    view.group = group;
    view.appearance = options;
    view.maximized = maximized;
    return reused;
  }

  render(layout: BrowserLayout, maximized: Maximized, dialog: string | null, preview = false) {
    this.flyoutResize.cancel();
    const appearance = this.dock.options;
    if (appearance !== this.appearance) {
      applySurfaceAppearance(this.root, appearance);
      this.appearance = appearance;
    }
    if (this.dragFloat) layout = placeFloatingPanel(layout, this.dragFloat.id, this.dragFloat.bounds, this.dragFloat.wholeGroup);
    const { all, bounds, available, flyout } =
      arrangeSurfaceEdges(this.root, layout, appearance, this.config.panel, this.rails, this.bars, this.closedBar);
    const canResizeFlyout = flyout && appearance.allowResize && !dialog && flyout.extent > flyout.min;
    if (!flyout || flyout.id === dialog || this.flyoutHeader.id !== flyout.id) this.flyoutHeader.clear();
    if (!canResizeFlyout) this.flyoutResize.hide();
    this.rootBounds = bounds;
    this.gridBounds = available;
    const { full, dividers, panes, placements, ids, groupIds, visible } =
      arrangeSurfacePanes(layout, all, available, maximized, appearance, this.config.panel, this.popouts);
    this.placements = placements;
    const cells = this.windows.update(all, maximized);
    for (const session of new Set(Array.from(cells.keys(), id => this.popouts.session(id)))) {
      if (!session) continue;
      const window = cells.get(session.group.ids[0])?.window;
      if (window) session.adoptChrome(window.elements);
    }
    this.hosts.retain(ids, this.config.retained);
    this.empty.hidden = ids.size > 0;
    if (!ids.size) position(this.empty, available);
    for (const [id, view] of this.views) {
      if (!groupIds.has(id)) {
        view.disposeHeader?.();
        this.hosts.parkHeaders(view.header);
        view.frame.remove();
        this.views.delete(id);
      }
    }
    for (const { group, key } of panes) {
      const gridGroup = dockedGroup(group);
      const id = group.groupId!;
      const original = visible.get(id);
      const native = this.popouts.session(gridGroup.activeTab);
      if (native) {
        native.placeholder.hidden = !original || !!native.partition;
        if (original) position(native.placeholder, original);
      }
      const box = this.popouts.bounds(gridGroup.activeTab) ?? original;
      let view = this.views.get(key);
      if (!view) {
        view = new GroupView(this.root, id);
        this.views.set(key, view);
      }
      view.frame.hidden = !box || !gridGroup.tabs.length;
      if (box) position(view.frame, box);
      const previousTab = view.group?.activeTab;
      let selectionOnly = false;
      if (view.group !== group || view.appearance !== appearance || view.maximized !== (full === group)) {
        selectionOnly = this.updateHeader(view, group, gridGroup, !!native, full === group);
      }

      const headerHeight =
        appearance.tabOverflow === 'wrap'
          ? view.header.offsetHeight || appearance.tabHeight
          : appearance.tabHeight;
      const last = view.lastBounds;
      const sameArea = !!box && !!last && sameBounds(box, last);
      const ordinary = gridGroup === group && !group.floatingTabs && !group.autoHideTabs && !group.edgeTabs &&
        !dialog && !flyout && !maximized && !native && !this.popouts.partition(id);
      const tabs = selectionOnly && previousTab && ordinary && sameArea && view.lastHeaderHeight === headerHeight
        ? [previousTab, gridGroup.activeTab] : group.tabs;
      view.lastBounds = ordinary ? box : undefined;
      view.lastHeaderHeight = headerHeight;
      for (const tab of tabs) {
        const spec = this.config.panel(tab);
        const railHeader = flyout?.id === tab && dialog !== tab
          ? this.flyoutHeader.show(group, tab, flyout.edge, appearance) : undefined;
        const shell = this.hosts.show(
          tab,
          group.tabNames?.[tab] || spec.title || tab,
          spec,
          box ?? bounds,
          dialog === tab ||
            (Object.prototype.hasOwnProperty.call(group.floatingTabs ?? {}, tab) &&
              (cells.get(tab)?.pane.activeTab ?? floatingActive(group, tab)) === tab) ||
            flyout?.id === tab ||
            (!!box && !group.folded && tab === gridGroup.activeTab),
          dialog === tab,
          group.floatingTabs && Object.prototype.hasOwnProperty.call(group.floatingTabs, tab)
            ? group.floatingTabs[tab]
            : undefined,
          appearance,
          headerHeight,
          !!maximized &&
            'panel' in maximized &&
            (maximized.panel === tab ||
              (!!group.floatingGroups?.[tab] &&
                group.floatingGroups[tab] === group.floatingGroups[maximized.panel])),
          flyout?.id === tab ? flyout : undefined,
          railHeader?.actions ?? (tab === gridGroup.activeTab && box
            ? view.header.querySelector<HTMLElement>('.ui-header-actions')
            : null),
          group,
          cells.get(tab),
        );
        if (canResizeFlyout && flyout.id === tab) this.flyoutResize.show(shell, flyout);
      }
    }
    if (this.highlights.ids.length) this.setHighlightedPanels(this.highlights.ids);
    if (preview) this.dividers.preview(dividers);
    else this.dividers.render(dividers, appearance.gap, appearance.resizeThumbSize);
  }

  resizedLayout(id: string, size: number, axis: 'width' | 'height') {
    const { layout, options } = this.dock;
    const group = findDockLeaf(layout, id), bounds = group?.floatingTabs?.[id];
    if (group && bounds) {
      const stack = group.floatingGroups?.[id], win = stack && this.windows.get(JSON.stringify([group.groupId, stack]));
      if (win && stack) {
        const tree = win.resizePane(id, size, axis);
        if (tree) return updateDockLeaf(layout, id, leaf => ({ ...leaf, floatingLayouts: { ...leaf.floatingLayouts, [stack]: tree } }));
      }
      if (this.popouts.session(id)) return;
      const members = floatingMembers(group, id);
      const sizes = Object.fromEntries(members.map(tab => [tab, { ...bounds, [axis]: size }]));
      return updateDockLeaf(layout, id, leaf => ({ ...leaf, floatingTabs: { ...leaf.floatingTabs, ...sizes } }));
    }
    return resizedPane(layout, arrange(layout, this.gridBounds, this.config.panel, options.tabHeight, options.gap), id, size, axis);
  }

  panelParts(id: string): ReturnType<PanelHosts['get']> { return this.hosts.get(id); }

  panelBody(id: string) { return this.hosts.get(id)?.scrollFrame; }

  updatePanelData(id: string, data: unknown, previous: BrowserGroup, group: BrowserGroup) {
    const view = this.views.get(group.groupId!);
    if (view?.group === previous) view.group = group;
    const panel = this.hosts.get(id);
    if (panel?.mounted) {
      panel.data = data;
      panel.content?.dataChanged?.(data);
    }
  }

  popoutGroup(id: string, windowBounds?: Bounds): import('./types').DockPopoutResult {
    const existing = this.popouts.session(id);
    if (existing) { existing.child.focus(); return 'opened'; }
    const home = findDockLeaf(this.dock.layout, id);
    const group = groupForPopout(this.dock.layout, id);
    if (!home || !group) return 'unavailable';
    if (!home.floatingTabs?.[id] && this.popouts.partition(home.groupId!)) return this.popouts.rejoin(home);
    const floating = home.floatingTabs?.[id];
    const bounds = floating ?? this.placements.find(p => p.group.groupId === home.groupId)?.bounds;
    if (!bounds || (!floating && home.folded)) return 'unavailable';
    const window = this.windows.get(JSON.stringify([home.groupId, home.floatingGroups?.[id]]));
    const nodes = floating ? [...(window?.elements ?? [])] : [this.views.get(home.groupId!)!.frame];
    const parked: HTMLElement[] = [];
    for (const tab of group.ids) {
      const panel = this.hosts.get(tab);
      if (this.config.canPopoutPanel?.(tab, home.tabComponents?.[tab] ?? this.config.resolveComponent?.(tab) ?? tab) === false) return 'unsafe';
      const definition = this.config.panel(tab);
      if (!definition.allowNativePopout || !panel?.mounted || panel.modal ||
          (definition.mountHeader && !panel.headerTools)) return 'unsafe';
      nodes.push(panel.shell);
      if (panel.headerTools?.parentElement === this.hosts.parking) parked.push(panel.headerTools);
    }
    const projections = inspectPopoutContent([...nodes, ...parked]);
    if (!projections) return 'unsafe';
    const title = group.ids.map(tab => home.tabNames?.[tab] ?? this.config.panel(tab).title ?? tab).join(' · ');
    return this.popouts.open({ ...group, title, nodes, parked, projections, parking: this.hosts.parking, bounds }, windowBounds);
  }

  previewFloat(id: string, rect: Bounds, wholeGroup: boolean) {
    const first = !this.dragFloat;
    this.dragFloat = { id, bounds: rect, wholeGroup };
    if (first) this.actions.refresh();
    this.dragFloat.bounds = this.hosts.positionFloat(id, rect);
    return this.dragFloat.bounds;
  }

  endFloatPreview() {
    this.dragFloat = undefined;
  }

  dropHost(groupId: string) {
    return this.views.get(this.popouts.partition(groupId)?.workspaceKey ?? groupId)?.chrome;
  }

  invalidateHeaders(id?: string) {
    this.hosts.invalidateHeaders(id ? this.dock.getGroupPanelIds(id) : undefined);
    if (!id || this.flyoutHeader.id === id) this.flyoutHeader.clear();
    if (id) {
      const key = findDockLeaf(this.dock.layout, id)?.groupId;
      const view = key && this.views.get(key);
      if (view) view.appearance = undefined;
      const workspaceKey = key && this.popouts.partition(key)?.workspaceKey;
      const workspace = workspaceKey && this.views.get(workspaceKey);
      if (workspace) workspace.appearance = undefined;
      return;
    }
    for (const view of this.views.values()) view.appearance = undefined;
  }

  setHighlightedPanels(ids: readonly string[]) {
    this.highlights.update(ids, this, this.hosts);
  }

  revealPlacement(id: string) {
    const host = this.hosts.get(id);
    revealDestination(this.tabElement(id), host?.visible ? host.shell : undefined, this.dock.options.highlightDestination !== false);
  }

  groupElement(id: string) {
    const home = findDockLeaf(this.dock.layout, id);
    if (!home) return this.root.querySelector<HTMLElement>('[data-bar="' + CSS.escape(id) + '"]') ?? undefined;
    const host = this.hosts.get(id);
    if (host?.modal) return host.shell;
    if (home.floatingTabs?.[id]) {
      const cell = this.hosts.get(id)?.shell;
      return cell?.open ? cell : this.hosts.get(floatingActive(home, id))?.shell;
    }
    if (this.rails.opened === id) return this.hosts.get(id)?.shell;
    if (railEdge(home, id)) return this.root.querySelector<HTMLElement>('[data-rail-tab="' + CSS.escape(id) + '"]')?.closest<HTMLElement>('.ui-edge-rail') ?? undefined;
    const workspaceKey = !this.popouts.session(id) && this.popouts.partition(home.groupId!)?.workspaceKey;
    return this.views.get(workspaceKey || home.groupId!)?.frame;
  }

  tabElement(id: string) {
    const group = this.groupElement(id);
    const key = CSS.escape(id);
    return group?.querySelector<HTMLElement>('[data-tab="' + key + '"], [data-rail-tab="' + key + '"]') ?? undefined;
  }

  menuElement(id: string, command?: string) {
    const root = this.popouts.session(id)?.root ?? this.root;
    const menu = root.querySelector<HTMLElement>('[data-menu-panel="' + CSS.escape(id) + '"]:popover-open');
    return (command && menu ? menu.querySelector<HTMLElement>('[data-command="' + CSS.escape(command) + '"]') : menu) ?? undefined;
  }

  localize() {
    this.flyoutHeader.clear();
    const t = this.dock.translate;
    for (const menu of this.root.querySelectorAll<HTMLElement>('.ui-group-menu:popover-open'))
      menu.hidePopover();
    this.root.setAttribute('aria-label', t('Docking workspace'));
    if (!this.config.mountEmpty) this.empty.textContent = t('No panels');
    this.rails.localize(t);
    this.hosts.localize();
    this.dropPreview.localize(t);
    for (const view of this.views.values()) view.appearance = undefined;
  }

  cancelResize() {
    this.dividers.cancel();
    this.windows.cancelResize();
  }
  release(id: string) {
    this.popouts.session(id)?.finish(true);
    this.hosts.release(id);
  }

  dispose() {
    this.setHighlightedPanels([]);
    this.flyoutHeader.clear();
    this.popouts.dispose();
    this.flyoutResize.dispose();
    this.closedBar.dispose();
    this.bars.dispose();
    this.windows.dispose();
    this.rails.dispose();
    this.dropPreview.clear();
    this.observer.disconnect();
    this.sizeObserver?.disconnect();
    this.disposeEmpty?.();
    this.dividers.dispose();
    for (const view of this.views.values()) {
      view.disposeHeader?.();
      view.frame.remove();
    }
    this.views.clear();
    this.placements = [];
    try {
      this.hosts.retain(new Set());
    } finally {
      this.root.remove();
    }
  }
}
