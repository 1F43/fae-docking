/** Checks that splitter gestures runs a complete pixel resize from the keyboard in a standalone control. */

import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Splitter } from '../react/Splitter';
import { createSplitter } from '../splitter/createSplitter';

afterEach(() => { cleanup(); vi.restoreAllMocks(); document.body.style.cursor = ''; document.body.style.userSelect = ''; });

function animationFrames() {
  let nextId = 0;
  const pending = new Map<number, FrameRequestCallback>();
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { pending.set(++nextId, callback); return nextId; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { pending.delete(id); });
  return { pending, flush: () => act(() => {
    const callbacks = [...pending.values()]; pending.clear(); callbacks.forEach(callback => callback(0));
  }) };
}

describe('splitter gestures', () => {
  it('runs a complete pixel resize from the keyboard in a standalone control', () => {
    const events: (string | number)[] = [];
    const options = { direction: 'vertical' as const, getContainerSize: () => 200,
      onDragStart: () => events.push('start'), onPixelDelta: (delta: number) => events.push(Math.round(delta)),
      onDragEnd: () => events.push('end') };
    const split = createSplitter(document.body, options);
    try {
      fireEvent.keyDown(split.element, { key: 'ArrowRight' });
      expect(events).toEqual(['start', 4, 'end']);
      split.update({ ...options, direction: 'horizontal', minRatio: 0.5, maxRatio: 0.5 });
      expect(split.element.getAttribute('aria-orientation')).toBe('horizontal');
      expect(split.element.tabIndex).toBe(-1);
      fireEvent.keyDown(split.element, { key: 'ArrowDown' });
      expect(events).toHaveLength(3);
    } finally {
      split.dispose();
    }
    expect(split.element.isConnected).toBe(false);
  });
  it('ignores cancellation from another pointer and restores preview on owner cancellation', () => {
    const frames = animationFrames(), preview = vi.fn(), commit = vi.fn(), end = vi.fn();
    render(<Splitter direction="vertical" getContainerSize={() => 100} onRatioPreview={preview} onRatioCommit={commit} onDragEnd={end} />);
    const separator = screen.getByRole('separator');
    fireEvent.pointerDown(separator, { button: 0, pointerId: 1, clientX: 0 });
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 10 }); frames.flush();
    fireEvent.pointerCancel(document, { pointerId: 2 });
    expect(document.body.hasAttribute('data-ui-splitter-active')).toBe(true);
    expect(end).not.toHaveBeenCalled();
    fireEvent.pointerCancel(document, { pointerId: 1 });
    expect(document.body.hasAttribute('data-ui-splitter-active')).toBe(false);
    expect(preview.mock.calls.map(([ratio]) => ratio)).toEqual([0.6, 0.5]);
    expect(commit).not.toHaveBeenCalled(); expect(end).toHaveBeenCalledOnce();
    expect(frames.pending.size).toBe(0); expect(document.body.style.cursor).toBe('');
  });

  it('releases pending work and body styles if pointer capture is lost', () => {
    const frames = animationFrames(), preview = vi.fn(), commit = vi.fn(), end = vi.fn();
    document.body.style.cursor = 'crosshair'; document.body.style.userSelect = 'text';
    render(<Splitter direction="horizontal" getContainerSize={() => 100} onRatioPreview={preview} onRatioCommit={commit} onDragEnd={end} />);
    const separator = screen.getByRole('separator');
    fireEvent.pointerDown(separator, { button: 0, pointerId: 3, clientY: 0 });
    fireEvent.pointerMove(document, { pointerId: 3, clientY: 20 });
    fireEvent.lostPointerCapture(separator, { pointerId: 3 });
    expect(frames.pending.size).toBe(0); expect(end).toHaveBeenCalledOnce();
    expect(document.body.style.cursor).toBe('crosshair'); expect(document.body.style.userSelect).toBe('text');
    fireEvent.pointerUp(document, { pointerId: 3, clientY: 20 }); expect(commit).not.toHaveBeenCalled();
  });

  it('allows only one resize owner per document', () => {
    const first = vi.fn(), second = vi.fn();
    render(<><Splitter direction="vertical" getContainerSize={() => 100} onRatioCommit={first} />
      <Splitter direction="horizontal" getContainerSize={() => 100} onRatioCommit={second} /></>);
    const [vertical, horizontal] = screen.getAllByRole('separator');
    fireEvent.pointerDown(vertical, { button: 0, pointerId: 1, clientX: 0 });
    fireEvent.pointerDown(horizontal, { button: 0, pointerId: 2, clientY: 0 });
    fireEvent.pointerUp(document, { pointerId: 2, clientY: 20 });
    expect(second).not.toHaveBeenCalled(); expect(document.body.style.cursor).toBe('ew-resize');
    fireEvent.pointerUp(document, { pointerId: 1, clientX: 10 });
    expect(first).toHaveBeenCalledWith(0.6); expect(document.body.style.cursor).toBe('');
    // The lock must be reusable after the first owner releases it.
    fireEvent.pointerDown(horizontal, { button: 0, pointerId: 2, clientY: 0 });
    fireEvent.pointerUp(document, { pointerId: 2, clientY: 20 });
    expect(second).toHaveBeenCalledWith(0.7); expect(document.body.style.cursor).toBe('');
  });

  it('publishes only changed values, coalesces bursts and avoids a duplicate final preview', () => {
    const frames = animationFrames(), preview = vi.fn(), commit = vi.fn(), notify = vi.fn();
    render(<Splitter direction="vertical" getContainerSize={() => 100} onRatioPreview={preview} onRatioCommit={commit} onLayoutSizeChanged={notify} />);
    const separator = screen.getByRole('separator');
    fireEvent.pointerDown(separator, { button: 0, pointerId: 1, clientX: 0 });
    for (let x = 1; x <= 10; x++) fireEvent.pointerMove(document, { pointerId: 1, clientX: x });
    expect(frames.pending.size).toBe(1); frames.flush();
    for (let i = 0; i < 10; i++) { fireEvent.pointerMove(document, { pointerId: 1, clientX: 10 }); frames.flush(); }
    fireEvent.pointerUp(document, { pointerId: 1, clientX: 10 });
    expect(preview).toHaveBeenCalledExactlyOnceWith(0.6); expect(notify).toHaveBeenCalledOnce();
    expect(commit).toHaveBeenCalledExactlyOnceWith(0.6); expect(frames.pending.size).toBe(0);
    preview.mockClear(); commit.mockClear(); notify.mockClear();
    fireEvent.pointerDown(separator, { button: 0, pointerId: 1, clientX: 0 });
    fireEvent.pointerUp(document, { pointerId: 1, clientX: 0 });
    expect(preview).not.toHaveBeenCalled(); expect(commit).not.toHaveBeenCalled(); expect(notify).not.toHaveBeenCalled();
  });

  it('restores immediate ratio changes on Escape', () => {
    const frames = animationFrames(), change = vi.fn();
    render(<Splitter direction="vertical" getContainerSize={() => 100} onRatioChange={change} />);
    fireEvent.pointerDown(screen.getByRole('separator'), { button: 0, pointerId: 1, clientX: 0 });
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 10 }); frames.flush();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(change.mock.calls.map(([ratio]) => ratio)).toEqual([0.6, 0.5]);
  });

  it('coalesces pixel deltas without applying a queued delta after cancellation', () => {
    const frames = animationFrames(), delta = vi.fn();
    render(<Splitter direction="horizontal" getContainerSize={() => 100} onPixelDelta={delta} />);
    fireEvent.pointerDown(screen.getByRole('separator'), { button: 0, pointerId: 1, clientY: 0 });
    fireEvent.pointerMove(document, { pointerId: 1, clientY: 10 });
    fireEvent.pointerMove(document, { pointerId: 1, clientY: 15 }); frames.flush();
    fireEvent.pointerMove(document, { pointerId: 1, clientY: 40 });
    fireEvent.keyDown(document, { key: 'Escape' }); frames.flush();
    expect(delta).toHaveBeenCalledExactlyOnceWith(15); expect(frames.pending.size).toBe(0);
  });

  it('releases the gesture even when a host commit callback throws', () => {
    const frames = animationFrames(), failure = new Error('Host commit failed'), end = vi.fn();
    const reported = vi.fn((event: ErrorEvent) => { event.preventDefault(); expect(event.error).toBe(failure); });
    window.addEventListener('error', reported);
    try {
      const result = render(<Splitter direction="vertical" getContainerSize={() => 100} onRatioPreview={() => {}}
        onRatioCommit={() => { throw failure; }} onDragEnd={end} />);
      const separator = screen.getByRole('separator');
      fireEvent.pointerDown(separator, { button: 0, pointerId: 1, clientX: 0 });
      fireEvent.pointerUp(document, { pointerId: 1, clientX: 10 });
      expect(reported).toHaveBeenCalledOnce(); expect(end).toHaveBeenCalledOnce();
      expect(frames.pending.size).toBe(0); expect(document.body.style.cursor).toBe('');
      const commit = vi.fn();
      result.rerender(<Splitter direction="vertical" getContainerSize={() => 100} onRatioCommit={commit} />);
      fireEvent.pointerDown(separator, { button: 0, pointerId: 2, clientX: 0 });
      fireEvent.pointerUp(document, { pointerId: 2, clientX: 20 });
      expect(commit).toHaveBeenCalledWith(0.7);
    } finally { window.removeEventListener('error', reported); }
  });
});
