/** Mounts an Angular workspace and splitter from the packed Docking package for browser checks. */

import { Component, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { DockWorkspace } from '@fae-suite/docking/angular';
import { Splitter } from '@fae-suite/docking/splitter/angular';
import { panels, ready, splitter } from './settings';

@Component({ standalone: true, template: '<input aria-label="Draft">' })
class Editor {}
@Component({ standalone: true, template: '<p>Outline</p>' })
class Outline {}
@Component({
  selector: 'main', standalone: true, imports: [DockWorkspace, Splitter],
  template: `<button (click)="rotate()">Rotate</button><ui-splitter [options]="options" />
    <dock-workspace [components]="components" [initialPanels]="panels" (ready)="ready($event)" />`,
})
class App {
  readonly components = { Editor, Outline };
  readonly ready = ready;
  readonly panels = panels;
  options = splitter('vertical');
  rotate() { this.options = splitter('horizontal'); }
}
bootstrapApplication(App, { providers: [provideZonelessChangeDetection()] })
  .then(app => Object.assign(window, { unmount: () => app.destroy() }));
