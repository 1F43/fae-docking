/** Constrains floating window bounds to the available workspace. */

import { position, type Bounds } from './geometry';
import { compactHeaderWidth } from './headerFit';
import type { DockAppearance } from './types';

export const resizeDirections = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const;
export type ResizeDirection = (typeof resizeDirections)[number];

const minWidth = 120;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const titleHeight = (options: DockAppearance) => options.tabHeight + 2;

export interface FloatingHeaderWidth { minimum: number; preferred: number }

export function floatingHeaderWidth(header: HTMLElement): FloatingHeaderWidth {
  const measure = () => measureHeader(header);
  const preferred = measure();
  return { minimum: compactHeaderWidth(header, measure, preferred), preferred };
}

function measureHeader(header: HTMLElement) {
  const shell = header.parentElement!;
  const style = getComputedStyle(header);
  let width = shell.offsetWidth - shell.clientWidth + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
  const gap = parseFloat(style.columnGap) || 0;
  let count = 0;
  for (const child of Array.from(header.children) as HTMLElement[]) {
    if (!child.offsetWidth) continue;
    const content = Math.max(child.offsetWidth, child.scrollWidth);
    width += child === header.firstElementChild ? Math.min(content, minWidth) : content;
    count++;
  }
  return Math.max(minWidth, Math.ceil(width + Math.max(0, count - 1) * gap));
}

export function fitFloating(box: Bounds, area: Bounds, options: DockAppearance, headerWidth: FloatingHeaderWidth): Bounds {
  const width = Math.min(area.width, Math.max(headerWidth.minimum, box.width));
  const height = Math.min(area.height, Math.max(64, titleHeight(options), box.height));
  const overflow = options.allowFloatingOverflow !== false;
  const visibleWidth = overflow ? Math.min(headerWidth.preferred, width) : width;
  const visibleHeight = overflow ? Math.min(titleHeight(options), height) : height;
  return {
    width,
    height,
    x: clamp(box.x, area.x - width + visibleWidth, area.x + area.width - visibleWidth),
    y: clamp(box.y, area.y, area.y + area.height - visibleHeight),
  };
}

export function resizeFloating(
  box: Bounds,
  direction: ResizeDirection,
  dx: number,
  dy: number,
  area: Bounds,
  options: DockAppearance,
  headerWidth: FloatingHeaderWidth,
): Bounds {
  const overflow = options.allowFloatingOverflow !== false;
  const minimumWidth = Math.min(headerWidth.minimum, area.width);
  const minimumHeight = Math.min(Math.max(64, titleHeight(options)), area.height);
  const areaRight = area.x + area.width;
  const areaBottom = area.y + area.height;
  let left = box.x, right = left + box.width;
  let top = box.y, bottom = top + box.height;
  if (direction.includes('w'))
    left = clamp(left + dx, overflow ? right - area.width : area.x, Math.min(right, areaRight) - minimumWidth);
  if (direction.includes('e'))
    right = clamp(right + dx, Math.max(left, area.x) + minimumWidth, overflow ? left + area.width : areaRight);
  if (direction.includes('n'))
    top = clamp(
      top + dy,
      Math.max(area.y, bottom - area.height),
      Math.min(bottom - minimumHeight, areaBottom - Math.min(titleHeight(options), area.height)),
    );
  if (direction.includes('s'))
    bottom = clamp(bottom + dy, top + minimumHeight, overflow ? top + area.height : areaBottom);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function positionFloating(shell: HTMLElement, box: Bounds, area: Bounds) {
  position(shell, box);
  const left = Math.max(0, area.x - box.x);
  const right = Math.max(0, box.x + box.width - area.x - area.width);
  const bottom = Math.max(0, box.y + box.height - area.y - area.height);
  shell.toggleAttribute('data-float-clipped', !!(left || right || bottom));
  if (left || right || bottom) {
    shell.style.setProperty('--ui-float-left', left + 'px');
    shell.style.setProperty('--ui-float-right', right + 'px');
    shell.style.setProperty('--ui-float-bottom', bottom + 'px');
    const clip = (inset: number) => inset > 0 ? inset + 'px' : '-100vmax';
    shell.style.setProperty('--ui-float-clip', `inset(-100vmax ${clip(right)} ${clip(bottom)} ${clip(left)})`);
  }
}
