/** Renders dock workspace in React and forwards ready and close blocked events to the caller. */

import { forwardingMenu } from '../browser/menuDefaults';
import { PanelInstanceProvider, usePanelInstanceRegistry } from './PanelInstanceContext';
import { PanelCloseGuardProvider, usePanelCloseGuardRegistry } from './PanelCloseGuardContext';
import { PanelBoundary } from './PanelBoundary';
import { WorkspacePanel, type WorkspaceComponentProps } from './WorkspacePanel';
import type { DockMenuItem } from '../browser/types';
import { useDockLocale } from './LocaleProvider';
import { dockMessages, type DockText } from '../localization';
import React, { useMemo, useLayoutEffect, useRef, useState } from 'react';
import { defaultDockAppearance, type BrowserDock, type DockWorkspaceOptions } from '../browser/types';
import { mountedComponentTypes, mountComponentWorkspace, type MountedPanel } from '../workspace/projection';

export interface DockWorkspaceProps extends DockWorkspaceOptions {
  includePanelMenuItems?: boolean;
  panelProvider?: React.ComponentType<React.PropsWithChildren<{ panelId: string }>>;
  visible?: boolean;
  emptyState?: React.ReactNode;
  components: Readonly<Record<string, React.ComponentType<WorkspaceComponentProps>>>;
  headers?: Readonly<Record<string, React.ComponentType<WorkspaceComponentProps>>>;
  onReady?(dock: BrowserDock): void;
  className?: string;
  style?: React.CSSProperties;
}

type PanelAction = { label: string; action(): void; checked?: boolean; disabled?: boolean; danger?: boolean };

function contributedItems(entries: readonly unknown[]): DockMenuItem[] {
  const items: DockMenuItem[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    if ('id' in entry && typeof entry.id === 'string' &&
        (('type' in entry && (entry.type === 'separator' || (entry.type === 'heading' && 'label' in entry))) ||
         ('type' in entry && entry.type === 'submenu' && 'items' in entry && Array.isArray(entry.items)) ||
         ('run' in entry && typeof entry.run === 'function' && 'label' in entry))) items.push(entry as DockMenuItem);
    else if ('separator' in entry && entry.separator === true) items.push({ type: 'separator', id: 'panel-' + items.length });
    else if ('header' in entry && entry.header === true && 'label' in entry && typeof entry.label === 'string')
      items.push({ type: 'heading', id: 'panel-' + items.length, label: entry.label });
    else if ('action' in entry && typeof entry.action === 'function' && 'label' in entry && typeof entry.label === 'string') {
      const item = entry as PanelAction;
      items.push({ id: 'panel-' + items.length, label: item.label, run: item.action,
        checked: item.checked, disabled: item.disabled, destructive: item.danger });
    }
  }
  return items;
}

export function DockWorkspace(props: DockWorkspaceProps) {
  return <PanelCloseGuardProvider><PanelInstanceProvider>
    <Workspace {...props} />
  </PanelInstanceProvider></PanelCloseGuardProvider>;
}

function Workspace(props: DockWorkspaceProps) {
  const store = usePanelInstanceRegistry();
  const guards = usePanelCloseGuardRegistry();
  const lastLayout = useRef(props.layout);
  const host = useRef<HTMLDivElement>(null);
  const provider = useDockLocale();
  const locale = props.localeScope?.locale ?? props.locale ?? provider.locale;
  const messages = useMemo(() => {
    if (props.locale || props.localeScope) return props.messages;
    const inherited = Object.fromEntries(
      (Object.keys(provider.text) as (keyof DockText)[]).map((key) => [
        dockMessages.en[key],
        provider.text[key],
      ]),
    );
    return { ...inherited, ...props.messages };
  }, [props.locale, props.localeScope, props.messages, provider.text]);
  const latest = useRef({ ...props, locale, messages });
  latest.current = { ...props, locale, messages };
  const dock = useRef<BrowserDock | null>(null);
  const registration = useRef<ReturnType<typeof mountComponentWorkspace> | null>(null);
  const [mounted, setMounted] = useState<readonly MountedPanel[]>([]);
  const [resolveTypes] = useState(() => mountedComponentTypes<React.ComponentType<WorkspaceComponentProps>>());
  const types = useMemo(() => resolveTypes(mounted, props.components), [resolveTypes, mounted, props.components]);
  useLayoutEffect(() => {
    const options = latest.current;
    const workspace = mountComponentWorkspace(
      host.current!,
      Object.keys(options.components),
      {
        ...options,
        resolveComponent: id => latest.current.resolveComponent?.(id) ?? id,
        groupActions: (group, api) => latest.current.groupActions?.(group, api),
        canDrop: (id, target, group) => latest.current.canDrop?.(id, target, group) ?? true,
        canPopoutPanel: (id, component) => latest.current.canPopoutPanel?.(id, component) ?? true,
        closeBlockedReason: id => guards.getBlockedReason(id) ?? latest.current.closeBlockedReason?.(id),
        onCloseBlocked: result => latest.current.onCloseBlocked?.(result),
        onPanelClosed: id => latest.current.onPanelClosed?.(id),
        onLayoutSizeChanged: () => latest.current.onLayoutSizeChanged?.(),
        onAddTab: (id, api, anchor) => latest.current.onAddTab ? latest.current.onAddTab(id, api, anchor) : api.addTab(id),
        mountEmpty: options.emptyState != null ? target => {
          const slot = target.ownerDocument.createElement('slot');
          slot.name = 'workspace-empty';
          target.append(slot);
        } : options.mountEmpty,
        panelOptions: (id, component) => {
          const definition = latest.current.panelOptions?.(id, component);
          const title = store.get(id).title;
          return title ? { ...definition, title } : definition;
        },
        contextMenu: forwardingMenu((context, defaults) => {
          const extra = latest.current.includePanelMenuItems === false ? [] : contributedItems(store.get(context.panelId).contextMenuItems);
          const items = extra.length ? [...extra, ...defaults] : defaults;
          return latest.current.contextMenu?.(context, items) ?? items;
        }, () => !latest.current.contextMenu),
        onLayoutChange: (layout) => latest.current.onLayoutChange?.(layout),
      },
      setMounted,
      Object.keys(options.components),
      true,
    );
    registration.current = workspace;
    dock.current = workspace.dock;
    options.onReady?.(workspace.dock);
    return () => {
      registration.current = null;
      dock.current = null;
      workspace.dispose();
    };
  }, []);
  useLayoutEffect(() => {
    const names = Object.keys(props.components);
    registration.current?.register(names, names);
  }, [props.components]);
  useLayoutEffect(() => {
    dock.current?.setOptions({ ...defaultDockAppearance, ...props.appearance });
  }, [props.appearance]);
  useLayoutEffect(() => {
    dock.current?.setLocale(locale, messages);
  }, [locale, messages]);
  useLayoutEffect(() => {
    if (props.layout !== lastLayout.current) {
      lastLayout.current = props.layout;
      if (props.layout && props.layout !== dock.current?.layout) dock.current?.syncLayout(props.layout);
    }
  }, [props.layout]);
  useLayoutEffect(() => { dock.current?.refreshPanels(); }, [props.panelOptions, props.groupActions]);
  return (
    <div ref={host} className={props.className} style={{ height: '100%', ...props.style, ...(props.visible === false && { display: 'none' }) }}>
      {props.emptyState != null && <div slot="workspace-empty">{props.emptyState}</div>}
      {mounted.map(entry => (
        <PanelBoundary key={entry.slot} fallback={dock.current?.translate('Unavailable') ?? 'Unavailable'}><WorkspacePanel entry={entry} Panel={types.get(entry.component)!}
          Header={props.headers?.[entry.component]} Provider={props.panelProvider} visible={props.visible !== false} dock={dock} /></PanelBoundary>
      ))}
    </div>
  );
}
