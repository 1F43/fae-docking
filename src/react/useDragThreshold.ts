/** Delays starting a drag until the pointer has moved far enough. */

import { useEffect, useRef } from 'react';
import type React from 'react';

/** Gesture ownership includes the threshold phase, before a docking drag exists. */
export function useDragThreshold() {
  const release = useRef<(() => void) | null>(null);
  useEffect(() => () => release.current?.(), []);
  return (event: React.PointerEvent<HTMLElement>, onDrag: () => void, onClick?: () => void) => {
    if (event.button !== 0) return;
    release.current?.();
    event.preventDefault();
    const target = event.currentTarget;
    const doc = target.ownerDocument;
    const view = doc.defaultView!;
    const { clientX, clientY, pointerId } = event;
    let dragged = false;
    const cleanup = () => {
      doc.removeEventListener('pointermove', move); doc.removeEventListener('pointerup', up);
      doc.removeEventListener('pointercancel', cancel); doc.removeEventListener('keydown', key);
      view.removeEventListener('blur', cancel); release.current = null;
    };
    const cancel = () => cleanup();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') cancel(); };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (!dragged && Math.hypot(e.clientX - clientX, e.clientY - clientY) > 4) {
        dragged = true;
        // Touch browsers implicitly capture pointers; let drop zones receive hits.
        try { target.releasePointerCapture(pointerId); } catch { /* no capture */ }
        onDrag();
      }
    };
    const up = (e: PointerEvent) => { if (e.pointerId !== pointerId) return; cleanup(); if (!dragged) onClick?.(); };
    release.current = cleanup;
    doc.addEventListener('pointermove', move); doc.addEventListener('pointerup', up);
    doc.addEventListener('pointercancel', cancel); doc.addEventListener('keydown', key); view.addEventListener('blur', cancel);
  };
}
