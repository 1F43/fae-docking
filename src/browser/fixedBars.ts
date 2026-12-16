/** Manages click actions for fixed bars. */

import { isolateContent, showMountError } from './contentLifecycle';
import { createDomId } from '@fae-suite/core';
import { attachScrollArea } from '@fae-suite/core/scroll';
import { createDisclosureButton } from './disclosureButton';
import { bindPanelMenu } from './panelMenu';
import { position, type Bounds } from './geometry';
import type { BrowserDock, DockBarState, DockFixedBar, DockPanelContent, DockPanelDefinition, DockWorkspaceOptions } from './types';

interface BarView {
  host: HTMLElement;
  stopScroll: () => void;
  body: HTMLElement;
  label: HTMLElement;
  toggle?: { update(folded: boolean, label: string): void; dispose(): void };
  content?: DockPanelContent;
  menu: ReturnType<typeof bindPanelMenu>;
  visible?: boolean;
}

export class FixedBars {
  private readonly localState = new Map<string, DockBarState>();
  private readonly mounted = new Map<string, BarView>();

  constructor(
    private root: HTMLElement,
    private bars: readonly DockFixedBar[],
    private panel: (id: string) => DockPanelDefinition,
    private refresh: () => void,
    private dock: BrowserDock,
    private contextMenu: NonNullable<DockWorkspaceOptions['contextMenu']>,
    private changeState: (id: string, state: DockBarState) => void,
    private closeBlockedReason: DockWorkspaceOptions['closeBlockedReason'],
    private onCloseBlocked: DockWorkspaceOptions['onCloseBlocked'],
  ) {}

  private state(bar: DockFixedBar): DockBarState {
    return (bar.persist ? this.dock.layout.fixedBarState?.[bar.id] : this.localState.get(bar.id)) ?? {};
  }

  private update(bar: DockFixedBar, patch: DockBarState) {
    const state = { ...this.state(bar), ...patch };
    if (bar.persist) this.changeState(bar.id, state);
    else {
      this.localState.set(bar.id, state);
      this.refresh();
    }
  }

  setVisible(id: string, visible: boolean) {
    const bar = this.bars.find(item => item.id === id);
    if (!bar || visible === !this.state(bar).hidden || (!visible && bar.closable === false)) return;
    if (!visible && !bar.persist) {
      const reason = this.closeBlockedReason?.(id) ?? (this.panel(id).canClose?.(id) === false ? '' : null);
      if (reason !== null) {
        this.onCloseBlocked?.({ closed: 0, blocked: 1, reason: reason || null });
        return;
      }
    }
    this.update(bar, { hidden: !visible });
  }

  setFolded(id: string, folded: boolean) {
    const bar = this.bars.find(item => item.id === id);
    if (bar?.collapsible && !!this.state(bar).folded !== folded) this.update(bar, { folded });
  }

  private mount(bar: DockFixedBar): BarView {
    const doc = this.root.ownerDocument;
    const host = doc.createElement('section');
    host.className = 'ui-fixed-bar';
    host.dataset.edge = bar.edge;
    host.dataset.bar = bar.id;
    host.setAttribute('part', 'fixed-bar');
    host.tabIndex = 0;
    const body = doc.createElement('div');
    body.className = 'ui-fixed-bar-content';
    const label = doc.createElement('span');
    label.className = 'ui-fixed-bar-label';
    host.append(body, label);
    const menu = bindPanelMenu(host, command => {
      if (bar.collapsible) {
        const folded = !!this.state(bar).folded;
        command(folded ? 'Expand bar' : 'Collapse bar', () => this.setFolded(bar.id, !folded), folded ? 'down' : 'up');
      }
      if (bar.closable !== false && this.panel(bar.id).canClose?.(bar.id) !== false)
        command('Close bar', () => this.setVisible(bar.id, false), 'close');
    }, () => ({ panelId: bar.id, location: 'bar', dock: this.dock }), this.contextMenu);
    const view: BarView = { host, body, label, menu, stopScroll: attachScrollArea(host, body, { observeContent: true }) };
    if (bar.collapsible) {
      const settings = {
        className: 'ui-fixed-bar-toggle',
        onClick: () => this.setFolded(bar.id, !this.state(bar).folded),
        active: !this.state(bar).folded,
        label: '',
        tooltip: '',
      };
      const toggle = createDisclosureButton(host, settings);
      body.id = createDomId('ui-fixed-bar-content');
      host.lastElementChild!.setAttribute('aria-controls', body.id);
      view.toggle = {
        update(folded, label) {
          if (settings.active === !folded && settings.label === label) return;
          settings.active = !folded;
          settings.label = settings.tooltip = label;
          toggle.update(settings);
        },
        dispose: toggle.dispose,
      };
    }
    this.root.append(host);
    this.mounted.set(bar.id, view);
    try {
      view.content = isolateContent(this.panel(bar.id).mount(body, bar.id, this.dock), error => showMountError(body, error));
    } catch (error) { showMountError(body, error); }
    return view;
  }

  arrange(bounds: Bounds, tabHeight: number, gap: number): Bounds {
    const available = { ...bounds };
    for (const bar of this.bars) {
      const state = this.state(bar);
      const folded = !!bar.collapsible && !!state.folded;
      const view = this.mounted.get(bar.id) ?? (!state.hidden && this.mount(bar));
      if (!view) continue;
      const visible = !state.hidden && !folded;
      if (view.visible !== visible) {
        view.visible = visible;
        view.content?.visibilityChanged?.(visible);
      }
      view.host.hidden = !!state.hidden;
      if (state.hidden) { view.menu.dismiss(); continue; }
      view.body.hidden = folded;
      view.label.hidden = !folded;
      const title = bar.label ?? this.panel(bar.id).title ?? bar.id;
      view.label.textContent = title;
      view.host.setAttribute('aria-label', title);
      view.toggle?.update(folded, this.dock.translate(folded ? 'Expand bar' : 'Collapse bar'));
      const height = Math.min((folded ? bar.collapsedHeight : bar.height) ?? tabHeight, available.height);
      const leading = bar.edge === 'top';
      position(view.host, { ...available, height, y: leading ? available.y : available.y + available.height - height });
      const reserved = Math.min(available.height, height + gap);
      available.height -= reserved;
      if (leading) available.y += reserved;
    }
    return available;
  }

  dispose() {
    for (const { host, content, menu, stopScroll, toggle } of this.mounted.values()) {
      stopScroll();
      menu.dispose();
      toggle?.dispose();
      try { content?.dispose?.(); } finally { host.remove(); }
    }
    this.mounted.clear();
  }
}
