/** Defines panels, changed nodes, and missing target changed nodes for tree. */

import * as current from '../dist/index.js';
import { PanelInstanceStore } from '../dist/react/index.js';

function make(api, ids) {
  return ids.length === 1
    ? api.createDockLeaf(ids[0])
    : api.createDockRow(0.5, make(api, ids.slice(0, ids.length / 2)), make(api, ids.slice(ids.length / 2)));
}
function changes(a, b) {
  if (a === b) return 0;
  return (
    1 + (a.type === 'split' && b.type === 'split' ? changes(a.first, b.first) + changes(a.second, b.second) : 0)
  );
}
function time(fn) {
  for (let i = 0; i < 100; i++) fn();
  const samples = [];
  for (let s = 0; s < 9; s++) {
    const start = performance.now();
    for (let i = 0; i < 1000; i++) fn();
    samples.push((performance.now() - start) / 1000);
  }
  return samples.sort((a, b) => a - b)[4];
}
const tree = [32, 128, 512].map((count) => {
  const ids = Array.from({ length: count }, (_, i) => 'panel-' + i);
  const layout = make(current, ids);
  return {
    panels: count,
    changedNodes: changes(layout, current.addDockTab(layout, ids[0], 'new')),
    missingTargetChangedNodes: changes(layout, current.addDockTab(layout, 'missing', 'new')),
    medianEditMs: time(() => current.addDockTab(layout, ids[0], 'new')),
  };
});
const store = new PanelInstanceStore();
let notifications = 0;
const releases = Array.from({ length: 100 }, (_, i) => store.subscribe(String(i), () => notifications++));
for (let i = 0; i < 100; i++) store.registerTitle(String(i), `Panel ${i}`);
notifications = 0;
const start = performance.now();
for (let i = 0; i < 10000; i++) store.registerTitle('50', String(i));
const registry = { panels: 100, titleUpdates: 10000, notifications, elapsedMs: performance.now() - start };
store.retain([]);
releases.forEach((fn) => fn());
registry.afterClose = store.getDiagnostics();
console.log(
  JSON.stringify(
    {
      date: new Date().toISOString(),
      node: process.version,
      methodology:
        'Synthetic balanced tree, 100 warmup operations, median of 9 batches of 1000 edits; CPU only. Registry notification counts, not browser FPS or heap-leak proof.',
      tree,
      registry,
    },
    null,
    2,
  ),
);
