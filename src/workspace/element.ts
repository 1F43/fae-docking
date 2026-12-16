/** Provides dock workspace, fixed bars, and bar types for element. */

import type { BrowserDock, DockWorkspaceOptions, DockFixedBar, DockPanelOptions } from '../browser/types';
import { mountComponentWorkspace } from './projection';
export { defineSplitter, type SplitterElement } from './splitterElement';

export interface DockWorkspaceElement extends HTMLElement {
  readonly api?: BrowserDock;
  options?: DockWorkspaceOptions;
  fixedBars?: readonly DockFixedBar[];
  initialPanels?: readonly DockPanelOptions[];
}

export function defineDockWorkspace(tagName = 'ui-workspace') {
  if (customElements.get(tagName)) return;
  customElements.define(
    tagName,
    class extends HTMLElement implements DockWorkspaceElement {
      options?: DockWorkspaceOptions;
      fixedBars?: readonly DockFixedBar[];
      initialPanels?: readonly DockPanelOptions[];
      private clearPanels = () => {};
      private workspace?: ReturnType<typeof mountComponentWorkspace>;
      get api() {
        return this.workspace?.dock;
      }

      connectedCallback() {
        queueMicrotask(() => {
          if (!this.isConnected || this.workspace) return;
          const content = new Map<string, HTMLTemplateElement>();
          for (const child of Array.from(this.children)) {
            if (!(child instanceof HTMLTemplateElement) || !child.hasAttribute('data-panel')) continue;
            const id = child.dataset.panel!;
            if (!id || content.has(id)) throw new Error('Each child panel needs a unique data-panel name');
            content.set(id, child);
          }
          const fixedBars = this.fixedBars ?? this.options?.fixedBars;
          const barTypes = new Set(fixedBars?.map((bar) => bar.component));
          const initialPanels =
            this.initialPanels ?? this.options?.initialPanels ??
            Array.from(content)
              .filter(([name]) => !barTypes.has(name))
              .map(([id, child]) => ({
                id,
                title: child.getAttribute('data-title') ?? id,
              }));
          const headers = new Map(
            Array.from(
              this.querySelectorAll<HTMLTemplateElement>(':scope > template[data-panel-header]'),
              (t) => [t.dataset.panelHeader!, t],
            ),
          );
          const views = new Map<string, HTMLElement>();
          this.clearPanels = () => {
            for (const view of views.values()) view.remove();
            views.clear();
          };
          this.workspace = mountComponentWorkspace(
            this,
            [...content.keys()],
            { ...this.options, styleNonce: this.options?.styleNonce ?? this.nonce, initialPanels: this.options?.layout ? undefined : initialPanels, fixedBars },
            (entries) => {
              const slots = new Set(entries.flatMap((entry) => [entry.slot, entry.headerSlot]));
              for (const [slot, view] of views)
                if (!slots.has(slot)) {
                  view.remove();
                  views.delete(slot);
                }
              for (const entry of entries) {
                if (views.has(entry.slot)) continue;
                const view = this.ownerDocument.createElement('div');
                view.className = 'ui-workspace-panel';
                view.slot = entry.slot;
                const body = this.ownerDocument.createElement('div');
                body.style.height = '100%';
                body.append(this.ownerDocument.importNode(content.get(entry.component)!.content, true));
                view.append(body);
                views.set(entry.slot, view);
                this.append(view);
                const header = headers.get(entry.component);
                if (header) {
                  const control = this.ownerDocument.createElement('span');
                  control.slot = entry.headerSlot;
                  const tools = this.ownerDocument.createElement('span');
                  tools.style.display = 'contents';
                  tools.append(this.ownerDocument.importNode(header.content, true));
                  control.append(tools);
                  views.set(entry.headerSlot, control);
                  this.append(control);
                }
              }
            },
            [...headers.keys()],
            true,
          );
          this.dispatchEvent(new CustomEvent('ready', { detail: this.workspace.dock }));
        });
      }
      disconnectedCallback() {
        queueMicrotask(() => {
          if (this.isConnected) return;
          this.workspace?.dispose();
          this.clearPanels();
          this.workspace = undefined;
        });
      }
    },
  );
}

if (typeof customElements !== 'undefined') defineDockWorkspace();
