/** Provides show mount error, dispose content, and isolate content for content lifecycle. */

import type { DockPanelContent } from './types';

export function showMountError(host: HTMLElement, error: unknown) {
  const message = host.ownerDocument.createElement('span');
  message.setAttribute('role', 'alert');
  message.textContent = error instanceof Error ? error.message : String(error);
  host.replaceChildren(message);
}

export function disposeContent(dispose?: () => void) {
  try {
    dispose?.();
  } catch (error) {
    console.error(error);
  }
}

export function isolateContent(
  content: DockPanelContent | void,
  fail: (error: unknown) => void,
): DockPanelContent | undefined {
  if (!content) return;
  let live = true;
  function dispose() {
    if (!live) return;
    live = false;
    disposeContent(() => content?.dispose?.());
  }
  function call(update: () => void) {
    if (!live) return;
    try {
      update();
    } catch (error) {
      dispose();
      fail(error);
    }
  }
  return {
    visibilityChanged: content.visibilityChanged && ((visible) => call(() => content.visibilityChanged!(visible))),
    dataChanged: content.dataChanged && ((value) => call(() => content.dataChanged!(value))),
    dispose,
  };
}
