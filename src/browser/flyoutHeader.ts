/** Provides actions for flyout header using actions and group. */

import { drawHeader } from './header';
import type { PanelHosts } from './panels';
import type { BrowserGroup, DockAppearance, DockEdge } from './types';

type HeaderActions = Pick<
  Parameters<typeof drawHeader>[1],
  'dock' | 'panel' | 'panelDomId' | 'groupActions' | 'contextMenu' | 'onAddTab' | 'openDialog'
>;

export class FlyoutHeader {
  private current?: {
    element: HTMLElement;
    actions: HTMLElement;
    group: BrowserGroup;
    id: string;
    appearance: Readonly<DockAppearance>;
    dispose(): void;
  };
  constructor(
    private readonly doc: Document,
    private readonly hosts: PanelHosts,
    private readonly header: HeaderActions,
  ) {}
  get id() {
    return this.current?.id;
  }

  clear() {
    if (!this.current) return;
    const { element, dispose } = this.current;
    this.hosts.parkHeaders(element);
    dispose();
    element.remove();
    this.current = undefined;
  }

  show(group: BrowserGroup, id: string, edge: DockEdge, appearance: Readonly<DockAppearance>) {
    const current = this.current;
    if (current?.id === id && current.group === group && current.appearance === appearance) return current;
    this.clear();
    const element = this.doc.createElement('header');
    element.className = 'dock-header ui-group-header';
    element.setAttribute('part', 'header flyout-header');
    const dispose = drawHeader(element, {
      group: { ...group, tabs: [id], activeTab: id, folded: false },
      options: appearance,
      ...this.header,
      maximized: false,
      flyoutEdge: edge,
    });
    const actions = element.querySelector<HTMLElement>('.ui-header-actions')!;
    return (this.current = { element, actions, group, id, appearance, dispose });
  }
}
