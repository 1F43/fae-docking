/** Mounts the Docking disclosure button with its existing chevron, accessible state, and tooltip. */

import { attachTooltip } from '@fae-suite/core/tooltip';

interface DisclosureSettings {
  active: boolean;
  className: string;
  content?: Node;
  label?: string;
  tooltip?: string;
  onClick(): void;
}

export function createDisclosureButton(host: HTMLElement, initial: DisclosureSettings) {
  const doc = host.ownerDocument;
  const button = doc.createElement('button');
  button.type = 'button';
  const ns = 'http://www.w3.org/2000/svg';
  const chevron = doc.createElementNS(ns, 'svg');
  chevron.setAttribute('class', 'app-dropdown-chevron');
  chevron.setAttribute('viewBox', '0 0 24 24');
  chevron.setAttribute('aria-hidden', 'true');
  chevron.dataset.direction = 'right';
  const path = doc.createElementNS(ns, 'path');
  path.setAttribute('d', 'm6 9 6 6 6-6');
  chevron.append(path);
  button.append(chevron);
  let settings = initial;
  let content: Node | undefined;
  let tooltip: ReturnType<typeof attachTooltip> | undefined;
  const click = () => settings.onClick();
  button.addEventListener('click', click);

  function update(next: DisclosureSettings) {
    settings = next;
    button.className = [
      'app-accordion-toggle',
      !next.content && 'app-accordion-toggle--icon',
      next.active && 'is-open',
      next.className,
    ].filter(Boolean).join(' ');
    if (next.label !== undefined) button.setAttribute('aria-label', next.label);
    else button.removeAttribute('aria-label');
    button.setAttribute('aria-expanded', String(next.active));
    if (next.active) chevron.dataset.open = 'true';
    else delete chevron.dataset.open;
    if (content !== next.content) {
      content?.parentNode?.removeChild(content);
      content = next.content;
      if (content) button.append(content);
    }
    if (!tooltip && next.tooltip) tooltip = attachTooltip(button, () => settings.tooltip);
    tooltip?.update();
  }

  update(initial);
  host.append(button);
  return {
    update,
    dispose() {
      button.removeEventListener('click', click);
      tooltip?.dispose();
      button.remove();
    },
  };
}
