/** Declares translate, rename, and contribute operations for browser types. */

import type { DockLayoutNode, DockLeafNode, DockDropSide } from '../DockTree';

export type DockEdge = Exclude<DockDropSide, 'center'>;
export interface DockFloatBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface DockTabGroup {
  id: string;
  label: string;
  tabs: string[];
  color?: string;
  collapsed?: boolean;
}
export interface DockGroupConstraints {
  minimumWidth?: number;
  minimumHeight?: number;
  maximumWidth?: number;
  maximumHeight?: number;
}
export type FloatingLayout = DockLayoutNode<string, object>;
export interface DockGroupData {
  headerPosition?: DockEdge;
  tabGroups?: DockTabGroup[];
  floatingLayouts?: Record<string, FloatingLayout>;
  constraints?: DockGroupConstraints;
  autoHideTabs?: Record<string, DockEdge>;
  edgeTabs?: Record<string, DockEdge>;
  dockEdge?: DockEdge;
  autoHideGroupEdge?: DockEdge;
  floatingTabs?: Record<string, DockFloatBounds>;
  floatingGroups?: Record<string, string>;
  floatingActive?: Record<string, string>;
  tabData?: Record<string, unknown>;
  groupId?: string;
  folded?: boolean;
  locked?: boolean | 'no-drop-target';
  tabComponents?: Record<string, string>;
  tabNames?: Record<string, string>;
  tabLinkColors?: Record<string, string>;
  pinnedTabs?: string[];
}
export type BrowserLayout = DockLayoutNode<string, DockGroupData> & {
  flyoutSizes?: Partial<Record<DockEdge, number>>;
  fixedBarState?: Record<string, DockBarState>;
};
export type BrowserGroup = DockLeafNode<string, DockGroupData>;
export type PanelRendering = 'always' | 'onlyWhenVisible';
export type DockHeaderButton = 'collapse' | 'pin' | 'maximize' | 'close' | 'dock' | 'add';

export interface DockAppearance {
  tabPosition: DockEdge;
  tabHeight: number;
  gap: number;
  edgeActivationSize?: number;
  padding: number;
  panelPadding?: number;
  forbiddenOverlayColor?: string;
  overlayColor?: string;
  separatorColor?: string;
  tabOverflow: 'scroll' | 'menu' | 'wrap';
  showAddButton?: boolean;
  showAddMenuItem?: boolean;
  showGroupPin?: boolean;
  showPinButton?: boolean;
  showCollapseButton?: boolean;
  showMenuButton?: boolean;
  hideWhenNarrow?: boolean | readonly DockHeaderButton[];
  showDockButton?: boolean;
  showDialogCloseButton?: boolean;
  showTabScrollButtons?: boolean;
  resizeThumbSize?: number;
  showClosedPanels?: boolean;
  showClose: boolean;
  showMaximize: boolean;
  defaultPanelPlacement?: 'docked' | 'floating';
  defaultDockEdge?: DockEdge;
  highlightDestination?: boolean;
  autoFloatOnDrag?: boolean;
  allowFloatingOverflow?: boolean;
  snapFloatingGroups?: boolean;
  dialogSize?: 'compact' | 'medium' | 'expansive';
  allowDrag: boolean;
  allowResize: boolean;
  renderer: PanelRendering;
  lazyMount: boolean;
}
export interface DockPanelViewState {
  width: number;
  height: number;
  visible: boolean;
  window: Window | null;
}
export interface DockPanelContribution {
  contextMenu?: DockMenuProvider;
  closeBlockedReason?: () => string | null | undefined;
  headerControl?: HTMLElement;
}
export interface DockPanelHandle {
  readonly id: string;
  readonly data: unknown;
  readonly location: DockPanelLocation | undefined;
  readonly view: DockPanelViewState;
  readonly title: string;
  translate(key: string): string;
  rename(title: string): void;
  contribute(options: DockPanelContribution): () => void;
  showDialog(): void;
  openDialog(options: { title: string; mount(host: HTMLElement, close: () => void): void | (() => void) }): () => void;
  onTitleChange(handler: (title: string) => void): () => void;
  onDataChange(handler: (data: unknown) => void): () => void;
  focus(): boolean;
  setData(data: unknown): void;
  observe(listener: (state: DockPanelViewState) => void): () => void;
}
export interface DockPanelContent {
  dataChanged?(data: unknown): void;
  dispose?(): void;
  visibilityChanged?(visible: boolean): void;
}
export type DockMenuItem = DockMenuCommand | { id: string; type: 'submenu'; label: string; items: readonly DockMenuItem[]; disabled?: boolean } | { id: string; type: 'separator' } | { id: string; type: 'heading'; label: string };
export interface DockMenuCommand {
  type?: 'command';
  checked?: boolean;
  id: string;
  label: string;
  run(): void;
  icon?: import('./dockIcon').DockIconName | ((document: Document) => Element);
  disabled?: boolean;
  destructive?: boolean;
}
export interface DockMenuAnchor {
  aboveY?: number;
  x: number;
  y: number;
  element: Element;
}
export interface DockMenuContext {
  anchor: DockMenuAnchor;
  panelId: string;
  location: 'tab' | 'header' | 'floating' | 'dialog' | 'flyout' | 'bar';
  dock: BrowserDock;
}
export type DockMenuProvider = (
  context: DockMenuContext,
  items: readonly DockMenuItem[],
) => readonly DockMenuItem[] | false;
export interface DockTarget {
  side: DockDropSide;
  anchor?: string;
  before?: string;
  edge?: DockEdge;
  autoHide?: boolean;
}
export interface DockPanelLocation {
  kind: 'docked' | 'floating' | 'autoHide' | 'dialog' | 'popout';
  groupId: string;
  edge?: DockEdge;
  floatingGroup?: string;
  tabs: readonly string[];
  window: Window;
}
export interface DockPopout {
  window: Window;
  panelIds: readonly string[];
}
export interface DockDragEvent {
  id: string;
  nativeEvent: PointerEvent | KeyboardEvent;
  group: boolean;
  preventDefault(): void;
}
export interface DockEvents {
  beforeDrag: DockDragEvent;
  beforeDrop: DockDragEvent & { target: DockTarget };
  externalDragOver: { nativeEvent: DragEvent; target?: DockTarget; accept(): void };
  externalDrop: { nativeEvent: DragEvent; target?: DockTarget };
  maximizedChanged: { id: string | null };
  beforeLayoutChange: { previous: BrowserLayout; next: BrowserLayout; preventDefault(): void };
  layoutChanged: { previous: BrowserLayout; layout: BrowserLayout; dataOnly?: boolean };
  panelAdded: { id: string };
  panelRemoved: { id: string };
  panelActivated: { id: string };
  panelMoved: { id: string };
  panelTitleChanged: { id: string; title: string };
  panelDataChanged: { id: string; data: unknown };
  groupAdded: { group: BrowserGroup };
  groupRemoved: { group: BrowserGroup };
  groupChanged: { previous: BrowserGroup; group: BrowserGroup };
  optionsChanged: { options: Readonly<DockAppearance> };
  dialogChanged: { id: string | null };
  panelLocationChanged: { id: string; previous?: DockPanelLocation; location?: DockPanelLocation };
  popoutClosed: DockPopout;
  popoutResult: { id: string; result: DockPopoutResult };
}
export type DockPopoutResult = 'opened' | 'unsafe' | 'blocked' | 'unavailable';

export type DockOperation = 'float' | 'dock' | 'autoHide' | 'maximize';
export interface DockPanelDefinition {
  closeBehavior?: 'dispose' | 'retain';
  headerControl?: HTMLElement;
  capabilities?: Partial<Record<DockOperation, boolean>>;
  /** The mounted body and custom header support adoption into another document. */
  allowNativePopout?: boolean;
  title?: string;
  renderer?: PanelRendering;
  lazyMount?: boolean;
  dialogSize?: DockAppearance['dialogSize'];
  minimumWidth?: number;
  minimumHeight?: number;
  canClose?: (panelId: string) => boolean;
  contextMenu?: DockMenuProvider;
  mount(host: HTMLElement, id: string, dock: BrowserDock): DockPanelContent | void;
  mountHeader?(host: HTMLElement, panelId: string, dock: BrowserDock): void | (() => void);
  tabLabel?(document: Document): HTMLElement;
}
export interface DockPanelOptions {
  id: string;
  data?: unknown;
  component?: string;
  title?: string;
  position?: { referencePanel: string; direction: DockDropSide };
}
export interface DockBarState {
  metadata?: Readonly<Record<string, unknown>>;
  hidden?: boolean;
  folded?: boolean;
}
export interface DockFixedBar {
  label?: string;
  collapsible?: boolean;
  collapsedHeight?: number;
  persist?: boolean;
  id: string;
  component: string;
  edge: 'top' | 'bottom';
  height?: number;
  closable?: boolean;
}
export type DockPanelOptionsResolver = (id: string, component: string) =>
  Omit<DockPanelDefinition, 'mount' | 'mountHeader'> | undefined;
export interface DockWorkspaceOptions {
  closeBehavior?: DockPanelDefinition['closeBehavior'];
  missingComponent?: 'error' | 'placeholder';
  styleNonce?: string;
  keyboardShortcuts?: boolean;
  resolveComponent?(panelId: string): string;
  canDrop?(sourceId: string | undefined, target: DockTarget, wholeGroup: boolean): boolean;
  panelOptions?: DockPanelOptionsResolver;
  closeBlockedReason?(id: string): string | null | undefined;
  onCloseBlocked?(result: { closed: number; blocked: number; reason: string | null }): void;
  onPanelClosed?(id: string): void;
  onLayoutSizeChanged?(): void;
  mountEmpty?(host: HTMLElement, dock: BrowserDock): void | (() => void);
  /** Return false for components that require the opener's document or window. */
  canPopoutPanel?(id: string, component: string): boolean;
  localeScope?: { readonly locale: string; subscribe(handler: (locale: string) => void): () => void };
  locale?: string;
  messages?: Readonly<Record<string, string | undefined>>;
  contextMenu?: DockMenuProvider;
  onAddTab?(reference: string, dock: BrowserDock, anchor: DockMenuAnchor): void;
  fixedBars?: readonly DockFixedBar[];
  initialPanels?: readonly DockPanelOptions[];
  layout?: BrowserLayout;
  appearance?: Partial<DockAppearance>;
  groupActions?(group: BrowserGroup, dock: BrowserDock): HTMLElement | undefined;
  onLayoutChange?(layout: BrowserLayout): void;
}
export type BrowserDockOptions = DockWorkspaceOptions &
  (
    | { panels: Readonly<Record<string, DockPanelDefinition>>; panel?: never }
    | { panel(id: string): DockPanelDefinition; panels?: never }
  );
export interface BrowserDock {
  readonly keyboardShortcuts: boolean;
  readonly layout: BrowserLayout;
  readonly options: Readonly<DockAppearance>;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  on<K extends keyof DockEvents>(type: K, handler: (event: DockEvents[K]) => void): () => void;
  setLocale(locale?: string, messages?: DockWorkspaceOptions['messages']): void;
  translate(key: string, parameters?: Readonly<Record<string, string | number>>): string;
  canDrop(sourceId: string | undefined, target: DockTarget, wholeGroup?: boolean): boolean;
  getPanelLocation(id: string): DockPanelLocation | undefined;
  getPopouts(): readonly DockPopout[];
  openFlyout(id: string): boolean;
  closeFlyout(): void;
  getOpenFlyout(): string | undefined;
  focusPanel(id: string): boolean;
  focusNextPanel(id: string, direction?: 'next' | 'previous' | DockEdge): boolean;
  canPerform(id: string, operation: DockOperation, wholeGroup?: boolean): boolean;
  getPanelHandle(id: string): DockPanelHandle;
  contributePanel(id: string, options: DockPanelContribution): () => void;
  getPanelTitle(id: string): string;
  getPanelData(id: string): unknown;
  setPanelData(id: string, data: unknown): void;
  popoutGroup(panelId: string, bounds?: DockFloatBounds): DockPopoutResult;
  returnPopoutTab(id: string): void;
  setPaneSize(id: string, size: number, axis?: 'width' | 'height'): boolean;
  getPanePanelIds(id: string): readonly string[];
  closePane(id: string): void;
  returnPopout(panelId: string): void;
  showDialog(id: string | null): void;
  floatGroup(id: string, bounds?: DockFloatBounds): void;
  setOptions(options: Partial<DockAppearance>): void;
  setFixedBarVisible(id: string, visible: boolean): void;
  setFixedBarFolded(id: string, folded: boolean): void;
  refreshPanels(panelId?: string): void;
  syncLayout(layout: BrowserLayout): boolean;
  getGroupPanelIds(panelId: string): readonly string[];
  getGroupElement(panelId: string): HTMLElement | undefined;
  setHighlightedPanels(ids: readonly string[]): void;
  getTabElement(panelId: string): HTMLElement | undefined;
  getMenuElement(panelId: string, commandId?: string): HTMLElement | undefined;
  setLayout(layout: BrowserLayout): void;
  saveLayout(options?: { includePopouts?: boolean }): string;
  restoreLayout(snapshot: string, options?: { restorePopouts?: boolean; existingPanels?: 'close' | 'keep'; unavailablePanels?: 'configured' | 'skip' }): void;
  activate(id: string): void;
  addTab(reference: string): void;
  addPanel(panel: DockPanelOptions): void;
  add(id: string, target?: string): void;
  close(id: string): void;
  linkWorkspace(destination: BrowserDock): () => void;
  transferGroupTo(id: string, destination: BrowserDock, position?: DockPanelOptions['position']): boolean;
  getClosedPanels(): readonly string[];
  reopen(id: string): boolean;
  forgetClosedPanel(id: string): void;
  closeGroup(id: string): void;
  rename(id: string, title: string): void;
  pin(id: string, pinned: boolean): void;
  move(id: string, target: string, side: DockDropSide, before?: string): void;
  dockToEdge(id: string, edge: DockEdge): void;
  autoHideGroup(id: string, edge?: DockEdge): void;
  autoHide(id: string, edge?: DockEdge): void;
  floatPanel(id: string, bounds?: DockFloatBounds): void;
  dockPanel(id: string): void;
  dockGroup(id: string): void;
  setGroupConstraints(id: string, constraints: DockGroupConstraints): void;
  setHeaderPosition(id: string, position?: DockEdge): void;
  setTabGroup(reference: string, group: DockTabGroup): void;
  removeTabGroup(reference: string, groupId: string): void;
  moveTabGroup(reference: string, groupId: string, index: number): void;
  setGroupLocked(id: string, locked: boolean | 'no-drop-target'): void;
  fold(id: string, folded: boolean): void;
  moveGroup(id: string, target: string, side: DockDropSide): void;
  maximize(id: string | null): void;
  undo(): void;
  redo(): void;
  dispose(): void;
}
export const defaultDockAppearance: Readonly<DockAppearance> = Object.freeze({
  tabPosition: 'top',
  tabHeight: 31,
  gap: 4,
  padding: 0,
  panelPadding: 0,
  edgeActivationSize: undefined,
  overlayColor: undefined,
  separatorColor: undefined,
  tabOverflow: 'scroll',
  showAddButton: false,
  showGroupPin: false,
  showPinButton: true,
  showCollapseButton: true,
  showMenuButton: true,
  hideWhenNarrow: true,
  showDockButton: true,
  showDialogCloseButton: true,
  showTabScrollButtons: true,
  resizeThumbSize: 24,
  showClose: false,
  showMaximize: false,
  defaultPanelPlacement: 'docked',
  highlightDestination: true,
  autoFloatOnDrag: false,
  allowFloatingOverflow: true,
  snapFloatingGroups: true,
  dialogSize: 'medium',
  allowDrag: true,
  allowResize: true,
  renderer: 'always',
  lazyMount: false,
});
