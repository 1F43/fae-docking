/** Detects tabs that no longer fit and connects the strip to its overflow controls. */

import { attachScrollArea, createHorizontalScrollArrow, horizontalScrollEdges } from '@fae-suite/core/scroll';
import { readMotionScale } from '@fae-suite/core/motion';

export function tabOverflow(tabs: HTMLElement, showButtons: boolean, translate: (key: string) => string, vertical = false) {
  const doc = tabs.ownerDocument;
  const strip = doc.createElement('div');
  strip.className = 'ui-tab-strip';
  strip.append(tabs);
  const stop = bindTabOverflow(strip, tabs, showButtons, translate, vertical);
  let frame = 0;
  let target: HTMLElement | undefined;
  let view: Window | null = null;
  function align() {
    if (!target?.isConnected) return false;
    const item = target.getBoundingClientRect();
    if (!item.width || !item.height) return false;
    const area = tabs.getBoundingClientRect();
    const offset = (start: number, end: number, low: number, high: number) =>
      start < low - 0.5 ? start - low : Math.max(0, Math.min(end - high, start - low));
    const left = offset(item.left, item.right, area.left, area.right);
    const top = offset(item.top, item.bottom, area.top, area.bottom);
    if (Math.abs(left) < 0.5 && Math.abs(top) < 0.5) return false;
    tabs.scrollBy({ left, top, behavior: 'instant' });
    return true;
  }
  let verify = false;
  function update() {
    frame = 0;
    // Scrolling can expose an arrow and reduce the space for the active tab.
    if (align() && !verify && view) {
      verify = true;
      frame = view.requestAnimationFrame(update);
    }
  }
  function reveal(tab?: HTMLElement) {
    target = tab;
    verify = false;
    if (view !== tabs.ownerDocument.defaultView) {
      view?.cancelAnimationFrame(frame);
      view = tabs.ownerDocument.defaultView;
      frame = 0;
    }
    if (frame || !target || !view) return;
    frame = view.requestAnimationFrame(update);
  }
  return { strip, reveal, dispose() { view?.cancelAnimationFrame(frame); stop(); } };
}

export function bindTabOverflow(strip: HTMLElement, tabs: HTMLElement, showButtons: boolean, translate: (key: string) => string, vertical = false) {
  const stopScroll = attachScrollArea(strip, tabs, {
    axis: vertical ? 'y' : 'x', alignTrackToViewport: true, observeContent: true, measureOnMount: false,
  });
  if (!showButtons) return stopScroll;
  function arrow(side: 'left' | 'right') {
    const button = createHorizontalScrollArrow(tabs, side);
    button.classList.add('ui-scroll-arrow');
    const start = side === 'left';
    const label = vertical ? (start ? 'Scroll tabs up' : 'Scroll tabs down') : (start ? 'Scroll tabs left' : 'Scroll tabs right');
    button.setAttribute('aria-label', translate(label));
    if (vertical) {
      button.onclick = () => tabs.scrollBy({ top: start ? -120 : 120, behavior: readMotionScale(tabs) ? 'smooth' : 'instant' });
      button.onwheel = event => {
        if (event.ctrlKey || event.metaKey || event.defaultPrevented || !event.deltaY) return;
        const before = tabs.scrollTop;
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? tabs.clientHeight : 1;
        tabs.scrollTop += event.deltaY * unit;
        if (tabs.scrollTop !== before) event.preventDefault();
      };
    }
    button.hidden = true;
    return button;
  }
  const left = arrow('left'), right = arrow('right');
  strip.prepend(left);
  strip.append(right);
  function setVisible(button: HTMLButtonElement, visible: boolean) {
    const hidden = !visible;
    if (button.hidden !== hidden) button.hidden = hidden;
  }
  function update() {
    if (vertical) {
      const overflow = tabs.scrollHeight > strip.clientHeight + 1;
      const canScrollUp = overflow && tabs.scrollTop > 1;
      const canScrollDown = overflow && tabs.scrollTop + tabs.clientHeight < tabs.scrollHeight - 1;
      setVisible(left, canScrollUp);
      setVisible(right, canScrollDown);
      return;
    }
    const edges = horizontalScrollEdges(tabs, strip);
    setVisible(left, edges.canScrollLeft);
    setVisible(right, edges.canScrollRight);
  }
  tabs.onscroll = update;
  const observer = new ResizeObserver(update);
  observer.observe(strip);
  observer.observe(tabs);
  for (const tab of tabs.children) observer.observe(tab);
  const changes = strip.matches('.ui-edge-rail') ? new MutationObserver(update) : undefined;
  changes?.observe(tabs, { childList: true, characterData: true, subtree: true });
  return () => {
    observer.disconnect();
    changes?.disconnect();
    tabs.onscroll = null;
    stopScroll();
    left.remove();
    right.remove();
  };
}
