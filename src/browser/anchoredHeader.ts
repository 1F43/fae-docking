/** Keeps floating window header actions attached to their window. */

// Reparenting an iframe reloads it in browsers without atomic DOM moves.
export class AnchoredHeader {
  private readonly marker: HTMLElement;
  private readonly observer: ResizeObserver;
  private frame = 0;

  constructor(private readonly controls: HTMLElement, private readonly shell: HTMLElement) {
    this.marker = shell.ownerDocument.createElement('span');
    this.marker.className = 'ui-header-placeholder';
    controls.classList.add('ui-anchored-controls');
    shell.append(controls);
    const window = shell.ownerDocument.defaultView!;
    this.observer = new ResizeObserver(() => {
      if (!this.frame) this.frame = window.requestAnimationFrame(() => {
        this.frame = 0;
        this.align();
      });
    });
    for (const node of [shell, controls, this.marker]) this.observer.observe(node);
  }

  place(actions: HTMLElement | null) {
    if (actions && this.marker.parentElement !== actions) actions.prepend(this.marker);
    else if (!actions) this.marker.remove();
    this.controls.hidden = !actions;
  }

  align() {
    if (!this.marker.isConnected || !this.shell.getClientRects().length) return;
    this.marker.style.width = this.controls.scrollWidth + 'px';
    const marker = this.marker.getBoundingClientRect();
    const shell = this.shell.getBoundingClientRect();
    this.controls.style.left = (marker.left - shell.left - this.shell.clientLeft) + 'px';
    this.controls.style.top = (marker.top - shell.top - this.shell.clientTop) + 'px';
    this.controls.style.maxWidth = marker.width + 'px';
    this.controls.style.height = marker.height + 'px';
  }

  dispose() {
    this.observer.disconnect();
    this.shell.ownerDocument.defaultView?.cancelAnimationFrame(this.frame);
    this.marker.remove();
  }
}
