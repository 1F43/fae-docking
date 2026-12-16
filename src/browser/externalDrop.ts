/** Connects drop preview and events for external drop. */

import type { DropPreview } from './dropPreview';
import type { WorkspaceEvents } from './events';

export function bindExternalDrop(root: HTMLElement, preview: DropPreview, events: WorkspaceEvents) {
  const external = new AbortController();
  let accepted = false;
  const externalTarget = (event: DragEvent) => preview.show(event.clientX, event.clientY, '');
  root.addEventListener(
    'dragover',
    (event) => {
      if (!events.has('externalDragOver')) return;
      accepted = false;
      const target = externalTarget(event);
      events.emit('externalDragOver', {
        nativeEvent: event,
        target,
        accept() {
          if (preview.rejected) return;
          accepted = true;
          event.preventDefault();
        },
      });
      if (!accepted) preview.clear();
    },
    { signal: external.signal },
  );
  root.addEventListener(
    'dragleave',
    (event) => {
      if (!root.contains(event.relatedTarget as Node)) {
        accepted = false;
        preview.clear();
      }
    },
    { signal: external.signal },
  );
  root.addEventListener(
    'drop',
    (event) => {
      if (!accepted) return;
      accepted = false;
      event.preventDefault();
      const target = externalTarget(event);
      const denied = preview.rejected;
      preview.clear();
      if (!denied) events.emit('externalDrop', { nativeEvent: event, target });
    },
    { signal: external.signal },
  );
  return () => external.abort();
}
