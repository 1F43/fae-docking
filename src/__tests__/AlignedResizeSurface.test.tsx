/** Checks that aligned resize surface limits separator visibility styling to docking boundaries, including splitters inside panels. */

import React, { useEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { createDockLeaf as leaf, createDockRow as row, createDockColumn as column } from '../DockTree';
import { DockLayout } from './legacy/DockLayout';
import { type LayoutNode } from '../react';
import { Splitter } from '../react/Splitter';
import { readFileSync } from 'node:fs';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('limits separator visibility styling to docking boundaries, including splitters inside panels', () => {
  const environment = geometry();
  const css = readFileSync('src/styles/splitter.css', 'utf8');
  const view = render(<><style>{css}</style><DockLayout layout={row(0.5, leaf('a'), leaf('b'))}
    onLayoutChange={() => {}} renderPanel={() => <Splitter direction="vertical" getContainerSize={() => 300} />} /></>);
  environment.flush(); environment.flush();
  const docking = view.container.querySelector<HTMLElement>('[data-dock-boundary]')!;
  const internal = view.container.querySelectorAll<HTMLElement>('.dock-splitter:not([data-dock-boundary])');
  expect(internal).toHaveLength(2);
  expect(getComputedStyle(docking.firstElementChild!).opacity).toBe('0');
  internal.forEach(element => {
    expect(getComputedStyle(element.firstElementChild!).opacity).not.toBe('0');
    expect((element.firstElementChild as HTMLElement).style.background).toContain('--border-color');
  });
  expect((docking.firstElementChild as HTMLElement).style.background).toContain('--splitter-active-color');
});

function geometry(width = 804, height = 604) {
  const rect = (element: HTMLElement): DOMRect => {
    if (element.hasAttribute('data-dock-layout')) return new DOMRect(0, 0, width, height);
    const parent = element.parentElement;
    if (!parent) return new DOMRect();
    const outer = rect(parent);
    if (!element.hasAttribute('data-dock-pane') && !element.hasAttribute('data-resize')) return outer;
    const vertical = parent.style.flexDirection === 'row';
    const children = Array.from(parent.children) as HTMLElement[];
    const available = (vertical ? outer.width : outer.height) - children.filter(child => child.hasAttribute('data-resize')).length * 4;
    const weights = children.map(child => child.hasAttribute('data-dock-pane') ? parseFloat(child.style.flex) : 0);
    const sum = weights.reduce((a, b) => a + b, 0);
    let offset = 0;
    for (let i = 0; i < children.length; i++) {
      const size = weights[i] ? available * weights[i] / sum : 4;
      if (children[i] === element) return vertical ? new DOMRect(outer.x + offset, outer.y, size, outer.height) : new DOMRect(outer.x, outer.y + offset, outer.width, size);
      offset += size;
    }
    return outer;
  };
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function(this: HTMLElement) { return rect(this); });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function(this: HTMLElement) { return rect(this).width; });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function(this: HTMLElement) { return rect(this).height; });
  let id = 0;
  const frames = new Map<number, FrameRequestCallback>();
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++id, callback); return id; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(frame => { frames.delete(frame); });
  const flush = () => act(() => { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(0)); });
  return { frames, flush };
}

it.each(['row', 'column'] as const)('distinguishes unchanged and changed pixel constraints during an active %s resize', direction => {
  const environment = geometry(), writes = vi.fn();
  const main = direction === 'row' ? row : column, axis = direction === 'row' ? 'clientX' : 'clientY';
  let publishMinimums: () => void = () => {};
  let changeMinimums: () => void = () => {};
  function App() {
    const [layout, setLayout] = useState<LayoutNode>(() => main(0.5, leaf('a'), leaf('b')));
    const [revision, setRevision] = useState(0);
    const [minimum, setMinimum] = useState(100);
    publishMinimums = () => setRevision(value => value + 1);
    changeMinimums = () => setMinimum(150);
    const minimums = React.useCallback(() => ({ width: minimum, height: minimum }), [revision, minimum]);
    return <DockLayout layout={layout} onLayoutChange={next => { writes(next); setLayout(next); }}
      renderPanel={id => <div>{id}</div>} getPanelMinimumSize={minimums} />;
  }
  const view = render(<App />); environment.flush(); environment.flush();
  const separator = view.container.querySelector<HTMLElement>('[data-dock-boundary]')!;
  fireEvent.pointerDown(separator, { button: 0, pointerId: 1, [axis]: 0 });
  fireEvent.pointerMove(document, { pointerId: 1, [axis]: 50 }); environment.flush();
  act(() => publishMinimums()); environment.flush();
  fireEvent.pointerUp(document, { pointerId: 1, [axis]: 100 }); environment.flush();
  expect(writes).toHaveBeenCalledOnce();
  expect(writes.mock.calls[0][0].ratio).toBeCloseTo(0.5 + 100 / (direction === 'row' ? 800 : 600));
  fireEvent.pointerDown(separator, { button: 0, pointerId: 2, [axis]: 0 });
  fireEvent.pointerMove(document, { pointerId: 2, [axis]: 20 }); environment.flush();
  act(() => changeMinimums()); environment.flush();
  fireEvent.pointerUp(document, { pointerId: 2, [axis]: 40 }); environment.flush();
  expect(writes).toHaveBeenCalledOnce();
});

it('discovers grips on initial mount, preserves live panels, and removes the group after an independent resize', () => {
  const environment = geometry(), writes = vi.fn(), mounts = vi.fn(), releases = vi.fn();
  function Panel({ id }: { id: string }) {
    const [count, setCount] = useState(0);
    useEffect(() => { mounts(id); return () => releases(id); }, [id]);
    return <button onClick={() => setCount(count + 1)}>{id}:{count}</button>;
  }
  const renderPanel = (id: string) => <Panel id={id} />;
  const minimums = (id: string) => ({ width: id === 'd' ? 350 : 100 });
  function App() {
    const [layout, setLayout] = useState<LayoutNode>(() => column(0.5, row(0.5, leaf('a'), leaf('b')), row(0.5, leaf('c'), leaf('d'))));
    return <DockLayout layout={layout} onLayoutChange={next => { writes(next); setLayout(next); }} renderPanel={renderPanel} getPanelMinimumSize={minimums} />;
  }
  const view = render(<App />); environment.flush(); environment.flush();
  const verticalGroup = () => screen.getAllByRole('separator', { name: 'Resize aligned panels together' }).find(element => element.getAttribute('aria-orientation') === 'vertical')!;
  fireEvent.click(screen.getByText('a:0'));
  const group = verticalGroup();
  const root = view.container.querySelector('[data-dock-layout]')!;
  expect(view.container.querySelectorAll('[data-proximate]')).toHaveLength(0);
  fireEvent.pointerMove(root, { clientX: 390, clientY: 70 });
  expect(group.parentElement!.hasAttribute('data-proximate')).toBe(true);
  fireEvent.pointerMove(root, { clientX: 100, clientY: 70 });
  expect(view.container.querySelectorAll('[data-proximate]')).toHaveLength(0);
  fireEvent.pointerDown(group, { button: 0, pointerId: 1, clientX: 402 });
  fireEvent.pointerMove(document, { pointerId: 1, clientX: 600 }); environment.flush();
  expect(writes).not.toHaveBeenCalled();
  const panes = Array.from(view.container.querySelectorAll<HTMLElement>('[data-dock-pane]'));
  const rightWidth = screen.getByText('d:0').closest<HTMLElement>('[data-dock-pane]')!.getBoundingClientRect().width;
  expect(rightWidth).toBeCloseTo(350);
  fireEvent.pointerUp(document, { pointerId: 1, clientX: 600 }); environment.flush();
  expect(writes).toHaveBeenCalledOnce(); expect(writes.mock.calls[0][0]).toMatchObject({ first: { ratio: 0.5625 }, second: { ratio: 0.5625 } });
  expect(screen.getByText('a:1')).toBeTruthy(); expect(mounts).toHaveBeenCalledTimes(4); expect(releases).not.toHaveBeenCalled();
  act(() => verticalGroup().focus());
  fireEvent.keyDown(verticalGroup(), { key: 'ArrowLeft' }); environment.flush();
  expect(document.activeElement).toBe(verticalGroup());
  const local = screen.getAllByRole('separator', { name: 'Resize panels' })[0];
  fireEvent.keyDown(local, { key: 'ArrowLeft' }); environment.flush();
  expect(verticalGroup()).toBeUndefined();
  expect(panes.every(pane => pane.isConnected)).toBe(true);
  view.unmount(); expect(environment.frames.size).toBe(0); expect(releases).toHaveBeenCalledTimes(4);
});

it.each(['row', 'column'] as const)('snaps a nearby %s panel edge into a shared resize boundary', direction => {
  const environment = geometry(), writes = vi.fn();
  const main = direction === 'row' ? row : column;
  const cross = direction === 'row' ? column : row;
  const axis = direction === 'row' ? 'clientX' : 'clientY';
  const layout = cross(0.5, main(0.5, leaf('a'), leaf('b')), main(0.53, leaf('c'), leaf('d')));
  function App() {
    const [current, setCurrent] = useState<LayoutNode>(layout);
    return <DockLayout layout={current} onLayoutChange={next => { writes(next); setCurrent(next); }} renderPanel={id => <div>{id}</div>} />;
  }
  const view = render(<App />); environment.flush(); environment.flush();
  const first = screen.getByRole('tab', { name: 'a' }).closest<HTMLElement>('[data-dock-pane]')!.nextElementSibling as HTMLElement;
  expect(first.getAttribute('data-resize')).toBeTruthy();
  const coordinate = direction === 'row' ? first.getBoundingClientRect().x + 2 : first.getBoundingClientRect().y + 2;
  const target = coordinate + (direction === 'row' ? 24 : 18);
  fireEvent.pointerDown(first, { button: 0, pointerId: 1, [axis]: coordinate });
  fireEvent.pointerMove(document, { pointerId: 1, [axis]: target - 7 }); environment.flush();
  fireEvent.pointerUp(document, { pointerId: 1, [axis]: target - 7 }); environment.flush(); environment.flush();
  expect(writes).toHaveBeenCalledOnce();
  expect(writes.mock.calls[0][0].first.ratio).toBeCloseTo(0.53);
  expect(screen.getAllByRole('separator', { name: 'Resize aligned panels together' })
    .some(element => element.getAttribute('aria-orientation') === (direction === 'row' ? 'vertical' : 'horizontal'))).toBe(true);
});

it.each(['row', 'column'] as const)('moves one continuous guide for a shared %s boundary and clears it on cancellation', direction => {
  const environment = geometry(), writes = vi.fn();
  const main = direction === 'row' ? row : column, cross = direction === 'row' ? column : row;
  const axis = direction === 'row' ? 'clientX' : 'clientY', orientation = direction === 'row' ? 'vertical' : 'horizontal';
  const layout = main(0.5, cross(0.5, leaf('a'), leaf('b')), cross(0.5, leaf('c'), leaf('d')));
  const view = render(<DockLayout layout={layout} onLayoutChange={writes} renderPanel={id => <div>{id}</div>} />);
  environment.flush(); environment.flush();
  const grip = () => screen.getAllByRole('separator', { name: 'Resize aligned panels together' })
    .find(element => element.getAttribute('aria-orientation') === orientation)!;
  const sections = () => Array.from(view.container.querySelectorAll<HTMLElement>(`.dock-local-separator[data-axis="${orientation}"]`));
  fireEvent.pointerDown(grip(), { button: 0, pointerId: 1, [axis]: 0 });
  fireEvent.pointerMove(document, { pointerId: 1, [axis]: 60 }); environment.flush();
  expect(sections()).toHaveLength(2);
  sections().forEach(element => {
    expect(element.style.transform).toBe('');
    expect(element.firstElementChild!.hasAttribute('data-active')).toBe(false);
  });
  const guides = view.container.querySelectorAll<HTMLElement>('.dock-aligned-grip[data-resizing] > .dock-group-guide');
  expect(guides).toHaveLength(1);
  expect(guides[0].style[direction === 'row' ? 'height' : 'width']).toBe(direction === 'row' ? '604px' : '804px');
  expect(parseFloat(guides[0].parentElement!.style.transform.split('(')[1])).toBeCloseTo(60);
  expect(writes).not.toHaveBeenCalled();
  fireEvent.keyDown(document, { key: 'Escape' }); environment.flush();
  sections().forEach(element => expect(element.style.transform).toBe(''));
  expect(view.container.querySelector('.dock-aligned-grip[data-resizing]')).toBeNull();
  fireEvent.pointerDown(grip(), { button: 0, pointerId: 2, [axis]: 0 });
  fireEvent.pointerMove(document, { pointerId: 2, [axis]: 60 }); environment.flush();
  const detached = sections();
  view.unmount();
  detached.forEach(element => {
    expect(element.style.transform).toBe('');
    expect(element.firstElementChild!.hasAttribute('data-active')).toBe(false);
  });
  expect(environment.frames.size).toBe(0);
});

it.each(['row', 'column'] as const)('keeps local sections when the adjacent panel cuts differ in a tall terminal layout (%s)', direction => {
  const environment = geometry(1920, 1440), writes = vi.fn();
  const main = direction === 'row' ? row : column, cross = direction === 'row' ? column : row;
  const axis = direction === 'row' ? 'clientX' : 'clientY';
  const initial = main(0.505083, cross(0.520030, leaf('a'), leaf('b')),
    main(0.778875, cross(0.619288, leaf('c'), leaf('d')), leaf('e')));
  function App() {
    const [layout, setLayout] = useState<LayoutNode>(initial);
    return <DockLayout layout={layout} onLayoutChange={next => { writes(next); setLayout(next); }} renderPanel={id => <div>{id}</div>} />;
  }
  const view = render(<App />); environment.flush(); environment.flush();
  const local = view.container.querySelectorAll<HTMLElement>('.dock-local-separator');
  expect(local).toHaveLength(2);
  const sizes = ['a', 'b', 'c', 'd', 'e'].map(id => screen.getByRole('tab', { name: id }).closest<HTMLElement>('[data-dock-pane]')!);
  const dimension = direction === 'row' ? 'width' : 'height';
  const original = sizes.map(element => element.getBoundingClientRect()[dimension]);
  const crossDimension = direction === 'row' ? 'height' : 'width';
  const adjoiningSize = sizes[2].getBoundingClientRect()[crossDimension];
  fireEvent.pointerDown(local[0].firstElementChild!, { button: 0, pointerId: 1, [axis]: 0 });
  fireEvent.pointerMove(document, { pointerId: 1, [axis]: 70 }); environment.flush();
  expect(parseFloat(sizes[0].style[dimension])).toBeCloseTo(original[0] + 70);
  expect(parseFloat(sizes[2].style[dimension])).toBeCloseTo(original[2] - 70);
  expect(sizes[0].getBoundingClientRect()[crossDimension]).toBeCloseTo(adjoiningSize);
  [1, 3, 4].forEach(index => expect(sizes[index].style[dimension]).toBe(''));
  fireEvent.pointerUp(document, { pointerId: 1, [axis]: 70 }); environment.flush();
  expect(writes).toHaveBeenCalledOnce();
  expect(screen.getByRole('tab', { name: 'a' }).closest<HTMLElement>('[data-dock-pane]')!.getBoundingClientRect()[crossDimension]).toBeCloseTo(adjoiningSize);
  [1, 3, 4].forEach(index => expect(screen.getByRole('tab', { name: ['a', 'b', 'c', 'd', 'e'][index] }).closest<HTMLElement>('[data-dock-pane]')!
    .getBoundingClientRect()[dimension]).toBeCloseTo(original[index]));
});

it.each(['row', 'column'] as const)('resizes one visible section of a shared %s parent without changing its neighbor', direction => {
  const environment = geometry(), writes = vi.fn(), mounts = vi.fn(), releases = vi.fn();
  const main = direction === 'row' ? row : column, cross = direction === 'row' ? column : row;
  const axis = direction === 'row' ? 'clientX' : 'clientY', size = direction === 'row' ? 800 : 600;
  function Panel({ id }: { id: string }) {
    const [count, setCount] = useState(0);
    useEffect(() => { mounts(); return releases; }, []);
    return <button onClick={() => setCount(count + 1)}>{id}:{count}</button>;
  }
  const renderPanel = (id: string) => <Panel id={id} />;
  function App() {
    const [layout, setLayout] = useState<LayoutNode>(() => main(0.5, cross(0.5, leaf('a'), leaf('c')), cross(0.5, leaf('b'), leaf('d'))));
    return <DockLayout layout={layout} onLayoutChange={next => { writes(next); setLayout(next); }} renderPanel={renderPanel} />;
  }
  const view = render(<App />); environment.flush(); environment.flush();
  fireEvent.click(screen.getByText('a:0'));
  const local = Array.from(view.container.querySelectorAll<HTMLElement>('.dock-local-separator'))
    .filter(element => element.getAttribute('data-axis') === (direction === 'row' ? 'vertical' : 'horizontal'));
  expect(local).toHaveLength(2);
  const separator = local[0].querySelector('[role="separator"]')!;
  fireEvent.pointerDown(separator, { button: 0, pointerId: 1, [axis]: 0 });
  fireEvent.pointerMove(document, { pointerId: 1, [axis]: 100 }); environment.flush();
  expect(writes).not.toHaveBeenCalled();
  const resized = screen.getByText('a:1').closest<HTMLElement>('[data-dock-pane]')!;
  const untouched = screen.getByText('c:0').closest<HTMLElement>('[data-dock-pane]')!;
  const dimension = direction === 'row' ? 'width' : 'height';
  expect(resized.style[dimension]).toBe(`${size / 2 + 100}px`);
  expect(untouched.style[dimension]).toBe('');
  fireEvent.keyDown(document, { key: 'Escape' }); environment.flush();
  expect(resized.style[dimension]).toBe(''); expect(writes).not.toHaveBeenCalled();
  const again = view.container.querySelector<HTMLElement>(`.dock-local-separator[data-axis="${direction === 'row' ? 'vertical' : 'horizontal'}"] [role="separator"]`)!;
  const parentOverflow = resized.parentElement!.style.overflow;
  const parentContain = resized.parentElement!.style.contain;
  fireEvent.pointerDown(again, { button: 0, pointerId: 2, [axis]: 0 });
  fireEvent.pointerMove(document, { pointerId: 2, [axis]: 100 }); environment.flush();
  fireEvent.pointerUp(document, { pointerId: 2, [axis]: 0 }); environment.flush();
  expect(resized.style[dimension]).toBe('');
  expect(resized.parentElement!.style.overflow).toBe(parentOverflow);
  expect(resized.parentElement!.style.contain).toBe(parentContain);
  expect(writes).not.toHaveBeenCalled();
  const finalSeparator = view.container.querySelector<HTMLElement>(`.dock-local-separator[data-axis="${direction === 'row' ? 'vertical' : 'horizontal'}"] [role="separator"]`)!;
  fireEvent.pointerDown(finalSeparator, { button: 0, pointerId: 3, [axis]: 0 });
  fireEvent.pointerUp(document, { pointerId: 3, [axis]: 100 }); environment.flush();
  expect(writes).toHaveBeenCalledOnce();
  const next = writes.mock.calls[0][0];
  expect(next.direction).toBe(direction === 'row' ? 'column' : 'row');
  expect(next.first.ratio).toBeCloseTo(0.5 + 100 / size); expect(next.second.ratio).toBe(0.5);
  expect(screen.getByText('a:1')).toBeTruthy(); expect(mounts).toHaveBeenCalledTimes(4); expect(releases).not.toHaveBeenCalled();
  view.unmount(); expect(environment.frames.size).toBe(0);
});

it.each(['row', 'column'] as const)('retains local edges through repeated resizes of unequal %s stacks with no matching cuts', direction => {
  const environment = geometry(1204, 1204), writes = vi.fn(), mounts = vi.fn(), releases = vi.fn();
  const main = direction === 'row' ? row : column, cross = direction === 'row' ? column : row;
  const orientation = direction === 'row' ? 'vertical' : 'horizontal';
  const axis = direction === 'row' ? 'clientX' : 'clientY';
  const dimension = direction === 'row' ? 'width' : 'height';
  const initial = main(0.5, cross(0.4, leaf('a'), leaf('b')),
    cross(0.3, leaf('c'), cross(0.5, leaf('d'), leaf('e'))));
  function Panel({ id }: { id: string }) {
    useEffect(() => { mounts(id); return () => releases(id); }, [id]);
    return <div>{id}</div>;
  }
  const renderPanel = (id: string) => <Panel id={id} />;
  function App() {
    const [layout, setLayout] = useState<LayoutNode>(initial);
    return <DockLayout layout={layout} onLayoutChange={next => { writes(next); setLayout(next); }} renderPanel={renderPanel}
      getPanelMinimumSize={() => ({ width: 100, height: 100 })} />;
  }
  const view = render(<App />); environment.flush(); environment.flush();
  const pane = (id: string) => screen.getByRole('tab', { name: id }).closest<HTMLElement>('[data-dock-pane]')!;
  const local = () => view.container.querySelectorAll<HTMLElement>(`.dock-local-separator[data-axis="${orientation}"] [role="separator"]`);
  expect(local()).toHaveLength(2);
  const before = ['a', 'b', 'c', 'd', 'e'].map(id => pane(id).getBoundingClientRect()[dimension]);
  fireEvent.pointerDown(local()[0], { button: 0, pointerId: 1, [axis]: 0 });
  fireEvent.pointerUp(document, { pointerId: 1, [axis]: 40 }); environment.flush(); environment.flush();
  expect(writes).toHaveBeenCalledOnce();
  expect(pane('a').getBoundingClientRect()[dimension]).toBeCloseTo(before[0] + 40);
  expect(pane('c').getBoundingClientRect()[dimension]).toBeCloseTo(before[2] - 40);
  expect(pane('b').getBoundingClientRect()[dimension]).toBeCloseTo(before[1]);
  expect(pane('d').getBoundingClientRect()[dimension]).toBeCloseTo(before[3]);
  expect(pane('e').getBoundingClientRect()[dimension]).toBeCloseTo(before[4]);
  for (let gesture = 0; gesture < 4; gesture++) {
    const edge = pane('a').nextElementSibling!;
    expect(edge.getAttribute('role')).toBe('separator');
    expect(edge.hasAttribute('data-segmented')).toBe(false);
    expect(edge.getAttribute('aria-disabled')).not.toBe('true');
    fireEvent.pointerDown(edge, { button: 0, pointerId: gesture + 2, [axis]: 0 });
    fireEvent.pointerUp(document, { pointerId: gesture + 2, [axis]: gesture % 2 ? -20 : 20 });
    environment.flush(); environment.flush();
    expect(pane('b').getBoundingClientRect()[dimension]).toBeCloseTo(before[1]);
  }
  expect(writes).toHaveBeenCalledTimes(5);
  expect(mounts).toHaveBeenCalledTimes(5);
  expect(releases).not.toHaveBeenCalled();
  view.unmount(); expect(environment.frames.size).toBe(0);
});

it.each([
  ['row', false], ['row', true], ['column', false], ['column', true],
] as const)('keeps the far panel of a nested %s stack fixed when dragging its adjoining edge (leading: %s)', (direction, leading) => {
  const environment = geometry(1204, 1204), writes = vi.fn();
  const main = direction === 'row' ? row : column, cross = direction === 'row' ? column : row;
  const orientation = direction === 'row' ? 'vertical' : 'horizontal';
  const axis = direction === 'row' ? 'clientX' : 'clientY', dimension = direction === 'row' ? 'width' : 'height';
  const nested = cross(0.5, leading ? main(0.5, leaf('orders'), leaf('watchlist')) : main(0.5, leaf('watchlist'), leaf('orders')), leaf('d'));
  const other = cross(0.5, leaf('a'), leaf('b'));
  const initial = leading ? main(0.5, other, nested) : main(0.5, nested, other);
  function App() {
    const [layout, setLayout] = useState<LayoutNode>(initial);
    return <DockLayout layout={layout} onLayoutChange={next => { writes(next); setLayout(next); }} renderPanel={id => <div>{id}</div>}
      getPanelMinimumSize={() => ({ width: 100, height: 100 })} />;
  }
  const view = render(<App />); environment.flush(); environment.flush();
  const pane = (id: string) => screen.getByRole('tab', { name: id }).closest<HTMLElement>('[data-dock-pane]')!;
  const before = ['a', 'b', 'orders', 'watchlist', 'd'].map(id => pane(id).getBoundingClientRect()[dimension]);
  const local = () => view.container.querySelector<HTMLElement>(`.dock-local-separator[data-axis="${orientation}"] [role="separator"]`)!;
  const originals = [pane('orders'), pane('watchlist')].map(element => element.style.flex);
  fireEvent.pointerDown(local(), { button: 0, pointerId: 1, [axis]: 0 });
  fireEvent.pointerMove(document, { pointerId: 1, [axis]: leading ? 40 : -40 }); environment.flush();
  fireEvent.keyDown(document, { key: 'Escape' }); environment.flush(); environment.flush();
  expect(writes).not.toHaveBeenCalled();
  expect([pane('orders'), pane('watchlist')].map(element => element.style.flex)).toEqual(originals);
  fireEvent.pointerDown(local(), { button: 0, pointerId: 2, [axis]: 0 });
  fireEvent.pointerUp(document, { pointerId: 2, [axis]: leading ? 500 : -500 }); environment.flush(); environment.flush();
  expect(writes).toHaveBeenCalledOnce();
  expect(pane('a').getBoundingClientRect()[dimension]).toBeCloseTo(before[0] + before[2] - 100);
  expect(pane('orders').getBoundingClientRect()[dimension]).toBeCloseTo(100);
  expect(pane('watchlist').getBoundingClientRect()[dimension]).toBeCloseTo(before[3]);
  expect(pane('b').getBoundingClientRect()[dimension]).toBeCloseTo(before[1]);
  expect(pane('d').getBoundingClientRect()[dimension]).toBeCloseTo(before[4]);
});
