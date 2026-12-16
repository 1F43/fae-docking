/** Provides Angular injection tokens for the current dock panel and its identifier. */

import { inject, InjectionToken } from '@angular/core';
import type { DockPanelHandle } from '../browser/types';

export const DOCK_PANEL = new InjectionToken<DockPanelHandle>('Dock panel');
export function useDockPanel(): DockPanelHandle {
  return inject(DOCK_PANEL);
}
export const DOCK_PANEL_ID = new InjectionToken<string>('Dock panel ID');
