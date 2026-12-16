/** Checks that dock minimum layout compresses and restores on viewport changes without saving or remounting panels. */

import React, { useEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDockLeaf as leaf, createDockRow as row, createDockColumn as column } from '../DockTree';
import { DockLayout } from './legacy/DockLayout';
import { type LayoutNode } from '../react';

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function geometry(width: number, height: number) {
  let frameId = 0;
  const frames = new Map<number, FrameRequestCallback>();
  const observers: Array<{ callback: ResizeObserverCallback; element?: Element; disconnect: ReturnType<typeof vi.fn> }> = [];
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++frameId, callback); return frameId; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
  vi.stubGlobal('ResizeObserver', class {
    record: typeof observers[number];
    constructor(callback: ResizeObserverCallback) { this.record = { callback, disconnect: vi.fn() }; observers.push(this.record); }
    observe(element: Element) { this.record.element = element; }
    disconnect() { this.record.disconnect(); }
  });
  const flush = () => act(() => { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(0)); });
  const resize = (nextWidth: number, nextHeight: number) => act(() => {
    observers.filter(observer => observer.element && !observer.disconnect.mock.calls.length).forEach(observer => observer.callback([
      { target: observer.element, contentRect: { width: nextWidth, height: nextHeight } } as ResizeObserverEntry,
    ], {} as ResizeObserver));
  });
  return { observers, frames, flush, resize };
}

describe('minimum-size docking integration', () => {
  it.each(['row', 'column'] as const)('constrains %s keyboard resizing and publishes only an explicit user edit', direction => {
    const environment = geometry(604, 604);
    const updates = vi.fn();
    function App() {
      const [layout, setLayout] = useState<LayoutNode>(() => (direction === 'row' ? row : column)(0.5, leaf('a'), leaf('b')));
      return <DockLayout layout={layout} onLayoutChange={next => { updates(next); setLayout(next); }} renderPanel={id => <span>{id}</span>}
        getPanelMinimumSize={id => ({ width: id === 'a' ? 300 : 100, height: id === 'a' ? 300 : 100 })} />;
    }
    render(<App />);
    expect(Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')!.get).not.toHaveBeenCalled();
    expect(Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')!.get).not.toHaveBeenCalled();
    environment.resize(604, 604);
    const separator = screen.getByRole('separator');
    expect(separator.getAttribute('aria-valuemin')).toBe('50'); expect(separator.getAttribute('aria-valuemax')).toBe('83');
    expect(updates).not.toHaveBeenCalled();
    fireEvent.keyDown(separator, { key: 'End' });
    expect(updates).toHaveBeenCalledOnce(); expect(updates.mock.calls[0][0].ratio).toBeCloseTo(5 / 6);
    fireEvent.keyDown(separator, { key: 'Home' });
    expect(updates.mock.calls.at(-1)![0].ratio).toBeCloseTo(0.5);
  });

  it('compresses and restores on viewport changes without saving or remounting panels', () => {
    const environment = geometry(604, 400), updates = vi.fn(), mounts = vi.fn(), releases = vi.fn();
    function Panel() { useEffect(() => { mounts(); return releases; }, []); return <span>Content</span>; }
    const result = render(<DockLayout layout={row(0.5, leaf('a'), leaf('b'))} onLayoutChange={updates} renderPanel={() => <Panel />}
      getPanelMinimumSize={id => ({ width: id === 'a' ? 200 : 100 })} />);
    environment.resize(604, 400);
    environment.resize(154, 400); environment.flush();
    expect(result.container.querySelector('[data-dock-minimum-compressed="true"]')).not.toBeNull();
    expect(screen.getByRole('separator').getAttribute('aria-disabled')).toBe('true');
    fireEvent.keyDown(screen.getByRole('separator'), { key: 'Home' });
    environment.resize(604, 400); environment.flush();
    expect(result.container.querySelector('[data-dock-minimum-compressed]')).toBeNull();
    expect(screen.getByRole('separator').getAttribute('aria-valuenow')).toBe('50');
    expect(updates).not.toHaveBeenCalled(); expect(mounts).toHaveBeenCalledTimes(2); expect(releases).not.toHaveBeenCalled();
    environment.resize(300, 400); expect(environment.frames.size).toBeGreaterThan(0);
    result.unmount();
    expect(environment.frames.size).toBe(0); expect(environment.observers.every(observer => observer.disconnect.mock.calls.length === 1)).toBe(true);
  });

  it('does not let an in-flight drag overwrite a viewport or minimum-size update', () => {
    const environment = geometry(604, 400), updates = vi.fn();
    const result = render(<DockLayout layout={row(0.5, leaf('a'), leaf('b'))} onLayoutChange={updates} renderPanel={id => <span>{id}</span>}
      getPanelMinimumSize={() => ({ width: 100 })} />);
    environment.resize(604, 400);
    const separator = screen.getByRole('separator');
    fireEvent.pointerDown(separator, { button: 0, pointerId: 1, clientX: 0 });
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 100 }); environment.flush();
    environment.resize(154, 400); environment.flush();
    fireEvent.pointerUp(document, { pointerId: 1, clientX: 100 });
    expect(updates).not.toHaveBeenCalled();
    expect(result.container.querySelector('[data-dock-minimum-compressed]')).not.toBeNull();
    expect(document.body.hasAttribute('data-dock-resizing')).toBe(false);
  });

  it('does not observe the split container when no panel declares a constraint', () => {
    const environment = geometry(604, 400);
    const view = render(<DockLayout layout={row(0.5, leaf('a'), leaf('b'))} onLayoutChange={() => {}} renderPanel={id => <span>{id}</span>} />);
    const split = view.container.querySelector('[data-dock-pane]')!.parentElement;
    expect(split).toBeTruthy();
    expect(environment.observers.some(observer => observer.element === split)).toBe(false);
  });
});
