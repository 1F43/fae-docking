/** Provides arrival duration for reveal destination. */

import { holdHighlight, readMotionScale } from '@fae-suite/core/motion';

const arrivalDuration = 4000;
const scaleAnimation = Symbol('dockScale');
const shadowAnimation = Symbol('dockShadow');
type ArrivalElement = HTMLElement & { [scaleAnimation]?: Animation; [shadowAnimation]?: Animation };

function remember(element: ArrivalElement, key: typeof scaleAnimation | typeof shadowAnimation, animation: Animation) {
  element[key]?.cancel();
  element[key] = animation;
  animation.onfinish = animation.oncancel = () => {
    if (element[key] === animation) delete element[key];
  };
}

function settle(element: HTMLElement, scale: number) {
  remember(element, scaleAnimation, element.animate([
    { scale: '1', easing: 'ease-out' },
    { scale: 'var(--dock-arrival-scale)', offset: 0.35, easing: 'ease-in-out' },
    { scale: '1' },
  ], { id: 'dock-settle', duration: 500 * scale }));
}

export function revealDestination(tab: HTMLElement | undefined, shell: HTMLElement | undefined, highlight: boolean) {
  if (!tab) return;
  const strip = tab.closest<HTMLElement>('[role="tablist"]');
  if (strip && strip.scrollWidth > strip.clientWidth) {
    const item = tab.getBoundingClientRect();
    const bounds = strip.getBoundingClientRect();
    if (item.right > bounds.right) strip.scrollLeft += item.right - bounds.right;
    else if (item.left < bounds.left) strip.scrollLeft += item.left - bounds.left;
  }
  if (!highlight) return;
  holdHighlight(tab, arrivalDuration);
  if (!shell) return;
  const frame = tab.closest<HTMLElement>('.ui-group-frame');
  if (!frame) {
    holdHighlight(shell, arrivalDuration);
    return;
  }
  if (!frame.animate) return;
  const scale = readMotionScale(frame);
  if (!scale) {
    holdHighlight(shell, arrivalDuration);
    return;
  }
  settle(frame, scale);
  settle(shell, scale);
  const frames = [
    { opacity: 0.65, easing: 'ease-out' },
    { opacity: 1, offset: 0.07 },
    { opacity: 0.85, offset: 0.35, easing: 'ease-in-out' },
    { opacity: 0 },
  ];
  const shadow = frame.animate(frames, {
    id: 'dock-arrival', duration: arrivalDuration * scale, pseudoElement: '::after',
  });
  remember(frame, shadowAnimation, shadow);
}
