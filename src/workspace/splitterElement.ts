/** Registers a splitter custom element and connects its lifecycle to the browser control. */

import { createSplitter, type StandaloneSplitterOptions } from '@fae-suite/core/splitter';

export interface SplitterElement extends HTMLElement {
  options?: StandaloneSplitterOptions;
}

export function defineSplitter(name = 'ui-splitter', doc: Document = document) {
  const view = doc.defaultView;
  if (!view || view.customElements.get(name)) return;
  view.customElements.define(name, class extends view.HTMLElement implements SplitterElement {
    private current?: StandaloneSplitterOptions;
    private splitter?: ReturnType<typeof createSplitter>;

    get options() { return this.current; }
    set options(value: StandaloneSplitterOptions | undefined) {
      this.current = value;
      this.render();
    }

    connectedCallback() {
      this.toggleAttribute('data-splitter-host', true);
      if (Object.prototype.hasOwnProperty.call(this, 'options')) {
        const options = this.options;
        Reflect.deleteProperty(this, 'options');
        this.options = options;
      } else this.render();
    }

    disconnectedCallback() {
      this.splitter?.dispose();
      this.splitter = undefined;
    }

    private render() {
      if (!this.isConnected || !this.current) {
        this.disconnectedCallback();
        return;
      }
      if (this.splitter) this.splitter.update(this.current);
      else this.splitter = createSplitter(this, this.current);
    }
  });
}
