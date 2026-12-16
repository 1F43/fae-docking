/** Mounts the shared standalone splitter in Angular and disposes it with the host. */

import { afterRenderEffect, Component, DestroyRef, ElementRef, inject, input } from '@angular/core';
import { createSplitter, type StandaloneSplitterOptions } from '@fae-suite/core/splitter';

@Component({
  selector: 'ui-splitter',
  host: { 'data-docking-splitter': '' },
  standalone: true,
  template: '',
  styles: [':host { display: contents; }'],
})
export class Splitter {
  readonly options = input.required<StandaloneSplitterOptions>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let view: ReturnType<typeof createSplitter> | undefined;
    afterRenderEffect(() => {
      const options = this.options();
      if (view) view.update(options);
      else view = createSplitter(host, options);
    });
    inject(DestroyRef).onDestroy(() => view?.dispose());
  }
}
