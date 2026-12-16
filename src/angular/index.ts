/** Re-exports menu defaults, panel outlet, and projection through a single module for consumers. */

import { forwardingMenu } from '../browser/menuDefaults';
import { NgTemplateOutlet } from '@angular/common';
import { PanelOutlet } from './panelOutlet';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  type Type,
  type TemplateRef,
} from '@angular/core';
import {
  defaultDockAppearance,
  type BrowserDock,
  type BrowserLayout,
  type DockAppearance,
  type DockWorkspaceOptions,
  type DockPanelOptions,
  type DockFixedBar,
} from '../browser/types';
import { mountedComponentTypes, mountComponentWorkspace, type MountedPanel } from '../workspace/projection';

import { DOCK_PANEL, DOCK_PANEL_ID } from './panelContext';
export { DOCK_PANEL, DOCK_PANEL_ID, useDockPanel } from './panelContext';
export { DockPanelDialog } from './dialog';

@Component({
  selector: 'dock-workspace',
  standalone: true,
  imports: [PanelOutlet, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.display]': "visible() ? 'block' : 'none'" },
  styles: [':host { display:block; height:100%; min-height:0 }'],
  template: `
    @if (emptyState(); as empty) { <div slot="workspace-empty"><ng-container [ngTemplateOutlet]="empty" /></div> }
    @for (panel of mounted(); track panel.slot) {
      @if (headers()?.[panel.component]; as header) {
        <span [attr.slot]="panel.headerSlot"><span>
          <ng-container [dockPanelOutlet]="header" [panelInjector]="panel.injector" [errorLabel]="panel.panel.translate('Unavailable')" />
        </span></span>
      }
      <div class="ui-workspace-panel" [attr.slot]="panel.slot">
        <div style="height: 100%">
          <ng-container [dockPanelOutlet]="types().get(panel.component)" [panelInjector]="panel.injector" [errorLabel]="panel.panel.translate('Unavailable')" />
        </div>
      </div>
    }
  `,
})
export class DockWorkspace {
  readonly closeBehavior = input<DockWorkspaceOptions['closeBehavior']>();
  readonly emptyState = input<TemplateRef<unknown>>();
  readonly visible = input(true);
  readonly missingComponent = input<DockWorkspaceOptions['missingComponent']>();
  readonly styleNonce = input<string>();
  readonly keyboardShortcuts = input(true);
  readonly components = input.required<Readonly<Record<string, Type<unknown>>>>();
  readonly headers = input<Readonly<Record<string, Type<unknown>>>>();
  readonly resolveComponent = input<DockWorkspaceOptions['resolveComponent']>();
  readonly panelOptions = input<DockWorkspaceOptions['panelOptions']>();
  readonly closeBlockedReason = input<DockWorkspaceOptions['closeBlockedReason']>();
  readonly onCloseBlocked = input<DockWorkspaceOptions['onCloseBlocked']>();
  readonly onPanelClosed = input<DockWorkspaceOptions['onPanelClosed']>();
  readonly onLayoutSizeChanged = input<DockWorkspaceOptions['onLayoutSizeChanged']>();
  readonly mountEmpty = input<DockWorkspaceOptions['mountEmpty']>();
  readonly localeScope = input<DockWorkspaceOptions['localeScope']>();
  readonly groupActions = input<DockWorkspaceOptions['groupActions']>();
  readonly canDrop = input<DockWorkspaceOptions['canDrop']>();
  readonly locale = input<string>();
  readonly messages = input<DockWorkspaceOptions['messages']>();
  readonly canPopoutPanel = input<DockWorkspaceOptions['canPopoutPanel']>();
  readonly contextMenu = input<DockWorkspaceOptions['contextMenu']>();
  readonly onAddTab = input<DockWorkspaceOptions['onAddTab']>();
  readonly fixedBars = input<readonly DockFixedBar[]>();
  readonly initialPanels = input<readonly DockPanelOptions[]>();
  readonly layout = input<BrowserLayout>();
  readonly appearance = input<Partial<DockAppearance>>();
  readonly ready = output<BrowserDock>();
  readonly layoutChange = output<BrowserLayout>();
  protected readonly mounted = signal<readonly (MountedPanel & { injector: Injector })[]>([]);
  private readonly resolveTypes = mountedComponentTypes<Type<unknown>>();
  protected readonly types = computed(() => this.resolveTypes(this.mounted(), this.components()));
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    const parent = inject(Injector);
    const injectors = new Map<string, ReturnType<typeof Injector.create>>();
    let workspace: ReturnType<typeof mountComponentWorkspace> | undefined;
    afterNextRender(() => {
      workspace = mountComponentWorkspace(
        this.host.nativeElement,
        Object.keys(this.components()),
        {
          closeBehavior: this.closeBehavior(),
          missingComponent: this.missingComponent(),
          styleNonce: this.styleNonce(),
          keyboardShortcuts: this.keyboardShortcuts(),
          resolveComponent: id => this.resolveComponent()?.(id) ?? id,
          panelOptions: (id, component) => this.panelOptions()?.(id, component),
          closeBlockedReason: id => this.closeBlockedReason()?.(id),
          onCloseBlocked: result => this.onCloseBlocked()?.(result),
          onPanelClosed: id => this.onPanelClosed()?.(id),
          onLayoutSizeChanged: () => this.onLayoutSizeChanged()?.(),
          mountEmpty: this.emptyState() ? target => {
            const slot = target.ownerDocument.createElement('slot');
            slot.name = 'workspace-empty';
            target.append(slot);
          } : this.mountEmpty(),
          localeScope: this.localeScope(),
          groupActions: (group, api) => this.groupActions()?.(group, api),
          canDrop: (id, target, group) => this.canDrop()?.(id, target, group) ?? true,
          locale: this.locale(),
          canPopoutPanel: (id, component) => this.canPopoutPanel()?.(id, component) ?? true,
          messages: this.messages(),
          contextMenu: forwardingMenu((context, items) => this.contextMenu()?.(context, items) ?? items,
            () => !this.contextMenu()),
          onAddTab: (id, api, anchor) => { const handler = this.onAddTab(); if (handler) handler(id, api, anchor); else api.addTab(id); },
          fixedBars: this.fixedBars(),
          initialPanels: this.initialPanels(),
          layout: this.layout(),
          appearance: this.appearance(),
          onLayoutChange: (layout) => this.layoutChange.emit(layout),
        },
        (entries) => {
          const active = new Set(entries.map((entry) => entry.slot));
          for (const [key, injector] of injectors)
            if (!active.has(key)) {
              injector.destroy();
              injectors.delete(key);
            }
          this.mounted.set(
            entries.map((entry) => {
              let injector = injectors.get(entry.slot);
              if (!injector) {
                injector = Injector.create({
                  parent,
                  providers: [{ provide: DOCK_PANEL_ID, useValue: entry.id }, { provide: DOCK_PANEL, useValue: entry.panel }],
                });
                injectors.set(entry.slot, injector);
              }
              return { ...entry, injector };
            }),
          );
        },
        Object.keys(this.headers() ?? {}),
        true,
      );
      this.ready.emit(workspace.dock);
    });
    effect(() => {
      const names = Object.keys(this.components());
      const headers = Object.keys(this.headers() ?? {});
      workspace?.register(names, headers);
    });
    effect(() => {
      const appearance = this.appearance();
      workspace?.dock.setOptions({ ...defaultDockAppearance, ...appearance });
    });
    effect(() => {
      const locale = this.localeScope()?.locale ?? this.locale(),
        messages = this.messages();
      workspace?.dock.setLocale(locale, messages);
    });
    effect(() => {
      const layout = this.layout();
      if (layout && layout !== workspace?.dock.layout) workspace?.dock.syncLayout(layout);
    });
    effect(() => {
      this.panelOptions();
      this.groupActions();
      workspace?.dock.refreshPanels();
    });
    inject(DestroyRef).onDestroy(() => {
      workspace?.dispose();
      for (const injector of injectors.values()) injector.destroy();
    });
  }
}

export { Splitview, Gridview, Paneview } from './layoutViews';
export type { WorkspaceViewProps } from '../workspace/views';

export type { BrowserDock, BrowserLayout, DockAppearance, DockPanelHandle, DockPanelContribution, DockWorkspaceOptions, DockTabGroup } from '../browser/types';

export { Splitter } from './splitter';
