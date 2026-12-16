/** Coordinates the slide animation for panels entering or leaving their host. */

import { readSlideTiming, slidePanelPair } from '@fae-suite/core/motion';

export interface SlidingPanel {
  shell: HTMLDialogElement;
  scrollFrame: HTMLElement;
  body: HTMLElement;
  slide?: PanelSlide;
  detachAfterSlide?: boolean;
  hideAfterSlide?: () => void;
}

function setLeaving(panel: SlidingPanel, leaving: boolean) {
  panel.shell.inert = leaving;
  panel.shell.toggleAttribute('data-tab-leaving', leaving);
  if (leaving) panel.shell.setAttribute('aria-hidden', 'true');
  else panel.shell.removeAttribute('aria-hidden');
}

export class PanelSlide {
  private constructor(
    private from: SlidingPanel,
    private to: SlidingPanel,
    private readonly pair: ReturnType<typeof slidePanelPair>,
  ) {
    from.slide = to.slide = this;
    setLeaving(from, true);
    to.shell.dataset.tabEntering = '';
    pair.entrance.onfinish = pair.entrance.oncancel = () => this.cancel();
  }

  static start(from: SlidingPanel, to: SlidingPanel, forward: boolean, vertical: boolean) {
    if (!from.body.animate || !to.body.animate) return;
    const timing = readSlideTiming(from.scrollFrame, '--ui-panel-duration');
    const current = from.slide;
    if (timing.duration && current?.from === to && current.to === from) {
      delete from.shell.dataset.tabEntering;
      setLeaving(to, false);
      to.shell.dataset.tabEntering = '';
      setLeaving(from, true);
      current.from = from;
      current.to = to;
      current.pair.entrance.reverse();
      current.pair.exit.reverse();
      return;
    }
    current?.cancel();
    to.slide?.cancel();
    if (!timing.duration) return;
    const viewport = from.scrollFrame;
    const pair = slidePanelPair(from.body, to.body, viewport, viewport, vertical, forward, timing);
    new PanelSlide(from, to, pair);
  }

  cancel() {
    if (this.from.slide !== this) return;
    this.pair.entrance.onfinish = this.pair.entrance.oncancel = null;
    this.pair.entrance.cancel();
    this.pair.exit.cancel();
    this.from.slide = this.to.slide = undefined;
    delete this.to.shell.dataset.tabEntering;
    setLeaving(this.from, false);
    const onHide = this.from.hideAfterSlide;
    this.from.hideAfterSlide = undefined;
    onHide?.();
    if (this.from.detachAfterSlide && !this.from.shell.open) this.from.shell.remove();
  }
}
