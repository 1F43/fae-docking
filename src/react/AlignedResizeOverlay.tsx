/** Renders aligned resize overlay in React and forwards layout change and layout size changed events to the caller. */

import React, { useLayoutEffect, useRef, useState } from 'react';
import type { AlignedResizeRegistry } from '../splitter/alignedResize';
import { AlignedResizeGrip, type MeasuredResizeGroup } from './AlignedResizeGrip';
import type { LayoutNode } from './types';
import { useResizeProximity } from './useResizeProximity';
import { observeResizeGroups } from '../splitter/measure';

interface Props {
  registry: AlignedResizeRegistry; rootRef: React.RefObject<HTMLDivElement | null>;
  layoutRef: React.MutableRefObject<LayoutNode>; onLayoutChange: (layout: LayoutNode) => void;
  onLayoutSizeChanged: () => void;
}

export function AlignedResizeOverlay({ registry, rootRef, ...props }: Props) {
  const [groups, setGroups] = useState<MeasuredResizeGroup[]>([]);
  const [locals, setLocals] = useState<MeasuredResizeGroup[]>([]);
  const layerRef = useRef<HTMLDivElement>(null);
  useResizeProximity(layerRef, groups, registry);
  useLayoutEffect(() => {
    const root = rootRef.current ?? layerRef.current?.parentElement;
    if (root) return observeResizeGroups(root, registry, (next, segments) => { setGroups(next); setLocals(segments); });
  }, [registry, rootRef]);
  return <div ref={layerRef} className="dock-aligned-overlay">
    {locals.map(group => <AlignedResizeGrip key={`local-${group.key}-${group.localIndex}`} group={group} registry={registry} {...props} />)}
    {groups.map(group => <AlignedResizeGrip key={group.key} group={group} registry={registry} {...props} />)}
  </div>;
}
