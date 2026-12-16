/** Mounts the dock panel dialog as a Vue component. */

import { defineComponent, h, inject, onBeforeUnmount, onMounted, ref, watch, type PropType } from 'vue';
import { placePanelDialog } from '../workspace/dialog';
import { dockPanelKey } from './panelContext';

export const DockPanelDialog = defineComponent({
  name: 'DockPanelDialog',
  props: {
    title: { type: String, required: true },
    ownerDocument: Object as PropType<Document>,
    className: { type: String, default: 'dock-dialog' },
    overlayClassName: { type: String, default: 'dock-dialog-overlay' },
    contentClassName: { type: String, default: 'dock-dialog-content' },
  },
  emits: ['close'],
  setup(props, { slots, emit }) {
    const panel = inject(dockPanelKey, null);
    const home = ref<HTMLElement>(),
      overlay = ref<HTMLElement>();
    let detach: (() => void) | undefined;
    const close = () => emit('close');
    const place = () => {
      detach?.();
      detach = placePanelDialog(home.value!, overlay.value!, props.ownerDocument, close);
    };
    onMounted(place);
    watch(() => props.ownerDocument, place);
    onBeforeUnmount(() => detach?.());
    return () =>
      h('div', { ref: home, style: { display: 'contents' } }, [
        h(
          'div',
          {
            ref: overlay,
            class: props.overlayClassName,
            onPointerdown: (e: Event) => {
              if (e.target === e.currentTarget) close();
            },
          },
          [
            h(
              'div',
              { role: 'dialog', 'aria-label': props.title, 'aria-modal': true, tabindex: -1, class: props.className },
              [
                slots.header?.() ??
                  h('div', { class: 'dock-dialog-header' }, [
                    h('span', props.title),
                    h('button', { type: 'button', 'aria-label': panel?.translate('Dock panel') ?? 'Dock panel', onClick: close }, panel?.translate('Dock') ?? 'Dock'),
                  ]),
                h('div', { class: props.contentClassName }, slots.default?.()),
              ],
            ),
          ],
        ),
      ]);
  },
});
