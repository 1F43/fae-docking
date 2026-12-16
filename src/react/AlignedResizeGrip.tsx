/** Renders aligned resize grip in React and forwards layout change and layout size changed events to the caller. */

import React, { useLayoutEffect, useRef } from 'react';
import { Splitter } from './Splitter';
import { useDockText } from './LocaleProvider';
import { boundarySnapRatios, replaceResizeNodes, snapBoundaryRatio, type AlignedResizeRegistry, type ResizeParticipant } from '../splitter/alignedResize';
import type { LayoutNode } from './types';

import type { MeasuredResizeGroup } from '../splitter/measure';
export type { MeasuredResizeGroup } from '../splitter/measure';

interface Props {
  group: MeasuredResizeGroup; registry: AlignedResizeRegistry; layoutRef: React.MutableRefObject<LayoutNode>;
  onLayoutChange: (layout: LayoutNode) => void; onLayoutSizeChanged: () => void;
}

export function AlignedResizeGrip({ group, registry, layoutRef, onLayoutChange, onLayoutSizeChanged }: Props) {
  const text = useDockText(), host = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const snapTargets = useRef<number[]>([]);
  const session = useRef<{
    root: LayoutNode; revision: number; participants: ResizeParticipant[]; min: number; max: number;
    delta: number; body: HTMLElement; previous: string | null; unsubscribe: () => void;
  } | null>(null);
  const vertical = group.segments[0].boundary.vertical;
  const finish = (committed = false) => {
    const current = session.current;
    session.current = null;
    if (current) {
      current.unsubscribe();
      registry.resizing = false;
      if (!committed) current.participants.forEach(participant => participant.restore());
      if (current.previous === null) current.body.removeAttribute('data-dock-resizing');
      else current.body.setAttribute('data-dock-resizing', current.previous);
    }
    host.current?.removeAttribute('data-resizing');
    if (!committed && host.current) host.current.style.transform = '';

  };
  const begin = () => {
    if (session.current) return;
    const participants = group.segments.map(segment => segment.boundary.capture());
    if (participants.some(participant => !participant)) return;
    const captured = participants as ResizeParticipant[];
    const body = host.current!.ownerDocument.body;
    session.current = { root: layoutRef.current, revision: registry.revision, participants: captured,
      min: Math.max(...captured.map(participant => participant.minDelta)), max: Math.min(...captured.map(participant => participant.maxDelta)),
      delta: 0, body, previous: body.getAttribute('data-dock-resizing'), unsubscribe: () => {} };
    session.current.unsubscribe = registry.subscribe(() => {
      const current = session.current;
      if (current && (current.root !== layoutRef.current || current.revision !== registry.revision || current.participants.some(participant => !participant.valid()))) finish();
    });
    body.setAttribute('data-dock-resizing', 'true');
    host.current!.setAttribute('data-resizing', 'true');
    registry.resizing = true;

  };
  const preview = (ratio: number) => {
    if (dragging.current && !session.current) return;
    begin();
    const current = session.current;
    if (!current) return;
    if (current.root !== layoutRef.current || current.revision !== registry.revision || current.participants.some(participant => !participant.valid())) {
      finish(); return;
    }
    const delta = Math.max(current.min, Math.min(current.max, (ratio - 0.5) * group.extent));
    if (delta === current.delta) return;
    current.delta = delta;
    current.participants.forEach(participant => participant.preview(delta));
    const transform = `translate${vertical ? 'X' : 'Y'}(${delta / group.scale}px)`;
    if (host.current) host.current.style.transform = transform;
  };
  const commit = (ratio: number) => {
    preview(ratio);
    const current = session.current;
    if (!current) return;
    try {
      current.participants.forEach(participant => participant.restore());
      if (current.delta !== 0) {
        const replacements = new Map(current.participants.map(participant => [participant.node, participant.replacement()]));
        const next = replaceResizeNodes(current.root, replacements);
        onLayoutChange(next);
        onLayoutSizeChanged();
      }
      finish(true);
    } catch (error) { finish(); throw error; }
    registry.invalidate();
  };
  useLayoutEffect(() => {
    if (host.current) host.current.style.transform = '';
    return () => finish();
  }, [registry, group]);

  return <div ref={host} className={group.localSize ? 'dock-local-separator' : 'dock-aligned-grip'}
    data-resize-group={group.localSize ? undefined : group.key} data-axis={vertical ? 'vertical' : 'horizontal'}
    style={{ left: group.x, top: group.y, ...group.localSize }}>
    {group.guide && <div className="dock-group-guide" aria-hidden="true" style={{
      left: group.guide.x - group.x, top: group.guide.y - group.y, width: group.guide.width, height: group.guide.height,
    }} />}
    <Splitter direction={vertical ? 'vertical' : 'horizontal'} grip={group.localSize ? 'segment' : 'aligned'}
      dockBoundary={!!group.localSize}
      label={group.localSize ? text.resizePanels : text.resizeAlignedPanels}
      minRatio={group.minRatio} maxRatio={group.maxRatio} getContainerSize={() => group.extent}
      onRatioPreview={preview} onRatioCommit={commit}
      snapRatio={ratio => snapBoundaryRatio(ratio, snapTargets.current, group.extent)}
      onDragStart={() => { snapTargets.current = boundarySnapRatios(registry, group.segments, 0.5, group.extent, group.minRatio, group.maxRatio); dragging.current = true; begin(); }}
      onDragEnd={() => { snapTargets.current = []; finish(); dragging.current = false; registry.invalidate(); }}
      notifyLayoutOnDrag={false} />
  </div>;
}
