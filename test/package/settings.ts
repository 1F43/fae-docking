/** Supplies panels, ready, and splitter for tests that share this fixture. */

import type { BrowserDock, DockPanelOptions, StandaloneSplitterOptions } from '@fae-suite/docking';

export const panels: DockPanelOptions[] = [
  { id: 'Editor' }, { id: 'Outline', position: { referencePanel: 'Editor', direction: 'center' } },
];
export function ready(dock: BrowserDock) { Object.assign(window, { dock }); }
export function splitter(direction: StandaloneSplitterOptions['direction']): StandaloneSplitterOptions {
  return { direction, label: 'Preview separator', ratio: 0.5, getContainerSize: () => 200,
    onPixelDelta: delta => { document.body.dataset.delta = String(Math.round(delta)); } };
}
