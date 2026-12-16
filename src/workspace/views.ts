/** Provides view kind, workspace view props, and projected layout view for views. */

import {
  createGridview,
  createPaneview,
  createSplitview,
  type GridRegion,
  type LayoutPane,
  type LayoutView,
  type LayoutViewOptions,
} from '../browser/layoutViews';
import type { BrowserLayout } from '../browser/types';
import type { DockSplitDirection } from '../DockTree';
import css from '../browser/browser.css?inline';

export type ViewKind = 'split' | 'grid' | 'pane';
export interface WorkspaceViewProps {
  panes: readonly (Omit<LayoutPane, 'mount'> & { expanded?: boolean })[];
  region?: GridRegion;
  direction?: DockSplitDirection;
  options?: LayoutViewOptions;
  layout?: BrowserLayout;
  onReady?(view: LayoutView): void;
  onLayoutChange?(layout: BrowserLayout): void;
}

export function projectedLayoutView(host: HTMLElement, kind: ViewKind) {
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  const sheet = host.ownerDocument.createElement('style');
  sheet.textContent = css + '\n:host,.surface{display:block;height:100%;min-height:0}';
  const surface = host.ownerDocument.createElement('div');
  surface.className = 'surface';
  shadow.replaceChildren(sheet, surface);
  let signature: string, view: LayoutView | undefined, latest: WorkspaceViewProps;
  let applying = false;
  return {
    update(props: WorkspaceViewProps) {
      latest = props;
      const key = JSON.stringify([props.panes, props.region, props.direction, props.options]);
      let created = false;
      if (signature !== key || !view) {
        created = true;
        const panes = props.panes.map((pane) => ({
          ...pane,
          mount(target: HTMLElement) {
            const slot = host.ownerDocument.createElement('slot');
            slot.name = pane.id;
            target.append(slot);
          },
        }));
        if (kind === 'grid' && !props.region) throw new Error('Gridview requires a region');
        view?.dispose();
        view =
          kind === 'grid'
            ? createGridview(surface, panes, props.region!, props.options)
            : kind === 'pane'
              ? createPaneview(surface, panes, props.options)
              : createSplitview(surface, panes, { ...props.options, direction: props.direction });
        signature = key;
        view.onLayoutChange((layout) => {
          if (!applying) latest.onLayoutChange?.(layout);
        });
      }
      if (props.layout && props.layout !== view.layout) {
        applying = true;
        try {
          view.setLayout(props.layout);
        } finally {
          applying = false;
        }
      }
      if (created) props.onReady?.(view);
    },
    dispose() {
      view?.dispose();
      shadow.replaceChildren();
    },
  };
}
