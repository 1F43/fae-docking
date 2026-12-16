/** Mounts the shared workspace scenario through Angular for adapter contract checks. */

import '@angular/compiler';
import { Component, inject, provideZonelessChangeDetection, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { DockWorkspace, DockPanelDialog, Splitview, DOCK_PANEL_ID } from '@fae-suite/docking/angular';
import { fail, sizes, resolvers, initialPanels, panelOptions, panes, region, ready } from './contract-shared.mjs';

@Component({ standalone: true, template: '<input data-view="A" [attr.data-id]="id" (click)="click()">' })
class A {
  id = inject(DOCK_PANEL_ID);
  click() {
    window.inputClicks++;
  }
}
@Component({ standalone: true, template: '<input data-view="B" [attr.data-id]="id">' })
class B {
  id = inject(DOCK_PANEL_ID);
}
@Component({ standalone: true, template: '{{broken()}}' })
class Broken {
  broken = fail;
}

@Component({
  standalone: true,
  imports: [DockPanelDialog],
  template: ` <button (click)="open.set(true)">Edit settings</button>
    @if (open()) {
      <dock-panel-dialog title="Settings" (close)="open.set(false)"
        ><input aria-label="Setting"
      /></dock-panel-dialog>
    }`,
})
class Settings {
  open = signal(false);
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [DockWorkspace, Splitview],
  template: ` @switch (kind) {
    @case ('split') {
      <ui-splitview [panes]="panes" (ready)="ready($event)"
        ><input slot="one" data-view-id="one" /><input slot="two"
      /></ui-splitview>
    }
    @case ('grid') {
      <ui-gridview [panes]="panes" [region]="region" (ready)="ready($event)"
        ><input slot="one" data-view-id="one" /><input slot="two"
      /></ui-gridview>
    }
    @case ('pane') {
      <ui-paneview [panes]="panes" (ready)="ready($event)"
        ><input slot="one" data-view-id="one" /><input slot="two"
      /></ui-paneview>
    }
    @default {
      <dock-workspace
        [components]="maps[map()]"
        [headers]="headers"
        [initialPanels]="initial"
        [panelOptions]="options"
        [resolveComponent]="resolvers[revision()]"
        [onLayoutSizeChanged]="sizes[revision()]"
        (ready)="ready($event)"
      />
    }
  }`,
})
class App {
  kind = window.standalone;
  panes = panes;
  region = region;
  maps = [
    { A, B, Broken, BadHeader: A, Settings },
    { A, Broken, BadHeader: A, Settings },
  ];
  headers = { BadHeader: Broken };
  initial = initialPanels;
  options = panelOptions;
  ready = ready;
  sizes = sizes;
  resolvers = resolvers;
  revision = signal(0);
  map = signal(0);
  constructor() {
    window.change = () => this.revision.set(1);
    window.removeB = () => this.map.set(1);
  }
}
bootstrapApplication(App, { providers: [provideZonelessChangeDetection()] });
