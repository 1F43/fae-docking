/** Checks that dock performance skips unchanged groups, ignores active-tab no-ops, and reuses unchanged minimums. */

import React, { useEffect, useRef, useState } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDockLeaf as leaf, createDockRow as row, createDockColumn as column } from '../DockTree';
import { DockLayout } from './legacy/DockLayout';
import { PanelCloseGuardProvider, useDockController, usePanelInstanceRegistry, usePanelVisibility,
  type DragCtx, type LayoutNode, type PanelInstanceStore } from '../react';
import { useDockLayoutMembership } from '../react/useDockLayoutMembership';
import { createMinimumSizeLookup } from '../splitter/minimumSizes';

afterEach(cleanup);

describe('isolated dock updates', () => {
  it('skips unchanged groups, ignores active-tab no-ops, and reuses unchanged minimums', () => {
    const headers = vi.fn(), panels = vi.fn(), minimums = vi.fn(() => ({ width: 100 })), writes = vi.fn();
    const renderPanel = (id: string) => { panels(id); return <span>{id} content</span>; };
    function App() {
      const [layout, setLayout] = useState<LayoutNode>(() => row(0.5, leaf(['a', 'b']), column(0.5, leaf('c'), leaf('d'))));
      return <DockLayout layout={layout} onLayoutChange={next => { writes(next); setLayout(next); }} renderPanel={renderPanel}
        renderHeader={headers} getPanelMinimumSize={minimums} />;
    }
    const result = render(<App />);
    headers.mockClear(); panels.mockClear(); minimums.mockClear();
    result.rerender(<App />);
    expect(headers).not.toHaveBeenCalled(); expect(panels).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'a' }), { key: 'End' });
    expect(headers.mock.calls).toEqual([['b']]); expect(panels).not.toHaveBeenCalled(); expect(minimums).not.toHaveBeenCalled();
    headers.mockClear();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'b' }), { key: 'Enter' });
    expect(headers).not.toHaveBeenCalled(); expect(writes).toHaveBeenCalledTimes(1);
  });

  it('updates renderer closures without republishing panel content through every header', () => {
    const headers = vi.fn();
    const layout = row(0.5, leaf('a'), leaf('b'));
    function App({ text }: { text: string }) {
      return <DockLayout layout={layout} onLayoutChange={() => {}} renderHeader={headers} renderPanel={id => <span>{id}:{text}</span>} />;
    }
    const result = render(<App text="before" />);
    headers.mockClear(); result.rerender(<App text="after" />);
    expect(screen.getByText('a:after')).toBeTruthy(); expect(screen.getByText('b:after')).toBeTruthy();
    expect(headers).not.toHaveBeenCalled();
  });

  it('preserves ordinary panel rendering and propagates changed props, refs, and context', () => {
    const Context = React.createContext('first');
    const renders = vi.fn(), click = vi.fn(), firstRef = vi.fn(), secondRef = vi.fn();
    let externalValue = 'before';
    const layout = leaf('a');
    function Panel({ value, onClick, inputRef }: { value: string; onClick: () => void; inputRef: React.Ref<HTMLInputElement> }) {
      renders(); const context = React.useContext(Context);
      return <><button onClick={onClick}>{value}:{context}</button><input ref={inputRef} /><span>{externalValue}</span></>;
    }
    function App({ value, context, inputRef }: { value: string; context: string; inputRef: React.Ref<HTMLInputElement> }) {
      return <Context.Provider value={context}><DockLayout layout={layout} onLayoutChange={() => {}}
        renderPanel={() => <Panel value={value} onClick={click} inputRef={inputRef} />} /></Context.Provider>;
    }
    const result = render(<App value="a" context="first" inputRef={firstRef} />);
    renders.mockClear();
    externalValue = 'after';
    result.rerender(<App value="a" context="first" inputRef={firstRef} />);
    expect(renders).toHaveBeenCalledOnce();
    expect(screen.getByText('after')).toBeTruthy();
    result.rerender(<App value="b" context="second" inputRef={secondRef} />);
    fireEvent.click(screen.getByText('b:second'));
    expect(click).toHaveBeenCalledOnce(); expect(secondRef).toHaveBeenCalledWith(expect.any(HTMLInputElement));
    expect(firstRef.mock.calls.at(-1)?.[0]).toBe(null);
    result.rerender(<App value="b" context="third" inputRef={secondRef} />);
    expect(screen.getByText('b:third')).toBeTruthy();
  });

  it('keeps content and inactive controls out of header subscriptions', () => {
    let store!: PanelInstanceStore;
    const headers = vi.fn(), contents = vi.fn();
    function Panel({ id }: { id: string }) { store = usePanelInstanceRegistry(); contents(id); return <span>{id} content</span>; }
    const renderPanel = (id: string) => <Panel id={id} />;
    render(<DockLayout layout={leaf(['a', 'b'])} onLayoutChange={() => {}} renderPanel={renderPanel} renderHeader={headers} />);
    headers.mockClear(); contents.mockClear();
    act(() => store.registerHeaderControls('b', <button>Hidden controls</button>));
    expect(headers).not.toHaveBeenCalled(); expect(contents).not.toHaveBeenCalled();
    act(() => store.registerTitle('b', 'New title'));
    expect(headers).toHaveBeenCalledOnce(); expect(contents).not.toHaveBeenCalled();
    expect(screen.getByRole('tab', { name: 'New title' })).toBeTruthy();
  });

  it('commits nested split changes without replacing the root or unrelated branches', () => {
    let current!: LayoutNode;
    const untouched = leaf('a');
    function App() {
      const [layout, setLayout] = useState<LayoutNode>(() => row(0.5, untouched, column(0.5, leaf('b'), leaf('c'))));
      current = layout;
      return <DockLayout layout={layout} onLayoutChange={setLayout} renderPanel={id => <span>{id}</span>} />;
    }
    render(<App />);
    fireEvent.keyDown(screen.getAllByRole('separator').find(element => element.getAttribute('aria-orientation') === 'horizontal')!, { key: 'ArrowDown' });
    expect(current).toMatchObject({ type: 'split', direction: 'row', ratio: 0.5, second: { direction: 'column', ratio: 0.52 } });
    expect(current.type === 'split' && current.first).toBe(untouched);
  });
});

describe('optional lazy mounting', () => {
  it('defers factories and effects, retains visited state, and releases closed or destroyed panels', async () => {
    const factories = vi.fn(), mounts = vi.fn(), releases = vi.fn();
    let store!: PanelInstanceStore;
    function Panel({ id }: { id: string }) {
      store = usePanelInstanceRegistry();
      const [count, setCount] = useState(0), visible = usePanelVisibility();
      useEffect(() => { mounts(id); return () => { releases(id); }; }, [id]);
      return <button data-visible={visible} onClick={() => setCount(count + 1)}>{id}:{count}</button>;
    }
    const renderPanel = (id: string) => { factories(id); return <Panel id={id} />; };
    function App({ visible }: { visible: boolean }) {
      const [layout, setLayout] = useState<LayoutNode>(() => leaf(['a', 'b', 'never-visited']));
      return <DockLayout layout={layout} onLayoutChange={setLayout} renderPanel={renderPanel} isVisible={visible} lazyMount />;
    }
    const result = render(<App visible={false} />);
    expect(factories).not.toHaveBeenCalled(); expect(mounts).not.toHaveBeenCalled();
    result.rerender(<App visible />);
    expect(factories.mock.calls).toEqual([['a']]);
    fireEvent.click(screen.getByText('a:0'));
    fireEvent.keyDown(screen.getByRole('tab', { name: 'a' }), { key: 'ArrowRight' });
    expect(factories.mock.calls).toEqual([['a'], ['b']]);
    expect(screen.getByText('a:1').getAttribute('data-visible')).toBe('false');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'b' }), { key: 'Home' });
    expect(screen.getByText('a:1').getAttribute('data-visible')).toBe('true');
    expect(mounts.mock.calls).toEqual([['a'], ['b']]);
    fireEvent.click(screen.getByLabelText('Show panel as dialog'));
    fireEvent.click(screen.getByLabelText('Dock panel'));
    expect(mounts).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByLabelText('Close tab'));
    expect(releases.mock.calls).toEqual([['a']]);
    result.unmount(); await act(async () => { await Promise.resolve(); });
    expect(releases.mock.calls).toEqual([['a'], ['b']]);
    expect(store.getDiagnostics()).toEqual({ entries: 0, subscriptionKeys: 0, subscribers: 0 });
  });
});

describe('bounded derived layout data', () => {
  it('reuses membership for metadata edits and fully validates new structure', () => {
    const a = leaf(['a', 'b']), b = leaf('c'), layout = row(0.5, a, b);
    const hook = renderHook(({ layout }) => useDockLayoutMembership(layout).panelIds, { initialProps: { layout: layout as LayoutNode } });
    const ids = hook.result.current;
    hook.rerender({ layout: { ...layout, first: { ...a, activeTab: 'b' } } });
    expect(hook.result.current).toBe(ids);
    hook.rerender({ layout: { ...layout, first: leaf(['a', 'b', 'new']) } });
    expect(hook.result.current).toEqual(['a', 'b', 'new', 'c']);
    expect(() => hook.rerender({ layout: { ...layout, first: { ...a, activeTab: 'missing' } } })).toThrow(/Active tab/);
  });

  it('does not let duplicate nodes, cycles, or invalid ratios bypass cached validation', () => {
    for (const makeInvalid of [
      (layout: any) => ({ ...layout, second: layout.first }),
      (layout: any) => { const cyclic = { ...layout }; cyclic.second = cyclic; return cyclic; },
      (layout: any) => ({ ...layout, ratio: 2 }),
    ]) {
      const layout = row(0.5, leaf('a'), leaf('b'));
      const hook = renderHook(({ layout }) => useDockLayoutMembership(layout).panelIds, { initialProps: { layout: layout as LayoutNode } });
      expect(() => hook.rerender({ layout: makeInvalid(layout) })).toThrow();
      hook.unmount();
    }
    const empty = leaf<string>([]), layout = row(0.5, empty, leaf<string>([]));
    const hook = renderHook(({ layout }) => useDockLayoutMembership(layout).panelIds, { initialProps: { layout: layout as LayoutNode } });
    expect(() => hook.rerender({ layout: { ...layout, second: empty } })).toThrow(/cyclic/);
  });

  it('renders a repaired layout instead of throwing for duplicate panel IDs', () => {
    const duplicated = row(0.5, leaf('a'), leaf(['a', 'b'], 'a'));
    const hook = renderHook(({ layout }) => useDockLayoutMembership(layout), { initialProps: { layout: duplicated as LayoutNode } });
    expect(hook.result.current.panelIds).toEqual(['a', 'b']);
    expect(hook.result.current.layout).toEqual(row(0.5, leaf('a'), leaf('b')));
  });

  it('reuses minimums by immutable tab membership and invalidates changed requirements', () => {
    const a = leaf(['a', 'b']), b = leaf('c'), resolve = vi.fn(() => ({ width: 120, height: 80 }));
    const lookup = createMinimumSizeLookup(resolve, new Set());
    lookup.get(row(0.5, a, b)); expect(resolve).toHaveBeenCalledTimes(3);
    expect(lookup.get({ ...a, activeTab: 'b' })).toEqual({ width: 120, height: 80 });
    lookup.get(row(0.7, a, b)); expect(resolve).toHaveBeenCalledTimes(3);
    const updated = createMinimumSizeLookup(() => ({ width: 300 }), new Set());
    expect(updated.get(a)?.width).toBe(300);
    expect(createMinimumSizeLookup(resolve, new Set(['a'])).get(a)?.height).toBeLessThan(80);
  });
});

it('closes a group in one metadata operation while preserving protected tabs and unaffected branches', () => {
  let actions!: DragCtx, latest!: LayoutNode;
  const onClosed = vi.fn(), onCloseBlocked = vi.fn(), selectTabs = vi.fn((node, tabs) => ({ ...node, tabs,
    tabNames: Object.fromEntries(tabs.map((id: string) => [id, node.tabNames[id]])) }));
  const untouched = leaf('other');
  function Harness() {
    const [layout, setLayout] = useState<LayoutNode>(() => row(0.5, leaf(['a', 'keep', 'b'], 'a', { tabNames: { a: 'A', keep: 'Keep', b: 'B' } }), untouched));
    latest = layout;
    const rootRef = useRef<HTMLDivElement>(null);
    actions = useDockController({ layout, onLayoutChange: setLayout, rootRef,
      policy: { canClose: id => id !== 'keep', onClosed, onCloseBlocked, selectTabs } }).dragValue;
    return <div ref={rootRef} />;
  }
  render(<PanelCloseGuardProvider><Harness /></PanelCloseGuardProvider>);
  act(() => actions.closeLeaf('a'));
  expect(selectTabs).toHaveBeenCalledOnce(); expect(onClosed.mock.calls).toEqual([['a'], ['b']]);
  expect(onCloseBlocked.mock.calls).toEqual([[{ closed: 2, blocked: 1, reason: null }]]);
  expect(latest).toMatchObject({ first: { tabs: ['keep'], activeTab: 'keep', tabNames: { keep: 'Keep' } } });
  expect(latest.type === 'split' && latest.second).toBe(untouched);
});
