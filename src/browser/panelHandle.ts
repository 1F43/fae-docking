/** Connects panel controls to the open, close, and modal behavior of their host. */

import { openModal } from '@fae-suite/core/dialog';
import type { BrowserDock, DockPanelHandle, DockPanelViewState } from './types';

export function createPanelHandle(id: string, owner: () => BrowserDock, body: () => HTMLElement | undefined,
  onOwnerChange: (handler: () => void) => () => void, cleanups: Set<() => void>): DockPanelHandle {
  function measure(): DockPanelViewState {
    const element = body();
    return { width: element?.clientWidth ?? 0, height: element?.clientHeight ?? 0,
      visible: !!element?.getClientRects().length, window: element?.ownerDocument.defaultView ?? null };
  }
  function subscribe(bind: (dock: BrowserDock) => () => void) {
    let unbind = bind(owner());
    const off = onOwnerChange(() => { unbind(); unbind = bind(owner()); });
    function stop() { off(); unbind(); cleanups.delete(stop); }
    cleanups.add(stop);
    return stop;
  }
  return {
    id,
    get title() { return owner().getPanelTitle(id); },
    translate: key => owner().translate(key),
    contribute: options => subscribe(dock => dock.contributePanel(id, options)),
    showDialog: () => owner().showDialog(id),
    openDialog(options) {
      const element = body();
      if (!element) throw new Error('Panel is unavailable');
      const doc = element.ownerDocument, dialog = doc.createElement('dialog');
      dialog.className = 'dock-dialog';
      dialog.setAttribute('aria-label', options.title);
      (element.closest('dialog:modal') ?? doc.body).append(dialog);
      let dispose: void | (() => void), dismiss: (() => void) | undefined;
      const win = doc.defaultView!;
      function close() {
        win.removeEventListener('pagehide', close);
        if (!cleanups.delete(close)) return;
        dismiss?.();
        try { dispose?.(); } finally { dialog.remove(); }
      }
      cleanups.add(close);
      try {
        dispose = options.mount(dialog, close);
        if (dialog.isConnected) {
          dismiss = openModal(dialog, () => ({ closeOnEscape: true, onClose: close }));
          win.addEventListener('pagehide', close);
        }
      } catch (error) { close(); throw error; }
      return close;
    },
    rename: title => owner().rename(id, title),
    onTitleChange: handler => subscribe(dock => dock.on('panelTitleChanged', e => { if (e.id === id) handler(e.title); })),
    onDataChange: handler => subscribe(dock => dock.on('panelDataChanged', e => { if (e.id === id) handler(e.data); })),
    get data() { return owner().getPanelData(id); },
    get location() { return owner().getPanelLocation(id); },
    get view() { return measure(); },
    focus: () => owner().focusPanel(id),
    setData: value => owner().setPanelData(id, value),
    observe(listener) {
      let previous: DockPanelViewState | undefined;
      function update() {
        const next = measure();
        if (previous && previous.visible === next.visible && previous.width === next.width &&
          previous.height === next.height && previous.window === next.window) return;
        previous = next;
        listener(next);
      }
      return subscribe(dock => {
        const resize = new ResizeObserver(update), element = body();
        if (element) resize.observe(element);
        const off = dock.on('panelLocationChanged', event => { if (event.id === id) update(); });
        update();
        return () => { resize.disconnect(); off(); };
      });
    },
  };
}
