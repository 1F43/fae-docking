/** Provides forwarding menu, has default commands, and default commands for menu defaults. */

import type { DockMenuProvider } from './types';

const defaultCommands = Symbol('defaultCommands');
type ForwardingMenu = DockMenuProvider & { [defaultCommands]?: (panel: string) => boolean };

export function forwardingMenu(menu: DockMenuProvider, keepsDefaults: (panel: string) => boolean): DockMenuProvider {
  return Object.assign(menu, { [defaultCommands]: keepsDefaults });
}

export function hasDefaultCommands(menu: DockMenuProvider | undefined, panel: string) {
  return !menu || (menu as ForwardingMenu)[defaultCommands]?.(panel) === true;
}
