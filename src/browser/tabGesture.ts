/** Provides tab scroll axis and tab pointer intent for tab gesture. */

export function tabScrollAxis(viewport: Element | null | undefined, event: PointerEvent) {
  if (!viewport || event.pointerType !== 'touch') return;
  if (viewport.scrollWidth > viewport.clientWidth + 1) return viewport.closest('[data-header-position=left],[data-header-position=right]') ? 'y' : 'x';
  if (viewport.scrollHeight > viewport.clientHeight + 1) return 'y';
}

export function tabPointerIntent(dx: number, dy: number, axis?: 'x' | 'y') {
  if (Math.hypot(dx, dy) < (axis ? 8 : 5)) return 'pending';
  if (axis && (axis === 'x' ? Math.abs(dx) >= Math.abs(dy) : Math.abs(dy) >= Math.abs(dx))) return 'scroll';
  return 'drag';
}
