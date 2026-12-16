/** Checks that docking lifecycle cancels a tab rename on Escape and commits it on Enter. */

import React, { useEffect, useRef, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDockLeaf as leaf, createDockRow as row, collectDockTabIds } from '../DockTree';
import { DockLayout } from './legacy/DockLayout';
import { PanelInstanceStore, Splitter, usePanelVisibility, PanelCloseGuardProvider, useDockController,
  usePanelInstanceRegistry, type DragCtx, type LayoutNode } from '../react';

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('standalone docking', () => {
  it('cancels a tab rename on Escape and commits it on Enter', () => {
    const onLayoutChange = vi.fn();
    render(<DockLayout layout={leaf('a')} onLayoutChange={onLayoutChange} labels={{ a: 'Alpha' }} renderPanel={() => null} />);
    fireEvent.doubleClick(screen.getByRole('tab'));
    fireEvent.change(screen.getByLabelText('Tab name'), { target: { value: 'Discarded' } });
    fireEvent.keyDown(screen.getByLabelText('Tab name'), { key: 'Escape' });
    expect(screen.queryByLabelText('Tab name')).toBeNull();
    expect(onLayoutChange).not.toHaveBeenCalled();
    expect(screen.getByRole('tab').textContent).toBe('Alpha');
    fireEvent.doubleClick(screen.getByRole('tab'));
    fireEvent.change(screen.getByLabelText('Tab name'), { target: { value: 'Kept' } });
    fireEvent.keyDown(screen.getByLabelText('Tab name'), { key: 'Enter' });
    expect(onLayoutChange).toHaveBeenCalledOnce();
    expect(onLayoutChange.mock.calls[0][0]).toMatchObject({ tabNames: { a: 'Kept' } });
  });
  it('survives StrictMode replay and clears the store when its owning workspace is destroyed', async () => {
    let store: PanelInstanceStore;
    function Panel() { store = usePanelInstanceRegistry(); return <span>Strict panel</span>; }
    const result = render(<React.StrictMode><DockLayout layout={leaf('a')} onLayoutChange={() => {}} renderPanel={() => <Panel />} /></React.StrictMode>);
    expect(screen.getByText('Strict panel')).toBeTruthy(); expect(store!.getDiagnostics().entries).toBe(1);
    result.unmount(); await act(async () => { await Promise.resolve(); });
    expect(store!.getDiagnostics()).toEqual({ entries: 0, subscriptionKeys: 0, subscribers: 0 });
  });
  it('keeps hidden panels mounted, preserves state through a merge, and releases only on close', () => {
    const mounts: Record<string, number> = {}, releases: Record<string, number> = {};
    function Panel({ id }: { id: string }) {
      const [count, setCount] = useState(0); const visible = usePanelVisibility();
      useEffect(() => { mounts[id] = (mounts[id] ?? 0) + 1; return () => { releases[id] = (releases[id] ?? 0) + 1; }; }, [id]);
      return <button data-testid={id} data-visible={String(visible)} onClick={() => setCount(count + 1)}>{id}:{count}</button>;
    }
    function App() {
      const [layout, setLayout] = useState<LayoutNode>(() => row(0.5, leaf(['a', 'hidden']), leaf('b')));
      return <DockLayout layout={layout} onLayoutChange={setLayout} renderPanel={id => <Panel id={id} />} />;
    }
    const result = render(<App />);
    expect(mounts).toEqual({ a: 1, hidden: 1, b: 1 });
    expect(screen.getByTestId('hidden').getAttribute('data-visible')).toBe('false');
    fireEvent.click(screen.getByTestId('a'));
    const handles = screen.getAllByLabelText('Drag panel');
    expect(handles[0].getAttribute('data-ui-tooltip')).toBe('Drag panel');
    expect(handles[0].hasAttribute('title')).toBe(false);
    fireEvent.pointerDown(handles[0], { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 30, clientY: 30 });
    const merge = result.container.querySelector('[data-dock-header-merge-target]');
    expect(merge).not.toBeNull();
    fireEvent.pointerUp(merge!, { pointerId: 1, clientX: 100, clientY: 50 });
    expect(screen.getByTestId('a').textContent).toBe('a:1');
    expect(mounts).toEqual({ a: 1, hidden: 1, b: 1 });
    expect(releases).toEqual({});
    fireEvent.click(screen.getByLabelText('Close tab'));
    expect(releases.a).toBe(1);
    expect(releases.b).toBeUndefined();
    result.unmount();
    expect(releases).toEqual({ a: 1, b: 1, hidden: 1 });
  });

  it('supports keyboard activation and resizing without a pointer', () => {
    function App() {
      const [layout, setLayout] = useState<LayoutNode>(() => row(0.5, leaf(['a', 'b']), leaf('c')));
      return <DockLayout layout={layout} onLayoutChange={setLayout} renderPanel={id => <span>{id} content</span>} />;
    }
    render(<App />);
    fireEvent.keyDown(screen.getByRole('tab', { name: 'a' }), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'b' }).getAttribute('aria-selected')).toBe('true');
    const separator = screen.getByRole('separator');
    fireEvent.keyDown(separator, { key: 'ArrowRight' });
    expect(screen.getByRole('separator').getAttribute('aria-valuenow')).toBe('52');
  });

  it('publishes entry changes only to subscribers for that panel and prunes all closed IDs', () => {
    const store = new PanelInstanceStore();
    const calls = Array.from({ length: 100 }, () => vi.fn());
    const releases = calls.map((fn, i) => store.subscribe(String(i), fn));
    for (let i = 0; i < 100; i++) store.registerTitle(String(i), `Panel ${i}`);
    calls.forEach(fn => fn.mockClear());
    store.registerTitle('50', 'Updated');
    expect(calls.reduce((sum, fn) => sum + fn.mock.calls.length, 0)).toBe(1);
    expect(calls[50]).toHaveBeenCalledOnce();
    store.retain([]); releases.forEach(fn => fn());
    expect(store.getDiagnostics()).toEqual({ entries: 0, subscriptionKeys: 0, subscribers: 0 });
  });

  it('moves a live panel into a dialog and back without remounting', () => {
    let mounts = 0;
    function Panel() { useEffect(() => { mounts++; }, []); const [value, setValue] = useState(0); return <button onClick={() => setValue(value + 1)}>Value {value}</button>; }
    const result = render(<DockLayout layout={leaf('a')} onLayoutChange={() => {}} renderPanel={() => <Panel />} />);
    fireEvent.click(screen.getByText('Value 0'));
    fireEvent.click(screen.getByLabelText('Show panel as dialog'));
    expect(screen.getByRole('dialog').contains(screen.getByText('Value 1'))).toBe(true);
    fireEvent.click(screen.getByLabelText('Dock panel'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(result.container.contains(screen.getByText('Value 1'))).toBe(true); expect(mounts).toBe(1);
  });

  it('does not lose a source tab when a drop target disappears, and commits sequential operations against the latest tree', () => {
    let actions: DragCtx, latest: LayoutNode;
    function Harness() {
      const [layout, setLayout] = useState<LayoutNode>(() => row(0.5, leaf('a'), leaf('b')));
      latest = layout;
      const rootRef = useRef<HTMLDivElement>(null);
      const controller = useDockController({ layout, onLayoutChange: setLayout, rootRef });
      actions = controller.dragValue;
      return <div ref={rootRef} />;
    }
    render(<PanelCloseGuardProvider><Harness /></PanelCloseGuardProvider>);
    act(() => { actions.startTabDrag('a'); actions.dropOnSide('missing', 'right'); });
    expect(collectDockTabIds(latest!)).toEqual(['a', 'b']);
    act(() => { actions.addNewPanel('a', 'c'); actions.addNewPanel('a', 'd'); });
    expect(collectDockTabIds(latest!)).toEqual(['a', 'c', 'd', 'b']);
  });
});

describe('resize ownership', () => {
  it('does not overwrite layout metadata published during a resize gesture', () => {
    let latest: LayoutNode;
    function App() {
      const [layout, setLayout] = useState<LayoutNode>(() => row(0.5, leaf('a'), leaf('b')));
      latest = layout;
      return <><button onClick={() => setLayout(current => current.type === 'split' ? { ...current, first: { ...leaf('a'), tabNames: { a: 'Updated while dragging' } } } : current)}>Publish metadata</button>
        <DockLayout layout={layout} onLayoutChange={setLayout} renderPanel={id => <span>{id}</span>} /></>;
    }
    render(<App />);
    const separator = screen.getByRole('separator');
    fireEvent.pointerDown(separator, { button: 0, pointerId: 4, clientX: 0 });
    fireEvent.pointerMove(document, { pointerId: 4, clientX: 80 });
    fireEvent.click(screen.getByText('Publish metadata'));
    fireEvent.pointerUp(document, { pointerId: 4, clientX: 80 });
    expect(latest!).toMatchObject({ ratio: 0.5, first: { tabNames: { a: 'Updated while dragging' } } });
    expect(document.body.hasAttribute('data-dock-resizing')).toBe(false);
  });
  it('flushes the final preview before commit and cancels queued frames/listeners on unmount', () => {
    let id = 0;
    const frames = new Map<number, FrameRequestCallback>();
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(fn => { frames.set(++id, fn); return id; });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
    const events: string[] = [];
    const end = vi.fn();
    const result = render(<Splitter direction="vertical" ratio={0.5} getContainerSize={() => 100}
      onRatioPreview={r => events.push(`preview:${r}`)} onRatioCommit={r => events.push(`commit:${r}`)} onDragEnd={end} />);
    const separator = screen.getByRole('separator');
    fireEvent.pointerDown(separator, { button: 0, pointerId: 1, clientX: 0 });
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 10 });
    fireEvent.pointerUp(document, { pointerId: 1, clientX: 20 });
    expect(events).toEqual(['preview:0.7', 'commit:0.7']); expect(frames.size).toBe(0);
    fireEvent.pointerDown(separator, { button: 0, pointerId: 2, clientX: 0 });
    fireEvent.pointerMove(document, { pointerId: 2, clientX: 10 });
    result.unmount();
    expect(frames.size).toBe(0); expect(document.body.style.cursor).toBe('');
    fireEvent.pointerMove(document, { pointerId: 2, clientX: 40 }); fireEvent.pointerUp(document, { pointerId: 2, clientX: 40 });
    expect(events).toHaveLength(2); expect(end).toHaveBeenCalledTimes(2);
  });
});
