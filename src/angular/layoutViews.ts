/** Mounts the layout views and updates their dimensions as the workspace changes. */

import { Component, DestroyRef, ElementRef, afterNextRender, effect, inject, input, output } from '@angular/core';
import { projectedLayoutView, type WorkspaceViewProps, type ViewKind } from '../workspace/views';
import type { BrowserLayout } from '../browser/types';
import type { LayoutView } from '../browser/layoutViews';

@Component({
  selector: 'ui-splitview, ui-gridview, ui-paneview',
  standalone: true,
  template: '<ng-content />',
  styles: [':host{display:block;height:100%}'],
})
export class DockLayoutView {
  readonly panes = input.required<WorkspaceViewProps['panes']>();
  readonly region = input<WorkspaceViewProps['region']>();
  readonly direction = input<WorkspaceViewProps['direction']>();
  readonly options = input<WorkspaceViewProps['options']>();
  readonly layout = input<BrowserLayout>();
  readonly ready = output<LayoutView>();
  readonly layoutChange = output<BrowserLayout>();
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let controller: ReturnType<typeof projectedLayoutView> | undefined;
    const update = () => {
      const props = {
        panes: this.panes(),
        region: this.region(),
        direction: this.direction(),
        options: this.options(),
        layout: this.layout(),
        onReady: (view: LayoutView) => this.ready.emit(view),
        onLayoutChange: (layout: BrowserLayout) => this.layoutChange.emit(layout),
      };
      controller?.update(props);
    };
    afterNextRender(() => {
      controller = projectedLayoutView(host, host.localName.slice('ui-'.length, -'view'.length) as ViewKind);
      update();
    });
    effect(update);
    inject(DestroyRef).onDestroy(() => controller?.dispose());
  }
}
export { DockLayoutView as Splitview, DockLayoutView as Gridview, DockLayoutView as Paneview };
