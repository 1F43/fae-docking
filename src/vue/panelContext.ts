/** Provides the current dock panel to nested Vue controls through injection. */

import { inject, type InjectionKey } from 'vue';
import type { DockPanelHandle } from '../browser/types';

export const dockPanelKey: InjectionKey<DockPanelHandle> = Symbol('dock.panel');
export function useDockPanel(): DockPanelHandle {
  const panel = inject(dockPanelKey);
  if (!panel) throw new Error('A docking panel or header is required');
  return panel;
}
