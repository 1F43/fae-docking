/** Creates the shared action icons used by dock tabs and window controls. */

import { actionIconPaths } from '@fae-suite/core/icons';

const paths = {
  check: 'm5 12 4 4 10-10',
  add: 'M12 5v14M5 12h14',
  dialog: 'M5 4h14q1.5 0 1.5 1.5v13q0 1.5-1.5 1.5H5q-1.5 0-1.5-1.5v-13Q3.5 4 5 4ZM3.5 8h17',
  float: 'M13 4h7v7M20 4l-9 9M9 6H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4',
  dock: 'M5 4h14q1.5 0 1.5 1.5v13q0 1.5-1.5 1.5H5q-1.5 0-1.5-1.5v-13Q3.5 4 5 4ZM15 4v16',
  rename: 'M4 20h4l11-11-4-4L4 16v4zM13.5 6.5l4 4',
  close: actionIconPaths.close,
  maximize: 'M8 4h8q4 0 4 4v8q0 4-4 4H8q-4 0-4-4V8q0-4 4-4Z',
  restore: 'M10 7h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-8a3 3 0 0 1-3-3v-8a3 3 0 0 1 3-3ZM3 10V5a2 2 0 0 1 2-2h5',
  up: 'm6 15 6-6 6 6',
  down: 'm6 9 6 6 6-6',
  left: actionIconPaths.left,
  right: actionIconPaths.right,
  pin: 'm16 3 5 5-4 1-4 4v4l-3-3-6 6 6-6-3-3h4l4-4z',
  more: 'M3 12h.01M12 12h.01M21 12h.01',
};

export type DockIconName = keyof typeof paths;

export function dockIcon(doc: Document, name: DockIconName) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'dock-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', name === 'more' ? '4' : '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const path = doc.createElementNS(ns, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}
