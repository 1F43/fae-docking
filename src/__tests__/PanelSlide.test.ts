/** Checks that panel slide clears interrupted slides and skips motion when disabled. */

import { afterEach, expect, it, vi } from 'vitest';
import { PanelSlide, type SlidingPanel } from '../browser/panelSlide';

function panel() {
  const shell = document.body.appendChild(document.createElement('dialog'));
  const scrollFrame = shell.appendChild(document.createElement('div'));
  const body = scrollFrame.appendChild(document.createElement('div'));
  scrollFrame.style.setProperty('--ui-panel-duration', '180ms');
  scrollFrame.style.setProperty('--motion-easing', 'ease-in-out');
  Object.defineProperties(scrollFrame, { clientWidth: { value: 320 }, clientHeight: { value: 160 } });
  const animate = vi.fn(() => ({ cancel: vi.fn(), reverse: vi.fn() } as unknown as Animation));
  body.animate = animate;
  const host: SlidingPanel = { shell, body, scrollFrame };
  return { host, animate };
}

afterEach(() => document.body.replaceChildren());

it.each([
  [false, 'ltr', '320px 0'],
  [false, 'rtl', '-320px 0'],
  [true, 'ltr', '0 160px'],
] as const)('slides dock contents and reverses without restarting (vertical %s, %s)', (vertical, direction, offset) => {
  const a = panel(), b = panel();
  a.host.scrollFrame.style.direction = direction;
  PanelSlide.start(a.host, b.host, true, vertical);
  expect(b.animate).toHaveBeenCalledWith([{ translate: offset }, { translate: '0 0' }],
    { duration: 180, easing: 'ease-in-out', fill: 'both' });
  expect(a.host.shell.inert).toBe(true);
  expect(a.host.shell.getAttribute('aria-hidden')).toBe('true');
  PanelSlide.start(b.host, a.host, false, vertical);
  for (const { animate } of [a, b]) {
    expect(animate).toHaveBeenCalledOnce();
    expect(animate.mock.results[0].value.reverse).toHaveBeenCalledOnce();
  }
  expect(a.host.shell.inert).toBe(false);
  expect(b.host.shell.inert).toBe(true);
  const hide = vi.fn();
  b.host.hideAfterSlide = hide;
  b.host.detachAfterSlide = true;
  expect(hide).not.toHaveBeenCalled();
  b.animate.mock.results[0].value.onfinish();
  expect(hide).toHaveBeenCalledOnce();
  expect(b.host.shell.isConnected).toBe(false);
  expect(document.querySelector('[data-tab-entering]')).toBeNull();
  expect(a.host.slide).toBeUndefined();
  expect(a.host.shell.hasAttribute('aria-hidden')).toBe(false);
});

it('clears interrupted slides and skips motion when disabled', () => {
  const a = panel(), b = panel(), c = panel();
  PanelSlide.start(a.host, b.host, true, false);
  PanelSlide.start(b.host, c.host, true, false);
  expect(a.host.shell.hasAttribute('data-tab-leaving')).toBe(false);
  expect(a.animate.mock.results[0].value.cancel).toHaveBeenCalledOnce();
  expect(b.host.shell.inert).toBe(true);
  c.host.scrollFrame.style.setProperty('--motion-scale', '0');
  PanelSlide.start(c.host, b.host, false, false);
  expect(document.querySelector('[data-tab-leaving]')).toBeNull();
  expect(c.animate).toHaveBeenCalledOnce();
  expect(b.host.slide).toBeUndefined();
});
