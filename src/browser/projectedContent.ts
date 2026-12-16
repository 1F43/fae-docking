/** Provides register projection, pending projections, and register projection events for projected content. */

// Only slots registered by a framework adapter can supply movable content.
const projectionHost = Symbol('projectionHost');
type ProjectionSlot = HTMLSlotElement & { [projectionHost]?: HTMLElement };

export function registerProjection(slot: HTMLSlotElement, host: HTMLElement) {
  (slot as ProjectionSlot)[projectionHost] = host;
}

function wrapperFor(host: HTMLElement, slot: HTMLSlotElement) {
  return host.querySelector<HTMLElement>(':scope > [slot="' + CSS.escape(slot.name) + '"]');
}

export function pendingProjections(nodes: HTMLElement[]): HTMLElement[] {
  const waiting = new Set<HTMLElement>();
  for (const node of nodes) {
    for (const slot of node.querySelectorAll('slot')) {
      const host = (slot as ProjectionSlot)[projectionHost];
      if (!host) continue;
      const wrapper = wrapperFor(host, slot);
      if (!wrapper?.firstElementChild) {
        waiting.add(host);
        if (wrapper) waiting.add(wrapper);
      }
    }
  }
  return [...waiting];
}

const projectionEvents = new WeakMap<Element, (home: Element) => () => void>();
export function registerProjectionEvents(content: Element, connect: (home: Element) => () => void) {
  projectionEvents.set(content, connect);
}
export function moveProjection(view: ProjectedContent, target: Element) {
  view.disconnect?.();
  view.disconnect = undefined;
  if (view.content.parentNode !== target) target.append(view.content);
  if (target !== view.container) view.disconnect = projectionEvents.get(view.content)?.(view.container);
}
export interface ProjectedContent {
  disconnect?: () => void;
  slot: HTMLSlotElement;
  container: HTMLElement;
  content: HTMLElement;
}

export function inspectPopoutContent(nodes: HTMLElement[]): ProjectedContent[] | undefined {
  const projections: ProjectedContent[] = [];
  const unsafe = 'iframe, frame, embed, object, audio, video, [slot], [is], :modal, :fullscreen';
  function visit(element: Element, insideView: boolean): boolean {
    if (element.localName === 'slot') {
      const slot = element as HTMLSlotElement;
      const host = (slot as ProjectionSlot)[projectionHost];
      const content = host ? wrapperFor(host, slot)?.firstElementChild as HTMLElement | null : null;
      if (!content?.parentElement || !visit(content, true)) return false;
      projections.push({ slot, container: content.parentElement, content });
      return true;
    }
    if (element.matches(unsafe) || element.shadowRoot) return false;
    if (element.localName.includes('-') &&
      (!insideView || element.ownerDocument.defaultView?.customElements.get(element.localName))) return false;
    for (const child of element.children) if (!visit(child, insideView)) return false;
    return true;
  }
  return nodes.every(node => visit(node, false)) ? projections : undefined;
}
