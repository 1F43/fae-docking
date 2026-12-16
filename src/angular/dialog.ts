/** Mounts the dock panel dialog in Angular and binds it to the panel lifecycle. */

import {
  Component,
  DestroyRef,
  ElementRef,
  TemplateRef,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { placePanelDialog } from '../workspace/dialog';
import { DOCK_PANEL } from './panelContext';

@Component({
  selector: 'dock-panel-dialog',
  standalone: true,
  imports: [NgTemplateOutlet],
  styles: [':host{display:contents}'],
  template: ` <div
    #overlay
    [class]="overlayClassName()"
    (pointerdown)="$event.target === $event.currentTarget && close.emit()"
  >
    <div role="dialog" aria-modal="true" [attr.aria-label]="title()" tabindex="-1" [class]="className()">
      @if (header(); as custom) {
        <ng-container [ngTemplateOutlet]="custom" />
      } @else {
        <div class="dock-dialog-header">
          <span>{{ title() }}</span
          ><button type="button" [attr.aria-label]="dockPanelLabel" (click)="close.emit()">{{ dockLabel }}</button>
        </div>
      }
      <div [class]="contentClassName()"><ng-content /></div>
    </div>
  </div>`,
})
export class DockPanelDialog {
  readonly title = input.required<string>();
  readonly ownerDocument = input<Document>();
  readonly header = input<TemplateRef<unknown>>();
  readonly className = input('dock-dialog');
  readonly overlayClassName = input('dock-dialog-overlay');
  readonly contentClassName = input('dock-dialog-content');
  readonly close = output<void>();
  private readonly panel = inject(DOCK_PANEL, { optional: true });
  protected get dockLabel() { return this.panel?.translate('Dock') ?? 'Dock'; }
  protected get dockPanelLabel() { return this.panel?.translate('Dock panel') ?? 'Dock panel'; }
  private readonly overlay = viewChild<ElementRef<HTMLElement>>('overlay');
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let ready = false,
      owner: Document | undefined,
      detach: (() => void) | undefined;
    const place = () => {
      const node = this.overlay()?.nativeElement,
        next = this.ownerDocument();
      if (!ready || !node || (detach && owner === next)) return;
      detach?.();
      owner = next;
      detach = placePanelDialog(host, node, next, () => this.close.emit());
    };
    afterNextRender(() => {
      ready = true;
      place();
    });
    effect(place);
    inject(DestroyRef).onDestroy(() => detach?.());
  }
}
