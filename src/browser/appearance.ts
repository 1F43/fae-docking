/** Applies docking appearance options to the workspace surface. */

import { themePixels } from '@fae-suite/core';
import { defaultDockAppearance, type DockAppearance } from './types';

export function dockTheme(host: HTMLElement): Readonly<DockAppearance> {
  const style = host.ownerDocument.defaultView?.getComputedStyle(host);
  const defaults = defaultDockAppearance;
  if (!style) return defaults;
  return {
    ...defaults,
    tabHeight: themePixels(style, '--dock-tab-height', defaults.tabHeight),
    gap: themePixels(style, '--dock-gap', defaults.gap),
    padding: themePixels(style, '--dock-padding', defaults.padding),
    panelPadding: themePixels(style, '--dock-panel-padding', defaults.panelPadding ?? 0),
    resizeThumbSize: themePixels(style, '--dock-group-size', defaults.resizeThumbSize!),
  };
}

export function resolveAppearance(
  base: Readonly<DockAppearance>,
  patch: Partial<DockAppearance>,
): Readonly<DockAppearance> {
  const next = { ...base, ...patch };
  if (!['top', 'bottom', 'left', 'right'].includes(next.tabPosition)) throw new RangeError('Unknown tab position');
  if (next.edgeActivationSize !== undefined && (!Number.isFinite(next.edgeActivationSize) || next.edgeActivationSize < 0))
    throw new RangeError('edgeActivationSize must be a nonnegative number of CSS pixels');
  const thumb = next.resizeThumbSize ?? defaultDockAppearance.resizeThumbSize!;
  if (!Number.isFinite(thumb) || thumb <= 0)
    throw new RangeError('resizeThumbSize must be a positive number of CSS pixels');
  if (!Number.isFinite(next.tabHeight) || next.tabHeight < 16 || next.tabHeight > 160) {
    throw new RangeError('tabHeight must be between 16 and 160 CSS pixels');
  }
  if (
    ![next.gap, next.padding, next.panelPadding ?? 0].every(
      (value) => Number.isFinite(value) && value >= 0 && value <= 128,
    )
  )
    throw new RangeError('gap, padding and panelPadding must be between 0 and 128 CSS pixels');
  return Object.freeze(next);
}

export function applySurfaceAppearance(root: HTMLElement, appearance: Readonly<DockAppearance>): void {
  root.toggleAttribute('data-draggable', appearance.allowDrag);
  root.style.setProperty('--dock-forbidden-overlay', appearance.forbiddenOverlayColor ?? '');
  root.toggleAttribute('data-show-forbidden', !!appearance.forbiddenOverlayColor);
  root.dataset.tabs = appearance.tabPosition;
  root.dataset.overflow = appearance.tabOverflow;
  root.style.setProperty('--dock-gap', appearance.gap + 'px');
  root.style.setProperty('--dock-group-size', (appearance.resizeThumbSize ?? defaultDockAppearance.resizeThumbSize!) + 'px');
  root.style.setProperty('--dock-tab-height', `${appearance.tabHeight}px`);
  root.style.setProperty('--ui-panel-option-padding', (appearance.panelPadding ?? 0) + 'px');
  root.style.setProperty('--dock-separator-color', appearance.separatorColor ?? '');
  root.style.setProperty('--dock-overlay-color', appearance.overlayColor ?? '');
}
