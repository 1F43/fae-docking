/** Mounts the shared standalone splitter from Vue and updates it as options change. */

import { defineComponent, h, onBeforeUnmount, shallowRef, watchEffect, type PropType } from 'vue';
import { createSplitter, type StandaloneSplitterOptions } from '@fae-suite/core/splitter';

export const Splitter = defineComponent({
  name: 'Splitter',
  props: {
    options: { type: Object as PropType<StandaloneSplitterOptions>, required: true },
  },
  setup(props) {
    const host = shallowRef<HTMLElement>();
    let mountedHost: HTMLElement | undefined;
    let view: ReturnType<typeof createSplitter> | undefined;
    function dispose() {
      view?.dispose();
      view = undefined;
      mountedHost = undefined;
    }
    watchEffect(() => {
      const target = host.value;
      if (target !== mountedHost) dispose();
      if (!target) return;
      const options = { ...props.options };
      if (view) view.update(options);
      else {
        view = createSplitter(target, options);
        mountedHost = target;
      }
    }, { flush: 'post' });
    onBeforeUnmount(dispose);
    return () => h('span', { ref: host, style: { display: 'contents' } });
  },
});
