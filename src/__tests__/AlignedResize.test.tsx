/** Checks that aligned resize requires independently resizable sections before exposing a single boundary as shared. */

import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDockLeaf as leaf, createDockRow as row, createDockColumn as column } from '../DockTree';
import { AlignedResizeRegistry, collectAlignedBoundaries, replaceResizeNodes, type BoundaryGeometry, type ResizeParticipant } from '../splitter/alignedResize';
import { AlignedResizeGrip, type MeasuredResizeGroup } from '../react/AlignedResizeGrip';
import type { LayoutNode } from '../react/types';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function segment(coordinate: number, start: number, end: number, vertical = true): BoundaryGeometry {
  return { coordinate, start, end, boundary: { vertical, element: document.createElement('div'), capture: () => null } };
}

describe('aligned boundary discovery', () => {
  it('requires independently resizable sections before exposing a single boundary as shared', () => {
    const parent = segment(200, 0, 600), local = segment(400, 0, 300);
    expect(collectAlignedBoundaries([parent, local])).toEqual([]);
    parent.localJunction = 181;
    expect(collectAlignedBoundaries([parent, local])).toEqual([{ segments: [parent], junction: 181 }]);
  });
  it('joins connected runs across separator gaps but excludes detached, crossing and misaligned edges', () => {
    const top = segment(200, 0, 200), bottom = segment(200.25, 204, 500), detached = segment(200, 550, 700);
    const crossing = segment(202, 0, 400, false), misaligned = segment(208, 504, 700);
    const groups = collectAlignedBoundaries([bottom, crossing, detached, top, misaligned]);
    expect(groups).toEqual([{ segments: [top, bottom], junction: 202 }]);
  });

  it('groups horizontal runs without merging collinear edges across a spanning panel', () => {
    const a = segment(100, 0, 150, false), b = segment(100, 154, 400, false);
    const c = segment(100, 600, 750, false), d = segment(100, 754, 900, false);
    expect(collectAlignedBoundaries([d, b, c, a]).map(group => group.segments)).toEqual([[a, b], [c, d]]);
  });

  it('rebuilds both branches atomically and retains unrelated nodes and metadata', () => {
    const a = row(0.5, leaf('a'), leaf('b')), b = row(0.5, leaf('c'), leaf('d')), untouched = leaf('e');
    const root = row(0.8, column(0.5, a, b), untouched);
    const next = replaceResizeNodes(root, new Map([[a, { ...a, ratio: 0.6 }], [b, { ...b, ratio: 0.7 }]]));
    expect(next).toMatchObject({ first: { first: { ratio: 0.6 }, second: { ratio: 0.7 } } });
    expect(next.type === 'split' && next.second).toBe(untouched);
    expect(replaceResizeNodes(root, new Map())).toBe(root);
  });
});

function fixture(vertical = true) {
  const registry = new AlignedResizeRegistry();
  const nodes = [row(0.5, leaf('a'), leaf('b')), row(0.5, leaf('c'), leaf('d'))];
  const layoutRef = { current: column(0.5, nodes[0], nodes[1]) as LayoutNode };
  const participants = nodes.map((node, i) => {
    let delta = 0;
    return { node, minDelta: -100, maxDelta: i ? 60 : 100,
      valid: vi.fn(() => true), preview: vi.fn((next: number) => { delta = next; }), restore: vi.fn(),
      replacement: () => ({ ...node, ratio: 0.5 + delta / (i ? 400 : 600) }),
    } satisfies ResizeParticipant;
  });
  const segments = participants.map((participant, i) => ({ ...segment(300, i * 204, i * 204 + 200, vertical),
    boundary: { element: document.createElement('div'), vertical, capture: vi.fn(() => participant) } }));
  const group: MeasuredResizeGroup = { segments, junction: 202, key: 1, x: 300, y: 202, extent: 1000, scale: 1, minRatio: 0.4, maxRatio: 0.56 };
  const commit = vi.fn((next: LayoutNode) => { layoutRef.current = next; }), notify = vi.fn();
  const view = render(<AlignedResizeGrip group={group} registry={registry} layoutRef={layoutRef} onLayoutChange={commit} onLayoutSizeChanged={notify} />);
  let id = 0;
  const frames = new Map<number, FrameRequestCallback>();
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++id, callback); return id; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(frame => { frames.delete(frame); });
  const flush = () => act(() => { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(0)); });
  return { registry, layoutRef, participants, segments, commit, notify, frames, flush, view, grip: screen.getByRole('separator') };
}

describe('aligned resize gestures', () => {
  it.each([true, false])('previews once per frame, clamps the shared delta and commits every branch once (vertical=%s)', vertical => {
    const f = fixture(vertical), axis = vertical ? 'clientX' : 'clientY';
    fireEvent.pointerDown(f.grip, { button: 0, pointerId: 1, [axis]: 300 });
    expect(f.grip.parentElement!.hasAttribute('data-resizing')).toBe(true);
    for (let delta = 1; delta <= 80; delta++) fireEvent.pointerMove(document, { pointerId: 1, [axis]: 300 + delta });
    expect(f.frames.size).toBe(1); f.flush();
    f.participants.forEach(participant => { expect(participant.preview).toHaveBeenCalledOnce(); expect(participant.preview.mock.calls[0][0]).toBeCloseTo(60); });
    expect(f.commit).not.toHaveBeenCalled();
    fireEvent.pointerUp(document, { pointerId: 1, [axis]: 380 });
    expect(f.commit).toHaveBeenCalledOnce(); expect(f.notify).toHaveBeenCalledOnce();
    expect(f.layoutRef.current).toMatchObject({ first: { ratio: 0.6 }, second: { ratio: 0.65 } });
    expect(f.frames.size).toBe(0); expect(f.registry.resizing).toBe(false);
    expect(document.body.hasAttribute('data-dock-resizing')).toBe(false);
    expect(f.grip.parentElement!.hasAttribute('data-resizing')).toBe(false);
  });

  it.each(['Escape', 'cancel', 'blur', 'unmount'])('restores all previews and releases listeners/frames on %s', action => {
    const f = fixture();
    fireEvent.pointerDown(f.grip, { button: 0, pointerId: 1, clientX: 300 });
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 330 }); f.flush();
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 340 });
    if (action === 'Escape') fireEvent.keyDown(document, { key: 'Escape' });
    else if (action === 'cancel') fireEvent.pointerCancel(document, { pointerId: 1 });
    else if (action === 'blur') fireEvent.blur(window);
    else f.view.unmount();
    expect(f.commit).not.toHaveBeenCalled(); f.participants.forEach(participant => expect(participant.restore).toHaveBeenCalledOnce());
    expect(f.frames.size).toBe(0); expect(document.body.style.cursor).toBe('');
    expect(f.registry.resizing).toBe(false); expect(document.body.hasAttribute('data-dock-resizing')).toBe(false);
    expect(f.grip.parentElement!.hasAttribute('data-resizing')).toBe(false);
    fireEvent.pointerUp(document, { pointerId: 1, clientX: 400 }); expect(f.commit).not.toHaveBeenCalled();
  });

  it.each(['layout', 'minimums', 'viewport'])('drops a gesture invalidated by %s without restarting it on the next sample', change => {
    const f = fixture();
    fireEvent.pointerDown(f.grip, { button: 0, pointerId: 1, clientX: 300 });
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 330 }); f.flush();
    if (change === 'layout') f.layoutRef.current = leaf('replacement');
    else if (change === 'minimums') f.participants[1].valid.mockReturnValue(false);
    if (change === 'viewport') f.registry.resized(); else f.registry.invalidate();
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 360 }); f.flush();
    fireEvent.pointerUp(document, { pointerId: 1, clientX: 360 });
    expect(f.commit).not.toHaveBeenCalled();
    f.segments.forEach(segment => expect(segment.boundary.capture).toHaveBeenCalledOnce());
  });

  it('supports keyboard resizing and clears its body marker immediately', () => {
    const f = fixture();
    fireEvent.keyDown(f.grip, { key: 'End' });
    expect(f.commit).toHaveBeenCalledOnce();
    f.participants.forEach(participant => expect(participant.preview.mock.calls[0][0]).toBeCloseTo(60));
    expect(document.body.hasAttribute('data-dock-resizing')).toBe(false);
  });
});
