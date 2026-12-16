/** Creates title-bar buttons and updates their labels and icons when the window action changes. */

import { dockIcon } from './dockIcon';

export type WindowAction = 'maximize' | 'restore' | 'close';
export function setWindowAction(button: HTMLButtonElement, icon: WindowAction, label: string) {
  if (button.dataset.windowAction !== icon) {
    button.replaceChildren(dockIcon(button.ownerDocument, icon));
    button.dataset.windowAction = icon;
  }
  button.dataset.uiTooltip = label;
  button.setAttribute('aria-label', label);
}
export function windowAction(doc: Document, icon: WindowAction, label: string, run: () => void) {
  const button = doc.createElement('button');
  button.type = 'button';
  setWindowAction(button, icon, label);
  button.onclick = run;
  return button;
}
