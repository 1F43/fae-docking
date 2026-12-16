/** Defines on ready for render fixture. */

import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { DockWorkspace } from '@fae-suite/docking/react';
import { createDockColumn, createDockLeaf, createDockRow } from '@fae-suite/docking';

function tree(count, tabs, offset = 0, depth = 0) {
  if (count === 1) return createDockLeaf(Array.from({ length: tabs }, (_, i) => `panel-${offset}-${i}`));
  const half = Math.floor(count / 2);
  return (depth % 2 ? createDockColumn : createDockRow)(half / count,
    tree(half, tabs, offset, depth + 1), tree(count - half, tabs, offset + half, depth + 1));
}

window.inspectRenders = async ({ groups, tabs = 2, constrained = false, lazyMount = false }) => {
  const counters = { renders: 0, headers: 0, mounts: 0, releases: 0, minimumLookups: 0 };
  const operations = {};
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const host = document.body.appendChild(document.createElement('main'));
  host.style.height = '90vh';
  const root = createRoot(host);
  let dock;
  function Panel({ panelId }) {
    counters.renders++;
    useEffect(() => { counters.mounts++; return () => { counters.releases++; }; }, []);
    return <span>{panelId}</span>;
  }
  function Header() { counters.headers++; return <span>Tools</span>; }
  const components = { panel: Panel }, headers = { panel: Header };
  const layout = tree(groups, tabs);
  const props = { components, headers, layout, appearance: { lazyMount }, resolveComponent: () => 'panel',
    onReady: api => { dock = api; }, panelOptions: constrained ? () => {
      counters.minimumLookups++; return { minimumWidth: 120, minimumHeight: 80 };
    } : undefined };
  async function measure(name, run) {
    const before = { ...counters };
    run();
    await settle();
    operations[name] = Object.fromEntries(Object.keys(before).map(key => [key, counters[key] - before[key]]));
  }
  await measure('mount', () => root.render(<DockWorkspace {...props} />));
  await measure('parentRender', () => root.render(<DockWorkspace {...props} />));
  await measure('select', () => dock.activate('panel-0-1'));
  await measure('selectAgain', () => dock.activate('panel-0-1'));
  await measure('rename', () => dock.rename('panel-0-1', 'Updated'));
  await measure('fold', () => dock.fold('panel-0-1', true));
  await measure('destroy', () => root.unmount());
  host.remove();
  return { groups, tabs, constrained, lazyMount, operations, counters };
};
