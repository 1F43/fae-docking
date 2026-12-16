/** Mounts the shared workspace scenario through React for adapter contract checks. */

import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DockWorkspace, DockPanelDialog, Splitview, Gridview, Paneview } from '@fae-suite/docking/react';
import { fail, sizes, resolvers, initialPanels, panelOptions, panes, region, ready } from './contract-shared.mjs';

const view =
  (name) =>
  ({ panelId }) => <input data-view={name} data-id={panelId} onClick={() => window.inputClicks++} />;
const A = view('A'),
  B = view('B');
function Settings() {
  const [open, set] = useState(false);
  return (
    <>
      <button onClick={() => set(true)}>Edit settings</button>
      {open && (
        <DockPanelDialog title="Settings" onClose={() => set(false)}>
          <input aria-label="Setting" />
        </DockPanelDialog>
      )}
    </>
  );
}
const maps = [
  { A, B, Broken: fail, BadHeader: A, Settings },
  { A, Broken: fail, BadHeader: A, Settings },
];
function App() {
  const [revision, change] = useState(0);
  const [map, remove] = useState(0);
  window.change = () => change(1);
  window.removeB = () => remove(1);
  const View = { split: Splitview, grid: Gridview, pane: Paneview }[window.standalone];
  if (View)
    return (
      <View panes={panes} region={region} onReady={ready}>
        {panes.map(({ id }) => (
          <input key={id} slot={id} data-view-id={id} />
        ))}
      </View>
    );
  return (
    <DockWorkspace
      components={maps[map]}
      headers={{ BadHeader: fail }}
      initialPanels={initialPanels}
      panelOptions={panelOptions}
      resolveComponent={resolvers[revision]}
      onLayoutSizeChanged={sizes[revision]}
      onReady={ready}
    />
  );
}
createRoot(document.querySelector('main')).render(<App />);
