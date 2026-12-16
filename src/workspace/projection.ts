/** Provides mounted panel, mounted component types, and component workspace for projection. */

import { groupsOf } from '../browser/layoutGroups';
import { createDock } from '../browser/createDock';
import { registerProjection } from '../browser/projectedContent';
import type { DockPanelHandle, DockPanelDefinition, DockWorkspaceOptions } from '../browser/types';
import style from '../browser/browser.css?inline';

export interface MountedPanel {
  id: string;
  component: string;
  slot: string;
  headerSlot: string;
  panel: DockPanelHandle;
  visible: boolean;
}

export function mountedComponentTypes<T>() {
  let active = new Map<string, T>();
  return (entries: readonly MountedPanel[], components: Readonly<Record<string, T>>) => {
    const next = new Map<string, T>();
    for (const { component } of entries) {
      const type = components[component] ?? active.get(component);
      if (type) next.set(component, type);
    }
    active = next;
    return next;
  };
}

export function mountComponentWorkspace(
  host: HTMLElement,
  names: readonly string[],
  options: DockWorkspaceOptions,
  render: (panels: readonly MountedPanel[]) => void,
  headerNames: readonly string[] = [],
  portable = false,
) {
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  const sheet = host.ownerDocument.createElement('style');
  if (options.styleNonce) sheet.nonce = options.styleNonce;
  sheet.textContent =
    style +
    '\n:host { display: block; min-width: 0; min-height: 0; } .workspace { height: 100%; } ::slotted(.ui-workspace-panel) { display: block; width: 100%; height: 100%; min-height: 0; box-sizing: border-box; }';
  const surface = host.ownerDocument.createElement('div');
  surface.className = 'workspace';
  shadow.replaceChildren(sheet, surface);
  const entries = new Map<string, MountedPanel>();
  let serial = 0,
    pending = false,
    disposed = false;
  function schedule() {
    if (pending || disposed) return;
    pending = true;
    queueMicrotask(() => {
      pending = false;
      if (!disposed) render(Array.from(entries.values()));
    });
  }
  function definition(name: string, hasHeader: boolean): DockPanelDefinition {
    return {
      allowNativePopout: portable,
      mountHeader: hasHeader
        ? (target: HTMLElement, id: string) => {
            const slot = host.ownerDocument.createElement('slot');
            slot.name = 'header-' + id;
            if (portable) registerProjection(slot, host);
            target.append(slot);
            return () => slot.remove();
          }
        : undefined,
      mount(body, id, api) {
        const slot = host.ownerDocument.createElement('slot');
        slot.name = 'panel-' + ++serial;
        if (portable) registerProjection(slot, host);
        body.append(slot);
        entries.set(id, { id, component: name, slot: slot.name, panel: api.getPanelHandle(id), headerSlot: 'header-' + id, visible: false });
        schedule();
        return {
          visibilityChanged(visible) {
            const entry = entries.get(id);
            if (!entry || entry.visible === visible) return;
            entries.set(id, { ...entry, visible });
            schedule();
          },
          dispose() {
            entries.delete(id);
            slot.remove();
            schedule();
          },
        };
      },
    };
  }
  const panels: Record<string, DockPanelDefinition> = Object.create(null);
  function register(components: readonly string[], headers: readonly string[]) {
    for (const name of components) {
      const header = headers.includes(name);
      if (!panels[name] || !!panels[name].mountHeader !== header) panels[name] = definition(name, header);
    }
  }
  register(names, headerNames);
  const barTypes = new Set(options.fixedBars?.map((bar) => bar.component));
  const initialPanels = options.layout
    ? undefined
    : (options.initialPanels ?? names.filter((name) => !barTypes.has(name)).map((id) => ({ id })));
  const dock = createDock(surface, { ...options, initialPanels, panels });
  return {
    dock,
    register(components: readonly string[], headers: readonly string[]) {
      for (const name of Object.keys(panels)) if (!components.includes(name)) delete panels[name];
      const changes = components.filter(name => !panels[name] || !!panels[name].mountHeader !== headers.includes(name));
      if (!changes.length) return;
      register(components, headers);
      for (const group of groupsOf(dock.layout)) {
        for (const id of group.tabs) {
          const name = group.tabComponents?.[id] ?? options.resolveComponent?.(id) ?? id;
          if (changes.includes(name)) dock.refreshPanels(id);
        }
      }
    },
    dispose() {
      disposed = true;
      dock.dispose();
      shadow.replaceChildren();
    },
  };
}
