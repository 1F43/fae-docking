/** Mounts the shared workspace scenario through Vue for adapter contract checks. */

import { createApp, h, ref } from 'vue';
import { DockWorkspace, DockPanelDialog, Splitview, Gridview, Paneview } from '@fae-suite/docking/vue';
import { fail, sizes, resolvers, initialPanels, panelOptions, panes, region, ready } from './contract-shared.mjs';

const view =
  (name) =>
  ({ panelId }) =>
    h('input', { 'data-view': name, 'data-id': panelId, onClick: () => window.inputClicks++ });
const A = view('A'),
  B = view('B');
const Settings = {
  setup() {
    const open = ref(false);
    return () => [
      h('button', { onClick: () => (open.value = true) }, 'Edit settings'),
      open.value &&
        h(DockPanelDialog, { title: 'Settings', onClose: () => (open.value = false) }, () =>
          h('input', { 'aria-label': 'Setting' }),
        ),
    ];
  },
};
const maps = [
  { A, B, Broken: fail, BadHeader: A, Settings },
  { A, Broken: fail, BadHeader: A, Settings },
];
createApp({
  setup() {
    const revision = ref(0),
      map = ref(0);
    window.change = () => {
      revision.value = 1;
    };
    window.removeB = () => {
      map.value = 1;
    };
    const View = { split: Splitview, grid: Gridview, pane: Paneview }[window.standalone];
    if (View)
      return () =>
        h(View, { panes, region, onReady: ready }, () =>
          panes.map(({ id }) => h('input', { slot: id, 'data-view-id': id })),
        );
    return () =>
      h(DockWorkspace, {
        components: maps[map.value],
        headers: { BadHeader: fail },
        initialPanels,
        panelOptions,
        resolveComponent: resolvers[revision.value],
        onLayoutSizeChanged: sizes[revision.value],
        onReady: ready,
      });
  },
}).mount('main');
