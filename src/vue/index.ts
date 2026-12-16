/** Re-exports menu defaults, projection, and panel context through a single module for consumers. */

import { forwardingMenu } from '../browser/menuDefaults';
import {
  defineComponent,
  computed,
  provide,
  h,
  onBeforeUnmount,
  onMounted,
  onErrorCaptured,
  ref,
  shallowRef,
  watch,
  type Component,
  type PropType,
} from 'vue';
import {
  defaultDockAppearance,
  type BrowserDock,
  type DockPanelHandle,
  type BrowserLayout,
  type DockAppearance,
  type DockWorkspaceOptions,
  type DockPanelOptions,
  type DockFixedBar,
} from '../browser/types';
import { mountedComponentTypes, mountComponentWorkspace, type MountedPanel } from '../workspace/projection';

import { dockPanelKey } from './panelContext';
export { dockPanelKey, useDockPanel } from './panelContext';
export { DockPanelDialog } from './dialog';
const PanelProvider = defineComponent({
  props: { panel: { type: Object as PropType<DockPanelHandle>, required: true } },
  setup(props, { slots }) {
    provide(dockPanelKey, props.panel);
    const failed = ref(false);
    onErrorCaptured(() => { failed.value = true; return false; });
    return () => failed.value ? h('span', { role: 'alert' }, props.panel.translate('Unavailable')) : slots.default?.();
  },
});

export const DockWorkspace = defineComponent({
  name: 'DockWorkspace',
  props: {
    closeBehavior: String as PropType<DockWorkspaceOptions['closeBehavior']>,
    emptyState: [Object, Function] as PropType<Component>,
    visible: { type: Boolean, default: true },
    missingComponent: String as PropType<DockWorkspaceOptions['missingComponent']>,
    styleNonce: String,
    keyboardShortcuts: { type: Boolean, default: true },
    components: { type: Object as PropType<Readonly<Record<string, Component>>>, required: true },
    headers: Object as PropType<Readonly<Record<string, Component>>>,
    resolveComponent: Function as PropType<DockWorkspaceOptions['resolveComponent']>,
    panelOptions: Function as PropType<DockWorkspaceOptions['panelOptions']>,
    closeBlockedReason: Function as PropType<DockWorkspaceOptions['closeBlockedReason']>,
    onCloseBlocked: Function as PropType<DockWorkspaceOptions['onCloseBlocked']>,
    onPanelClosed: Function as PropType<DockWorkspaceOptions['onPanelClosed']>,
    onLayoutSizeChanged: Function as PropType<DockWorkspaceOptions['onLayoutSizeChanged']>,
    mountEmpty: Function as PropType<DockWorkspaceOptions['mountEmpty']>,
    localeScope: Object as PropType<DockWorkspaceOptions['localeScope']>,
    groupActions: Function as PropType<DockWorkspaceOptions['groupActions']>,
    canDrop: Function as PropType<DockWorkspaceOptions['canDrop']>,
    locale: String,
    messages: Object as PropType<DockWorkspaceOptions['messages']>,
    canPopoutPanel: Function as PropType<DockWorkspaceOptions['canPopoutPanel']>,
    contextMenu: Function as PropType<DockWorkspaceOptions['contextMenu']>,
    onAddTab: Function as PropType<DockWorkspaceOptions['onAddTab']>,
    fixedBars: Array as PropType<readonly DockFixedBar[]>,
    initialPanels: Array as PropType<readonly DockPanelOptions[]>,
    layout: Object as PropType<BrowserLayout>,
    appearance: Object as PropType<Partial<DockAppearance>>,
  },
  emits: { ready: (_dock: BrowserDock) => true, layoutChange: (_layout: BrowserLayout) => true },
  setup(props, { emit, slots }) {
    const host = ref<HTMLElement>();
    const mounted = shallowRef<readonly MountedPanel[]>([]);
    const resolveTypes = mountedComponentTypes<Component>();
    const types = computed(() => resolveTypes(mounted.value, props.components));
    let workspace: ReturnType<typeof mountComponentWorkspace> | undefined;
    onMounted(() => {
      workspace = mountComponentWorkspace(
        host.value!,
        Object.keys(props.components),
        {
          closeBehavior: props.closeBehavior,
          missingComponent: props.missingComponent,
          styleNonce: props.styleNonce,
          keyboardShortcuts: props.keyboardShortcuts,
          resolveComponent: id => props.resolveComponent?.(id) ?? id,
          panelOptions: (id, component) => props.panelOptions?.(id, component),
          closeBlockedReason: id => props.closeBlockedReason?.(id),
          onCloseBlocked: result => props.onCloseBlocked?.(result),
          onPanelClosed: id => props.onPanelClosed?.(id),
          onLayoutSizeChanged: () => props.onLayoutSizeChanged?.(),
          mountEmpty: props.emptyState || slots.empty ? target => {
            const slot = target.ownerDocument.createElement('slot');
            slot.name = 'workspace-empty';
            target.append(slot);
          } : props.mountEmpty,
          localeScope: props.localeScope,
          groupActions: (group, api) => props.groupActions?.(group, api),
          canDrop: (id, target, group) => props.canDrop?.(id, target, group) ?? true,
          locale: props.locale,
          canPopoutPanel: (id, component) => props.canPopoutPanel?.(id, component) ?? true,
          messages: props.messages,
          contextMenu: forwardingMenu((context, items) => props.contextMenu?.(context, items) ?? items,
            () => !props.contextMenu),
          onAddTab: (id, api, anchor) => props.onAddTab ? props.onAddTab(id, api, anchor) : api.addTab(id),
          fixedBars: props.fixedBars,
          layout: props.layout,
          initialPanels: props.initialPanels,
          appearance: props.appearance,
          onLayoutChange: (layout) => emit('layoutChange', layout),
        },
        (entries) => {
          mounted.value = entries;
        },
        Object.keys(props.headers ?? {}),
        true,
      );
      emit('ready', workspace.dock);
    });
    watch(
      () => props.appearance,
      (value) => workspace?.dock.setOptions({ ...defaultDockAppearance, ...value }),
      { deep: true },
    );
    watch(
      () => [props.locale, props.messages],
      () => workspace?.dock.setLocale(props.localeScope?.locale ?? props.locale, props.messages),
    );
    watch(() => [Object.keys(props.components), Object.keys(props.headers ?? {})], ([names, headers]) => workspace?.register(names, headers), { flush: 'sync' });
    watch(() => props.layout, layout => {
      if (layout && layout !== workspace?.dock.layout) workspace?.dock.syncLayout(layout);
    });
    watch(() => [props.panelOptions, props.groupActions], () => workspace?.dock.refreshPanels());
    onBeforeUnmount(() => workspace?.dispose());
    return () =>
      h(
        'div',
        { ref: host, style: { height: '100%', display: props.visible ? undefined : 'none' } },
        [...(props.emptyState || slots.empty ? [h('div', { slot: 'workspace-empty' }, slots.empty?.() ?? (props.emptyState && h(props.emptyState)))] : []),
        ...mounted.value.flatMap((entry) => [
          ...(props.headers?.[entry.component]
            ? [
                h('span', { key: entry.headerSlot, slot: entry.headerSlot }, [
                  h('span', [h(PanelProvider, { panel: entry.panel }, () => h(props.headers![entry.component], { panelId: entry.id }))]),
                ]),
              ]
            : []),
          h('div', { class: 'ui-workspace-panel', key: entry.slot, slot: entry.slot }, [
            h('div', { style: { height: '100%' } }, [h(PanelProvider, { panel: entry.panel }, () => h(types.value.get(entry.component)!, { panelId: entry.id }))]),
          ]),
        ])],
      );
  },
});

export { Splitview, Gridview, Paneview } from './layoutViews';
export type { WorkspaceViewProps } from '../workspace/views';

export type { BrowserDock, BrowserLayout, DockAppearance, DockPanelHandle, DockPanelContribution, DockWorkspaceOptions, DockTabGroup } from '../browser/types';

export { Splitter } from './Splitter';
