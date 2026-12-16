/** Tracks mounted panels and their header controls for the docking workspace. */

import { groupsOf } from './layout';
import type { BrowserDock, BrowserDockOptions, BrowserLayout, DockPanelContribution, DockPanelDefinition } from './types';

export function createPanelRegistry(config: BrowserDockOptions, layout: BrowserLayout, foreign?: (id: string) => DockPanelDefinition | undefined) {
  const contributions = new Map<string, Set<DockPanelContribution>>();
  const missingPanels = new Set<string>();
  const resolve: (name: string) => DockPanelDefinition =
    config.panel ??
    ((name: string) => {
      if (!Object.prototype.hasOwnProperty.call(config.panels, name)) {
        if (config.missingComponent !== 'placeholder') throw new Error('Unregistered panel: ' + name);
        return {
          mount(host: HTMLElement, id: string, dock: BrowserDock) {
            missingPanels.add(id);
            host.textContent = dock.translate('Unavailable') + ' · ' + name;
            return {
              dispose: () => {
                missingPanels.delete(id);
              },
            };
          },
        };
      }
      return config.panels![name];
    });
  const barIds = new Set<string>();
  const fixedBars = (config.fixedBars ?? []).map((bar) => ({ ...bar }));
  for (const bar of fixedBars) {
    if (
      !bar.id ||
      !bar.component ||
      barIds.has(bar.id) ||
      !['top', 'bottom'].includes(bar.edge) ||
      [bar.height, bar.collapsedHeight].some((size) => size !== undefined && !(Number.isFinite(size) && size > 0))
    )
      throw new Error('Invalid fixed bar');
    resolve(bar.component);
    barIds.add(bar.id);
  }
  const mountedDefinitions = new Map<string, { name: string; definition: DockPanelDefinition }>();
  function resolveInstance(id: string, name: string) {
    const transferred = foreign?.(id);
    if (transferred) return transferred;
    const mounted = mountedDefinitions.get(id);
    if (config.panels && !Object.prototype.hasOwnProperty.call(config.panels, name) && mounted?.name === name) return mounted.definition;
    return resolve(name);
  }
  function registrations(tree: BrowserLayout) {
    const keys = new Map<string, string>();
    for (const group of groupsOf(tree)) {
      for (const id of group.tabs) {
        if (barIds.has(id)) throw new Error('Panel ID is reserved by a fixed bar: ' + id);
        const name =
          group.tabComponents && Object.prototype.hasOwnProperty.call(group.tabComponents, id)
            ? group.tabComponents[id]
            : (config.resolveComponent?.(id) ?? id);
        if (config.panels) resolveInstance(id, name);
        keys.set(id, name);
      }
    }
    return keys;
  }
  let keys = registrations(layout);
  const componentOf = (id: string) =>
    keys.get(id) ?? fixedBars.find((bar) => bar.id === id)?.component ?? config.resolveComponent?.(id) ?? id;
  const definitionFor = (id: string, name = componentOf(id)) => {
    const definition = resolveInstance(id, name);
    if (config.panels && mountedDefinitions.get(id)?.definition !== definition &&
        Object.prototype.hasOwnProperty.call(config.panels, name) && (keys.has(id) || barIds.has(id))) {
      mountedDefinitions.set(id, { name, definition });
    }
    const options = config.panelOptions?.(id, name);
    return options ? { ...definition, ...options } : definition;
  };
  function panel(id: string, name?: string): DockPanelDefinition {
    const base = definitionFor(id, name);
    const registered = contributions.get(id);
    if (!registered?.size) return base;
    const controls = [...registered];
    return {
      ...base,
      headerControl: controls.find(item => item.headerControl)?.headerControl ?? base.headerControl,
      contextMenu(context, items) {
        let result = base.contextMenu?.(context, items) ?? items;
        for (const control of controls) {
          if (result === false) break;
          result = control.contextMenu?.(context, result) ?? result;
        }
        return result;
      },
    };
  }
  function blocked(id: string): string | null {
    for (const control of contributions.get(id) ?? []) {
      const reason = control.closeBlockedReason?.();
      if (reason != null) return reason;
    }
    return config.closeBlockedReason?.(id) ?? (definitionFor(id).canClose?.(id) === false ? '' : null);
  }
  return {
    fixedBars,
    barIds,
    panel,
    blocked,
    registrations,
    contribute(id: string, control: DockPanelContribution) {
      const controls = contributions.get(id) ?? new Set<DockPanelContribution>();
      contributions.set(id, controls);
      controls.add(control);
      return () => {
        if (!controls.delete(control) || contributions.get(id) !== controls) return false;
        if (!controls.size) contributions.delete(id);
        return true;
      };
    },
    clearContributions(id?: string) {
      if (id === undefined) contributions.clear();
      else contributions.delete(id);
    },
    get keys() {
      return keys;
    },
    set keys(value) {
      for (const id of mountedDefinitions.keys()) if (!value.has(id) && !barIds.has(id)) mountedDefinitions.delete(id);
      keys = value;
    },
    availablePlaceholders(id?: string) {
      return [...missingPanels].filter(
        (missing) =>
          (!id || id === missing) && Object.prototype.hasOwnProperty.call(config.panels, componentOf(missing)),
      );
    },
  };
}
