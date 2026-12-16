/** Provides layout flyout, vertical, and offset for flyout resize. */

import { splitterElement } from '../splitter/element';
import type { SplitterProps } from '@fae-suite/core/splitter';
import { position, type Bounds } from './geometry';
import type { DockEdge } from './types';

export function layoutFlyout(id: string, edge: DockEdge, area: Bounds, preferred?: number, minimum = 0) {
  const vertical = edge === 'left' || edge === 'right';
  const axis = vertical ? 'width' : 'height';
  const offset = vertical ? 'x' : 'y';
  const leading = edge === 'left' || edge === 'top';
  const extent = area[axis];
  const min = Math.min(extent, Math.max(160, minimum));
  const bounds = { ...area };
  function setSize(size: number) {
    bounds[axis] = Math.max(min, Math.min(size, extent));
    bounds[offset] = area[offset] + (leading ? 0 : extent - bounds[axis]);
  }
  setSize(preferred ?? Math.min(440, extent * 0.42));
  return { id, edge, bounds, axis, leading, extent, min, setSize } as const;
}

type Flyout = ReturnType<typeof layoutFlyout>;

export class FlyoutResize {
  private props!: SplitterProps;
  private readonly control;

  constructor(private readonly root: HTMLElement, private readonly save: (edge: DockEdge, size: number) => void, private translate: (key: string) => string) {
    this.control = splitterElement(root.ownerDocument, 'segment', () => this.props);
    this.control.element.classList.add('ui-browser-divider', 'ui-flyout-resize');
  }

  show(shell: HTMLElement, flyout: Flyout) {
    const { edge, bounds, axis, leading, min, extent } = flyout;
    const handle = this.control.element;
    const vertical = axis === 'width';
    const original = bounds[axis];
    const fraction = original / extent;
    const initialRatio = leading ? fraction : 1 - fraction;
    const sizeAt = (ratio: number) => ratio === initialRatio ? original : Math.round(extent * (leading ? ratio : 1 - ratio));
    const minFraction = min / extent;
    this.props = {
      direction: vertical ? 'vertical' : 'horizontal',
      label: this.translate('Resize ' + edge + ' flyout'),
      ratio: initialRatio,
      minRatio: leading ? minFraction : 0,
      maxRatio: leading ? 1 : 1 - minFraction,
      getContainerSize: () => {
        const scale = this.root.getBoundingClientRect()[axis] /
          ((vertical ? this.root.clientWidth : this.root.clientHeight) || 1);
        return extent * scale;
      },
      onDragStart: () => { this.root.dataset.gesture = 'resize-flyout'; },
      onDragEnd: () => { delete this.root.dataset.gesture; },
      onRatioPreview: ratio => {
        flyout.setSize(sizeAt(ratio));
        position(shell, bounds);
        handle.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
        handle.setAttribute('aria-valuetext', bounds[axis] + ' pixels');
      },
      onRatioCommit: ratio => this.save(edge, sizeAt(ratio)),
    };
    handle.dataset.edge = edge;
    if (handle.parentElement !== shell) shell.append(handle);
    this.control.update(this.props);
    handle.setAttribute('aria-valuetext', Math.round(bounds[axis]) + ' pixels');
  }

  cancel() { this.control.cancel(); }
  hide() { this.control.element.remove(); }
  dispose() { this.control.dispose(); this.hide(); }
}
