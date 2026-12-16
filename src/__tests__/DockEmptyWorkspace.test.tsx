/** Checks that dock empty workspace adds the first panel through the normal callback and recovers after the last panel closes. */

import React, { useRef, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { createDockLeaf as leaf } from '../DockTree';
import { DockLayout } from './legacy/DockLayout';
import { PanelCloseGuardProvider, useDockController, type DragCtx, type LayoutNode } from '../react';

afterEach(cleanup);

it('adds the first panel through the normal callback and recovers after the last panel closes', () => {
  function App() {
    const [layout, setLayout] = useState<LayoutNode>(() => leaf([]));
    return <DockLayout layout={layout} onLayoutChange={setLayout} renderPanel={id => <span>{id} content</span>}
      onAddPanel={(_, add) => add('editor')} />;
  }
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Add panel' }));
  expect(screen.getByRole('tab', { name: 'editor' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Close tab' }));
  expect(screen.queryByRole('tab')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Add panel' }));
  expect(screen.getByRole('tab', { name: 'editor' })).toBeTruthy();
});

it('allows the empty-root anchor but continues rejecting a missing nonempty target', () => {
  let actions: DragCtx, latest: LayoutNode;
  function App() {
    const [layout, setLayout] = useState<LayoutNode>(() => leaf([])); latest = layout;
    const rootRef = useRef<HTMLDivElement>(null);
    actions = useDockController({ layout, onLayoutChange: setLayout, rootRef }).dragValue;
    return <div ref={rootRef} />;
  }
  render(<PanelCloseGuardProvider><App /></PanelCloseGuardProvider>);
  act(() => actions.addNewPanel('', 'first'));
  expect(latest!).toMatchObject({ tabs: ['first'], activeTab: 'first' });
  const previous = latest!;
  act(() => actions.addNewPanel('missing', 'second'));
  expect(latest!).toBe(previous);
});
