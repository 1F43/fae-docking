/** Provides anchor for panel outlet. */

import {
  afterEveryRender,
  Directive,
  effect,
  inject,
  input,
  ViewContainerRef,
  type ComponentRef,
  type Injector,
  type Type,
} from '@angular/core';

@Directive({ selector: '[dockPanelOutlet]', standalone: true })
export class PanelOutlet {
  readonly dockPanelOutlet = input<Type<unknown>>();
  readonly panelInjector = input.required<Injector>();
  readonly errorLabel = input.required<string>();
  private readonly container = inject(ViewContainerRef);
  private view?: ComponentRef<unknown>;
  private fallback?: HTMLElement;

  constructor() {
    const fail = () => {
      this.view = undefined;
      this.container.clear();
      const anchor = this.container.element.nativeElement as Node;
      this.fallback = anchor.ownerDocument!.createElement('span');
      this.fallback.setAttribute('role', 'alert');
      this.fallback.textContent = this.errorLabel();
      anchor.parentNode?.insertBefore(this.fallback, anchor);
    };
    effect((cleanup) => {
      const component = this.dockPanelOutlet(),
        injector = this.panelInjector();
      try {
        if (!component) fail();
        else {
          this.view = this.container.createComponent(component, { injector });
          this.view.changeDetectorRef.detach();
          this.view.changeDetectorRef.detectChanges();
        }
      } catch {
        fail();
      }
      cleanup(() => {
        this.view = undefined;
        this.container.clear();
        this.fallback?.remove();
      });
    });
    afterEveryRender(() => {
      try {
        this.view?.changeDetectorRef.detectChanges();
      } catch {
        fail();
      }
    });
  }
}
