/** Mounts a React workspace fixture for browser tests of panel and layout interactions. */

import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { adoptFixedBarPanels, createDockColumn, createDockLeaf } from '@fae-suite/docking';
import {
  DockWorkspace, usePanelCloseGuard, usePanelContextMenuItems,
  usePanelHeaderControls, usePanelTitle, usePanelVisibility,
} from '@fae-suite/docking/react';

const log = window.log = { changes: [], blocked: [], closed: [], mounts: {}, unmounts: {}, size: 0 };
const controls = window.controls = {};
function Editor({ panelId }) {
  const visible = usePanelVisibility();
  const [dirty, setDirty] = useState(panelId === 'orders:1');
  const [live, setLive] = useState(false);
  usePanelCloseGuard(panelId, dirty ? 'Unsaved order' : null);
  usePanelTitle(panelId, 'Editor ' + panelId);
  usePanelHeaderControls(panelId, <input aria-label={'Market ' + panelId} defaultValue="ES" />);
  usePanelContextMenuItems(panelId, [
    { label: 'Live prices', checked: live, action: () => setLive(!live) },
  ]);
  useEffect(() => {
    log.mounts[panelId] = (log.mounts[panelId] ?? 0) + 1;
    controls[panelId] = { setDirty };
    return () => { log.unmounts[panelId] = (log.unmounts[panelId] ?? 0) + 1; };
  }, [panelId]);
  return <textarea aria-label={panelId} data-visible={visible} data-live={live} />;
}
function Ribbon() {
  const visible = usePanelVisibility();
  return <input aria-label="Ribbon market" data-visible={visible} defaultValue="ES" />;
}
const components = { orders: Editor, ribbon: Ribbon };
const fixedBars = [{ id: 'ribbon', component: 'ribbon', edge: 'top', height: 64,
  collapsible: true, collapsedHeight: 24, persist: true }];
const initial = adoptFixedBarPanels(createDockColumn(0.1, createDockLeaf('ribbon'),
  createDockLeaf(['orders:1','orders:2'], 'orders:1', {tabMarketSelections: {'orders:1': {symbol:'ES'}}})), ['ribbon']);
function App() {
  const [layout, setLayout] = useState(initial);
  const [visible, setVisible] = useState(true);
  Object.assign(controls, { setLayout, setVisible });
  return <DockWorkspace layout={layout} components={components} fixedBars={fixedBars} visible={visible}
    resolveComponent={id => id.split(':')[0]}
    appearance={{showClose:true, showAddButton:true}}
    emptyState={<button onClick={() => dock.addPanel({id:'orders:3', component:'orders'})}>Choose a panel</button>}
    onCloseBlocked={event => log.blocked.push(event)} onPanelClosed={id => log.closed.push(id)}
    onLayoutChange={next => { log.changes.push(next); setLayout(next); }}
    onLayoutSizeChanged={() => log.size++}
    contextMenu={(context, items) => {
      const {panelId, location, anchor} = context;
      log.anchor = {panelId, location, x: anchor.x, y: anchor.y, connected: anchor.element.isConnected};
      if (location === 'bar') return items;
      return [{type:'heading', id:'section', label:'Editor actions'}, ...items,
        {type:'separator', id:'line'}, {id:'locked', label:'Unavailable', disabled:true, run() {} }];
    }}
    onAddTab={(id, api, anchor) => { log.picker = [id, anchor.element.getAttribute('aria-label'), anchor.y]; }}
    onReady={api => { window.dock = api; }}
  />;
}
createRoot(document.querySelector('main')).render(<App />);
