/** Manages dismissal for dialog. */

import { attachDialog } from '@fae-suite/core/dialog';
import { overlayHost } from '@fae-suite/core/overlay';

export function dialogHost(origin: HTMLElement, owner?: Document) {
  return owner && owner !== origin.ownerDocument ? owner.body : overlayHost(origin);
}

export function bindPanelDialog(shell: HTMLElement, close: () => void) {
  const doc = shell.ownerDocument;
  const binding = attachDialog(shell, () => ({
    initialFocus: shell,
    closeOnEscape: true,
    onClose: close,
    restoreFocus: () => !doc.activeElement || doc.activeElement === doc.body || shell.contains(doc.activeElement),
  }));
  const child = doc.defaultView?.opener ? doc.defaultView : null;
  child?.addEventListener('pagehide', close);
  return () => {
    child?.removeEventListener('pagehide', close);
    binding.dispose();
  };
}

export function placePanelDialog(
  home: HTMLElement,
  overlay: HTMLElement,
  owner: Document | undefined,
  close: () => void,
) {
  const target = dialogHost(home, owner);
  target.append(overlay);
  const stop = bindPanelDialog(overlay.querySelector<HTMLElement>('[role="dialog"]')!, close);
  return () => {
    stop();
    home.append(overlay);
  };
}
