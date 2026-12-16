/** Mounts a Vue workspace and splitter from the packed Docking package for browser checks. */

import { createApp, defineComponent, h, ref } from 'vue';
import { DockWorkspace } from '@fae-suite/docking/vue';
import { Splitter } from '@fae-suite/docking/splitter/vue';
import { panels, ready, splitter } from './settings';

const components = { Editor: () => h('input', { 'aria-label': 'Draft' }), Outline: () => h('p', 'Outline') };
const app = createApp(defineComponent({ setup() {
  const horizontal = ref(false);
  return () => [
    h('button', { onClick: () => { horizontal.value = true; } }, 'Rotate'),
    h(Splitter, { options: splitter(horizontal.value ? 'horizontal' : 'vertical') }),
    h(DockWorkspace, { components, initialPanels: panels, onReady: ready }),
  ];
} }));
app.mount('main');
Object.assign(window, { unmount: () => app.unmount() });
