/** Manages focus entry for native popouts. */

import { copyStyles, followTheme } from './popoutDocument';
import { position, type Bounds } from './geometry';
import type { BrowserDock, DockTarget, BrowserLayout, BrowserGroup, DockAppearance, DockPopoutResult } from './types';
import { dockedGroup, floatingMembers, railEdge } from './layout';
import { findDockLeaf } from '../DockTree';
import { bindPopoutTabDrag } from './popoutTabDrag';
import { inspectPopoutContent, moveProjection, pendingProjections, type ProjectedContent } from './projectedContent';

function membership(home: BrowserGroup, id: string, existing?: readonly string[]) {
  if (railEdge(home, id)) return;
  const floating = !!home.floatingTabs?.[id];
  const ids = floating ? floatingMembers(home, id) : dockedGroup(home).tabs;
  const stack = home.floatingGroups?.[id];
  const key = JSON.stringify([
    home.groupId,
    floating,
    stack,
    stack && home.floatingLayouts?.[stack]?.type,
    ids.filter(tab => !existing || existing.includes(tab)).sort().map((tab) => [tab, home.tabComponents?.[tab]]),
  ]);
  return { ids, key };
}

export function groupForPopout(layout: BrowserLayout, id: string) {
  const home = findDockLeaf(layout, id);
  return home && membership(home, id);
}

function focusedControl(nodes: HTMLElement[], active: Element | null = nodes[0].ownerDocument.activeElement) {
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  if (!active || !nodes.some((node) => node.contains(active))) return;
  if (active.localName === 'input' || active.localName === 'textarea') {
    const field = active as HTMLInputElement | HTMLTextAreaElement;
    const { selectionStart, selectionEnd, selectionDirection } = field;
    return () => {
      field.focus({ preventScroll: true });
      if (selectionStart !== null && selectionEnd !== null)
        field.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined);
    };
  }
  const control = active as HTMLElement;
  return () => control.focus({ preventScroll: true });
}

interface NativeGroup {
  ids: string[];
  key: string;
  title: string;
  nodes: HTMLElement[];
  parked: HTMLElement[];
  projections: ProjectedContent[];
  parking: HTMLElement;
  bounds: Bounds;
}

interface Session {
  group: NativeGroup;
  root: HTMLElement;
  parking: HTMLElement;
  placeholder: HTMLButtonElement;
  button: HTMLButtonElement;
  dropLabel: HTMLElement;
  partition?: DockedPartition;
  returnDocked?: boolean;
  adoptChrome(nodes: readonly HTMLElement[]): void;
  returnDockFrame(): void;
  child: Window;
  pending: ReadonlySet<string>;
  extend(ids: string[]): void;
  returnTab(id: string): void;
  release(id: string): boolean;
  finish(close: boolean): void;
}

// The two windows share one saved leaf but each has its own selected tab.
class DockedPartition {
  readonly workspaceKey = Symbol();
  private source?: BrowserGroup;
  private members?: readonly string[];
  workspace!: BrowserGroup;
  child!: BrowserGroup;

  constructor(readonly groupId: string, private readonly initialSelection?: string) {}

  update(home: BrowserGroup, ids: readonly string[]) {
    if (this.source === home && this.members === ids) return;
    const subset = (tabs: string[], previous?: string) => ({
      ...home, tabs,
      activeTab: [home.activeTab, previous].find(id => id && tabs.includes(id)) ?? tabs[0],
    });
    this.workspace = subset(home.tabs.filter(id => !ids.includes(id)), this.workspace?.activeTab);
    this.child = subset(home.tabs.filter(id => ids.includes(id)), this.child?.activeTab ?? this.initialSelection);
    this.source = home;
    this.members = ids;
  }
}

export class NativePopouts {
  private readonly sessions = new Set<Session>();
  private readonly byPanel = new Map<string, Session>();
  private readonly partitions = new Map<string, DockedPartition>();
  constructor(
    private readonly source: HTMLElement,
    private readonly refresh: () => void,
    private readonly dock: BrowserDock,
    private readonly returned: (ids: readonly string[]) => void,
    private readonly mountedPanel: (id: string) => { shell: HTMLElement; headerTools?: HTMLElement } | undefined,
    private readonly hasPanel: (id: string) => boolean,
    private readonly newPanel: (id: string) => { shell: HTMLElement; header?: HTMLElement; title: string } | undefined,
    private readonly allowTabDrag: (id: string, event: PointerEvent, phase: 'start' | 'preview' | 'drop', target?: DockTarget) => boolean,
    private readonly dockTab: (id: string, accepted: (next: BrowserLayout) => void) => void,
    private readonly bindKeyboard: (root: HTMLElement) => () => void,
  ) {}

  session(id: string) {
    return this.byPanel.get(id);
  }

  partition(groupId: string) {
    return this.partitions.get(groupId);
  }

  addedTab(reference: string, id: string, layout: BrowserLayout) {
    const session = this.session(reference);
    const home = findDockLeaf(layout, reference);
    if (!session?.partition || !home?.tabs.includes(id) || this.hasPanel(id)) return;
    session.group.ids = home.tabs.filter(tab => tab === id || session.group.ids.includes(tab));
    session.partition.update(home, session.group.ids);
    session.group.key = membership(session.partition.child, reference)!.key;
    session.extend([id]);
  }

  rejoin(home: BrowserGroup): DockPopoutResult {
    const partition = this.partitions.get(home.groupId!)!;
    const session = this.session(partition.child.tabs[0])!;
    const ids = dockedGroup(partition.workspace).tabs;
    for (const id of ids) {
      const panel = this.newPanel(id);
      if (!panel || !inspectPopoutContent(panel.header ? [panel.shell, panel.header] : [panel.shell])) return 'unsafe';
    }
    const all = membership(home, ids[0])!;
    session.group.ids = all.ids;
    session.group.key = all.key;
    session.partition = undefined;
    this.partitions.delete(partition.groupId);
    session.extend(ids);
    this.refresh();
    session.child.focus();
    return 'opened';
  }

  edited(reference: string, next: BrowserLayout, wasDocked: boolean) {
    const session = this.session(reference);
    const members = groupForPopout(next, reference);
    if (!session || !members) return;
    const added = members.ids.filter(id => !session.group.ids.includes(id));
    if (session.partition) this.partitions.delete(session.partition.groupId);
    session.partition = undefined;
    if (wasDocked) session.returnDockFrame();
    session.returnDocked ||= wasDocked;
    session.group.ids = members.ids;
    session.group.key = members.key;
    if (added.length) session.extend(added);
  }

  bounds(id: string): Bounds | undefined {
    const root = this.session(id)?.root;
    if (root) return { x: 0, y: 0, width: root.clientWidth, height: root.clientHeight };
  }

  open(group: NativeGroup, windowBounds?: Bounds): DockPopoutResult {
    const owner = this.source.ownerDocument.defaultView;
    const { width, height } = windowBounds ?? group.bounds;
    const placement = windowBounds ? ',left=' + Math.round(windowBounds.x) + ',top=' + Math.round(windowBounds.y) : '';
    const contentNodes = group.nodes.concat(group.projections.map(view => view.content));
    const focus = focusedControl(contentNodes);
    const child = owner?.open(
      '',
      '_blank',
      'popup,width=' + Math.max(380, Math.round(width)) + ',height=' + Math.max(240, Math.round(height)) + placement,
    );
    if (!child || !owner) return 'blocked';
    const placeholder = this.source.ownerDocument.createElement('button');
    const document = child.document;
    const root = document.createElement('div');
    const parking = document.createElement('div');
    const button = document.createElement('button');
    const dropLabel = document.createElement('span');
    let stopDrag: (() => void) | undefined;
    let stopTheme: (() => void) | undefined;
    let lastFocused: Element | null = null;
    const rememberFocus = (event: FocusEvent) => {
      const target = event.composedPath()[0] as Element;
      if (group.nodes.some(node => node.contains(target))) lastFocused = target;
    };
    const size = new ResizeObserver(this.refresh);
    const originals = group.nodes.map((node) => ({ node, parent: node.parentNode, next: node.nextSibling }));
    const pending = new Set<string>();
    let attachFrame = 0;
    const projectionChanges = new MutationObserver(scheduleAttachment);
    function scheduleAttachment() {
      if (!attachFrame) attachFrame = child!.requestAnimationFrame(attachPending);
    }
    const attachPending = () => {
      projectionChanges.disconnect();
      // Frameworks commit new panel and header projections after the layout notification.
      attachFrame = 0;
      for (const id of pending) {
        const panel = this.newPanel(id);
        if (!panel) { returnHome(); return; }
        const nodes = panel.header && !panel.shell.contains(panel.header) ? [panel.shell, panel.header] : [panel.shell];
        const waiting = pendingProjections(nodes);
        if (waiting.length) {
          for (const host of waiting) projectionChanges.observe(host, { childList: true });
          continue;
        }
        const projections = inspectPopoutContent(nodes);
        if (!projections) { returnHome(); return; }
        const node = panel.shell;
        originals.push({ node, parent: node.parentNode, next: node.nextSibling });
        group.nodes.push(node);
        group.projections.push(...projections);
        root.append(node);
        for (const view of projections) moveProjection(view, view.slot);
        group.title += ' · ' + panel.title;
        pending.delete(id);
      }
      document.title = group.title;
      placeholder.setAttribute('aria-label', button.textContent + ' — ' + group.title);
      this.refresh();
    };
    const extend = (ids: string[]) => {
      for (const id of ids) {
        pending.add(id);
        this.byPanel.set(id, session);
      }
      scheduleAttachment();
    };
    let stopKeyboard: (() => void) | undefined;
    const finish = (close: boolean) => {
      if (!this.sessions.delete(session)) return;
      if (session.partition) this.partitions.delete(session.partition.groupId);
      child.cancelAnimationFrame(attachFrame);
      projectionChanges.disconnect();
      stopTheme?.();
      stopDrag?.();
      stopKeyboard?.();
      document.removeEventListener('focusin', rememberFocus);
      owner.removeEventListener('pagehide', returnHome);
      child.removeEventListener('pagehide', onHide);
      size.disconnect();
      const nodes = group.nodes.concat(group.projections.map(view => view.content));
      const restoreFocus = focusedControl(nodes) ?? focusedControl(nodes, lastFocused) ?? focus;
      this.returned(group.ids);
      for (const view of group.projections) moveProjection(view, view.container);
      for (const id of group.ids) this.byPanel.delete(id);
      for (const { node, parent, next } of originals.slice().reverse()) {
        if (!node.parentNode) continue;
        if (parent) parent.insertBefore(node, next?.parentNode === parent ? next : null);
        else node.remove();
      }
      while (parking.firstChild) group.parking.append(parking.firstChild);
      placeholder.remove();
      if (close && !child.closed) child.close();
      // A returning modal is visible and its rebuilt tab is focusable after the layout refresh.
      queueMicrotask(() => {
        const doc = this.source.ownerDocument;
        if (!this.source.isConnected || group.ids.some(id => this.byPanel.has(id)) || doc.activeElement !== doc.body) return;
        restoreFocus?.();
        if (doc.activeElement !== doc.body) return;
        for (const node of group.nodes) {
          const tab = node.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
          if (tab?.isConnected && tab.getClientRects().length) {
            tab.focus({ preventScroll: true });
            break;
          }
        }
      });
    };
    const returnAll = (close: boolean) => {
      finish(close);
      if (session.returnDocked && group.ids.length) this.dock.dockGroup(group.ids[0]);
      this.refresh();
    };
    const returnHome = () => returnAll(true);
    const onHide = () => returnAll(false);
    const release = (id: string) => {
      const existing = this.mountedPanel(id);
      const panel = existing && { shell: existing.shell, header: existing.headerTools };
      if (pending.delete(id)) {
        group.ids = group.ids.filter(member => member !== id);
        this.byPanel.delete(id);
        return true;
      }
      const index = originals.findIndex(entry => entry.node === panel?.shell);
      if (!panel || index < 0) return false;
      group.projections = group.projections.filter(projection => {
        if (!panel.shell.contains(projection.slot) && !panel.header?.contains(projection.slot)) return true;
        moveProjection(projection, projection.container);
        return false;
      });
      if (panel.header) group.parking.append(panel.header);
      const [{ node, parent, next }] = originals.splice(index, 1);
      parent?.insertBefore(node, next?.parentNode === parent ? next : null);
      group.nodes = group.nodes.filter(element => element !== node);
      group.parked = group.parked.filter(element => element !== panel.header);
      group.ids = group.ids.filter(member => member !== id);
      this.byPanel.delete(id);
      this.returned([id]);
      group.title = group.ids.map(member => this.newPanel(member)?.title ?? member).join(' · ');
      document.title = group.title;
      placeholder.setAttribute('aria-label', button.textContent + ' — ' + group.title);
      return true;
    };
    const session: Session = {
      group, root, parking, placeholder, button, dropLabel, child, pending, extend, finish, release,
      returnTab: id => returnTab(id),
      returnDockFrame() {
        const index = originals.findIndex(({ node }) => node.matches('.ui-group-frame'));
        if (index < 0) return;
        const [{ node, parent, next }] = originals.splice(index, 1);
        // Park live header projections in the child before its docked frame goes home.
        for (const tools of node.querySelectorAll<HTMLElement>('.ui-panel-tools')) parking.append(tools);
        parent?.insertBefore(node, next?.parentNode === parent ? next : null);
        group.nodes = group.nodes.filter(entry => entry !== node);
      },
      adoptChrome(nodes) {
        for (const node of nodes) {
          if (node.parentNode === root) continue;
          originals.push({ node, parent: node.parentNode, next: node.nextSibling });
          group.nodes.push(node);
          root.append(node);
        }
      },
    };
    const returnTab = (id: string) => {
      const selected = root.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.dataset.tab;
      this.dockTab(id, next => {
        const sibling = group.ids.find(member => member !== id);
        if (!sibling) { finish(true); return; }
        const home = findDockLeaf(next, sibling);
        if (!home || !release(id)) { finish(true); return; }
        if (!home.floatingTabs?.[sibling] && home.tabs.includes(id)) {
          const partition = session.partition ??= new DockedPartition(home.groupId!, selected);
          partition.update(home, group.ids);
          this.partitions.set(partition.groupId, partition);
        }
        group.key = membership(session.partition?.child ?? home, sibling)!.key;
      });
    };
    this.sessions.add(session);
    try {
      document.title = group.title;
      copyStyles(this.source, document);
      stopTheme = followTheme(this.source, root);
      const bar = document.createElement('header');
      bar.className = 'ui-popout-toolbar';
      button.type = placeholder.type = 'button';
      button.textContent = placeholder.textContent = this.dock.translate('Return group to workspace');
      button.onclick = placeholder.onclick = returnHome;
      bar.append(dropLabel, button);
      stopDrag = bindPopoutTabDrag(root, bar, (id, e, dropping, target) =>
        !pending.size && group.ids.includes(id) && this.allowTabDrag(id, e, dropping, target), returnTab, this.dock);
      root.className = this.source.className + ' ui-native-workspace';
      parking.hidden = true;
      parking.dataset.headerParking = '';
      root.append(parking);
      document.body.append(bar, root);
      stopKeyboard = this.bindKeyboard(root);
      document.addEventListener('focusin', rememberFocus);
      placeholder.className = 'ui-popout-placeholder';
      placeholder.setAttribute('aria-label', button.textContent + ' — ' + group.title);
      position(placeholder, group.bounds);
      this.source.append(placeholder);
      for (const id of group.ids) this.byPanel.set(id, session);
      root.append(...group.nodes);
      parking.append(...group.parked);
      for (const view of group.projections) moveProjection(view, view.slot);
      owner.addEventListener('pagehide', returnHome);
      child.addEventListener('pagehide', onHide);
      size.observe(root);
      this.refresh();
      focus?.();
      return 'opened';
    } catch (error) {
      finish(true);
      this.refresh();
      throw error;
    }
  }

  list() {
    return Array.from(this.sessions, ({ child, group }) => ({ window: child, panelIds: group.ids.slice() }));
  }

  returnGroup(id: string) {
    const session = this.session(id);
    if (!session) return;
    session.button.click();
  }

  sync(layout: BrowserLayout, appearance: Readonly<DockAppearance>) {
    for (const session of this.sessions) {
      const { group, root, button, placeholder } = session;
      const removed = group.ids.filter(id => !findDockLeaf(layout, id));
      if (removed.length && removed.length < group.ids.length) {
        for (const id of removed) {
          if (!session.release(id)) { session.finish(true); break; }
        }
        if (!this.sessions.has(session)) continue;
        const remaining = findDockLeaf(layout, group.ids[0])!;
        session.partition?.update(remaining, group.ids);
        const next = membership(session.partition?.child ?? remaining, group.ids[0]);
        if (next && next.ids.length === group.ids.length && next.ids.every(id => group.ids.includes(id)))
          group.key = next.key;
      }
      const source = findDockLeaf(layout, group.ids[0]);
      if (source) session.partition?.update(source, group.ids);
      const home = source && (session.partition?.child ?? source);
      const next = home && membership(home, group.ids[0]);
      if (home && next && next.key !== group.key && !session.child.closed &&
          membership(home, group.ids[0], group.ids)?.key === group.key) {
        const added = next.ids.filter(id => !group.ids.includes(id));
        if (added.length && added.every(id => !this.hasPanel(id))) {
          group.key = next.key;
          group.ids = next.ids;
          session.extend(added);
        }
      }
      if (session.child.closed || next?.key !== group.key) {
        session.finish(true);
        continue;
      }
      if (next && group.ids.some((id, index) => next.ids[index] !== id)) group.ids = next.ids;
      root.dataset.tabs = appearance.tabPosition;
      root.dataset.overflow = appearance.tabOverflow;
      root.toggleAttribute('data-draggable', appearance.allowDrag);
      const drop = this.dock.translate('Drop tab to return to workspace');
      if (session.dropLabel.textContent !== drop) session.dropLabel.textContent = drop;
      const label = this.dock.translate('Return group to workspace');
      if (button.textContent !== label) {
        button.textContent = placeholder.textContent = label;
        placeholder.setAttribute('aria-label', label + ' — ' + group.title);
      }
    }
  }

  dispose() {
    for (const session of this.sessions) session.finish(true);
  }
}
