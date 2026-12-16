/** Mounts the layout views and updates their dimensions as the workspace changes. */

import { defineComponent, h, onBeforeUnmount, onMounted, ref, watchEffect, type PropType } from 'vue';
import { projectedLayoutView, type ViewKind, type WorkspaceViewProps } from '../workspace/views';
function layoutComponent(kind: ViewKind) {
  return defineComponent({
    props: {
      panes: { type: Array as PropType<WorkspaceViewProps['panes']>, required: true },
      region: [Object, String] as PropType<WorkspaceViewProps['region']>,
      options: Object as PropType<WorkspaceViewProps['options']>,
      direction: String as PropType<WorkspaceViewProps['direction']>,
      layout: Object as PropType<WorkspaceViewProps['layout']>,
    },
    emits: ['ready', 'layoutChange'],
    setup(props, { slots, emit }) {
      const host = ref<HTMLElement>();
      let controller: ReturnType<typeof projectedLayoutView>, stop: (() => void) | undefined;
      onMounted(() => {
        controller = projectedLayoutView(host.value!, kind);
        stop = watchEffect(() =>
          controller.update({
            ...props,
            onReady: (v) => emit('ready', v),
            onLayoutChange: (l) => emit('layoutChange', l),
          }),
        );
      });
      onBeforeUnmount(() => {
        stop?.();
        controller?.dispose();
      });
      return () => h('div', { ref: host, style: { height: '100%' } }, slots.default?.());
    },
  });
}
export const Splitview = layoutComponent('split'),
  Gridview = layoutComponent('grid'),
  Paneview = layoutComponent('pane');
