/** Provides delegated capture, register event surface, and relay view events for projected events. */

import type { DOMAttributes, SyntheticEvent } from 'react';
import { registerProjectionEvents } from '../browser/projectedContent';

interface Delegation {
  homes: Map<Element, Element>;
  dispose(): void;
}
const roots = new WeakMap<Node, Delegation>();
const handled = new WeakSet<Event>();
const nativeTypes = (
  'click dblclick auxclick contextmenu keydown keyup keypress input change beforeinput ' +
  'compositionstart compositionend compositionupdate focusin focusout submit reset copy cut paste dragstart dragover drop ' +
  'pointerdown pointerup pointermove pointerover pointerout pointercancel mousedown mouseup mousemove mouseout mouseover ' +
  'touchstart touchend touchmove touchcancel wheel'
).split(' ');

const captureTypes = (
  'Click DoubleClick AuxClick ContextMenu KeyDown KeyUp KeyPress Input Change BeforeInput ' +
  'CompositionStart CompositionEnd CompositionUpdate Focus Blur Submit Reset Copy Cut Paste DragStart DragOver Drop ' +
  'PointerDown PointerUp PointerMove PointerOver PointerOut PointerCancel MouseDown MouseUp MouseMove MouseOut MouseOver ' +
  'TouchStart TouchEnd TouchMove TouchCancel Wheel'
).split(' ');
function markDelivered(event: SyntheticEvent<HTMLElement>) {
  if (!event.currentTarget.contains(event.target as Node)) handled.add(event.nativeEvent);
}
export const delegatedCapture = Object.fromEntries(
  captureTypes.map((name) => ['on' + name + 'Capture', markDelivered]),
) as DOMAttributes<HTMLElement>;

function delegate(root: Node, win: Window): Delegation {
  const homes = new Map<Element, Element>();
  const types = new Set(nativeTypes);
  for (const name in win) if (name.startsWith('on')) types.add(name.slice(2));
  // React delegates to its application root. An adopted subtree can live in another event tree.
  function relay(event: Event) {
    if (handled.has(event)) return;
    const path = Event.prototype.composedPath.call(event) as EventTarget[];
    const content = path.find((node) => homes.has(node as Element));
    const home = content && homes.get(content as Element);
    if (!home || path.includes(home)) return;
    handled.add(event);
    const EventClass = event.constructor as new (type: string, init: EventInit) => Event;
    let forwarded: Event;
    try {
      forwarded = new EventClass(event.type, event);
    } catch {
      forwarded = new Event(event.type, event);
    }
    Object.defineProperties(forwarded, {
      target: { value: event.target },
      composedPath: { value: () => event.composedPath() },
    });
    const stop = forwarded.stopPropagation.bind(forwarded);
    forwarded.stopPropagation = () => {
      event.stopPropagation();
      stop();
    };
    if (!home.dispatchEvent(forwarded)) event.preventDefault();
  }
  for (const type of types) root.addEventListener(type, relay, { passive: false });
  return {
    homes,
    dispose() {
      for (const type of types) root.removeEventListener(type, relay);
    },
  };
}

export function registerEventSurface(content: Element) {
  registerProjectionEvents(content, (home) => relayViewEvents(content, home));
}

export function relayViewEvents(content: Element, home: Element) {
  const root = content.getRootNode();
  const delegation = roots.get(root) ?? delegate(root, content.ownerDocument.defaultView!);
  roots.set(root, delegation);
  delegation.homes.set(content, home);
  return () => {
    delegation.homes.delete(content);
    if (delegation.homes.size) return;
    delegation.dispose();
    roots.delete(root);
  };
}
