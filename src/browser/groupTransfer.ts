/** Links docking workspaces and moves tab groups between registered endpoints. */

import { findDockLeaf, updateDockLeaf } from '../DockTree';
import { openPanel, withoutPanel, selectMetadata, mergeTabRecords } from './layout';
import { inspectPopoutContent, moveProjection } from './projectedContent';
import type { BrowserDock, BrowserLayout, DockPanelDefinition, DockPanelOptions, DockPanelContent } from './types';

interface Parts {
  body: HTMLElement;
  headerTools?: HTMLElement;
  content?: DockPanelContent;
  mounted: boolean;
}
type Admission = (deferred: (() => void)[]) => void;
export interface WorkspaceEndpoint {
  dock: BrowserDock;
  document: Document;
  root: HTMLElement;
  preview: import('./dropPreview').DropPreview;
  links: Set<WorkspaceEndpoint>;
  parts(id: string): Parts | undefined;
  definition(id: string): DockPanelDefinition;
  component(id: string): string | undefined;
  borrowed: Map<string, LiveView>;
  lent: Map<string, LiveView>;
  prepare(layout: BrowserLayout, outbound: readonly string[]): Admission | undefined;
  forget(id: string): void;
  discard(id: string): void;
  ownerChanged(id: string): void;
  canReceive(id: string, position?: DockPanelOptions['position']): boolean;
}
interface LiveView {
  origin: WorkspaceEndpoint;
  receiver: WorkspaceEndpoint;
  definition: DockPanelDefinition;
}
const endpoints = new WeakMap<BrowserDock, WorkspaceEndpoint>();
export function registerEndpoint(endpoint: WorkspaceEndpoint) {
  endpoints.set(endpoint.dock, endpoint);
}

function movableContent(home: HTMLElement) {
  const projections = inspectPopoutContent([home]);
  if (!projections) return;
  const nodes = [...home.childNodes];
  return (target: HTMLElement) => {
    target.append(...nodes);
    for (const view of projections) moveProjection(view, view.slot);
    return () => {
      for (const view of projections) moveProjection(view, view.container);
      home.append(...nodes);
    };
  };
}

function portable(origin: WorkspaceEndpoint, receiver: WorkspaceEndpoint, id: string): LiveView | undefined {
  const parts = origin.parts(id);
  if (!parts?.mounted) return;
  const body = movableContent(parts.body);
  const header = parts.headerTools && movableContent(parts.headerTools);
  if (!body || (parts.headerTools && !header)) return;
  const base = origin.definition(id);
  return {
    origin,
    receiver,
    definition: {
      ...base,
      allowNativePopout: false,
      headerControl: undefined,
      mountHeader: header ? (host) => header(host) : undefined,
      mount(host) {
        const restore = body(host);
        return {
          visibilityChanged: (visible) => parts.content?.visibilityChanged?.(visible),
          dataChanged: (value) => parts.content?.dataChanged?.(value),
          dispose: restore,
        };
      },
    },
  };
}

export function linkWorkspaces(source: BrowserDock, destination: BrowserDock) {
  const from = endpoints.get(source),
    to = endpoints.get(destination);
  if (!from || !to || from === to || from.document !== to.document)
    throw new Error('Choose two active workspaces in the same document');
  from.links.add(to);
  to.links.add(from);
  return () => {
    from.links.delete(to);
    to.links.delete(from);
  };
}

export function linkedDrop(source: BrowserDock, x: number, y: number, id: string, whole: boolean) {
  const from = endpoints.get(source);
  if (!from?.links.size) return;
  for (const to of from.links) {
    const rect = to.root.getBoundingClientRect();
    if (x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) {
      to.preview.clear();
      continue;
    }
    const target = to.preview.show(
      x,
      y,
      '',
      false,
      undefined,
      undefined,
      (candidate) =>
        !candidate.autoHide &&
        to.canReceive(
          id,
          candidate.anchor ? { referencePanel: candidate.anchor, direction: candidate.side } : undefined,
        ),
    );
    const first = target?.anchor ?? to.root.querySelector<HTMLElement>('[data-tab]')?.dataset.tab;
    const position = first ? { referencePanel: first, direction: target?.side ?? ('center' as const) } : undefined;
    const allowed = !to.preview.rejected && !target?.autoHide;
    return () => {
      if (allowed) transferGroup(source, id, to.dock, position, whole);
    };
  }
}

export function transferGroup(
  source: BrowserDock,
  panel: string,
  destination: BrowserDock,
  position?: DockPanelOptions['position'],
  whole = true,
) {
  const from = endpoints.get(source),
    to = endpoints.get(destination);
  if (!from || !to || from === to || from.document !== to.document) return false;
  const ids = whole ? source.getGroupPanelIds(panel) : [panel];
  if (!ids.length || !source.canPerform(panel, 'dock', whole)) return false;
  const entries = new Map<string, LiveView>();
  let outgoing = source.layout,
    incoming = destination.layout;
  const sourceLayout = outgoing,
    destinationLayout = incoming;
  for (const id of ids) {
    if (
      source.getPanelLocation(id)?.kind === 'popout' ||
      destination.getPanelLocation(id) ||
      !to.canReceive(id, position)
    )
      return false;
    const prior = from.borrowed.get(id);
    if ((prior && prior.origin !== to) || (!prior && to.lent.has(id))) return false;
    const view = prior ?? portable(from, to, id);
    if (!view) return false;
    entries.set(id, view);
    const group = findDockLeaf(sourceLayout, id)!;
    incoming = openPanel(incoming, {
      id,
      title: group.tabNames?.[id],
      component: group.tabComponents?.[id] ?? from.component(id),
      data: group.tabData?.[id],
      position: id === ids[0] ? position : { referencePanel: ids[0], direction: 'center' },
    });
    outgoing = withoutPanel(outgoing, id);
  }
  const home = findDockLeaf(sourceLayout, panel)!;
  const tree = whole && home.floatingLayouts?.[home.floatingGroups?.[panel] ?? ''];
  incoming = updateDockLeaf(incoming, panel, (target) => {
    function decorate(leaf: typeof home, tabs: string[]): typeof home {
      const metadata = selectMetadata(
        home,
        tabs.filter((tab) => ids.includes(tab)),
      );
      const existingSets = (leaf.tabGroups ?? []).filter((set) => set.tabs.some((tab) => !ids.includes(tab)));
      return {
        ...leaf,
        ...mergeTabRecords(leaf, metadata),
        tabs,
        headerPosition: leaf.headerPosition ?? home.headerPosition,
        pinnedTabs: [...new Set([...(leaf.pinnedTabs ?? []), ...(metadata.pinnedTabs ?? [])])].filter((tab) =>
          tabs.includes(tab),
        ),
        tabGroups: [
          ...existingSets,
          ...(metadata.tabGroups ?? []).filter((set) => !existingSets.some((existing) => existing.id === set.id)),
        ],
      };
    }
    if (!tree || tree.type === 'leaf') return { ...decorate(target, target.tabs), activeTab: panel };
    const extras = target.tabs.filter((id) => !ids.includes(id));
    function split(node: import('./types').FloatingLayout, first: boolean): BrowserLayout {
      if (node.type === 'split') return { ...node, first: split(node.first, first), second: split(node.second, false) };
      const tabs = first ? [...extras, ...node.tabs] : node.tabs;
      return {
        ...decorate(first ? target : node, tabs),
        activeTab: node.activeTab,
        groupId: first ? target.groupId : undefined,
      };
    }
    return split(tree, true);
  });
  const staged: string[] = [];
  let accepted = false;
  try {
    for (const [id, view] of entries)
      if (view.origin === from) {
        to.borrowed.set(id, view);
        staged.push(id);
      }
    const depart = from.prepare(outgoing, ids),
      arrive = to.prepare(incoming, []);
    if (!depart || !arrive || source.layout !== sourceLayout || destination.layout !== destinationLayout) return false;
    for (const [id, view] of entries) if (view.origin === from) from.lent.set(id, view);
    accepted = true;
    const deferred: (() => void)[] = [];
    depart(deferred);
    for (const [id, view] of entries)
      if (view.origin === to) {
        from.borrowed.delete(id);
        to.lent.delete(id);
      }
    arrive(deferred);
    for (const deliver of deferred) deliver();
    for (const [id, view] of entries) view.origin.ownerChanged(id);
    return true;
  } finally {
    if (!accepted) for (const id of staged) to.borrowed.delete(id);
  }
}

export function releaseBorrowed(endpoint: WorkspaceEndpoint, id: string) {
  const view = endpoint.borrowed.get(id);
  if (!view) return;
  endpoint.borrowed.delete(id);
  view.origin.lent.delete(id);
  view.origin.forget(id);
}
export function unregisterEndpoint(endpoint: WorkspaceEndpoint) {
  endpoints.delete(endpoint.dock);
  for (const other of endpoint.links) other.links.delete(endpoint);
  endpoint.links.clear();
  for (const id of [...endpoint.borrowed.keys()]) releaseBorrowed(endpoint, id);
  for (const [id, view] of endpoint.lent) {
    view.receiver.discard(id);
  }
  endpoint.lent.clear();
}
