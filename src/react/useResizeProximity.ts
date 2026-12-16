/** Detects when the pointer approaches a resize boundary. */

import { useLayoutEffect, useRef } from 'react';
import type React from 'react';
import type { MeasuredResizeGroup } from './AlignedResizeGrip';
import type { AlignedResizeRegistry } from '../splitter/alignedResize';

import { observeResizeProximity } from '../splitter/proximity';

export function useResizeProximity(layer: React.RefObject<HTMLDivElement | null>, groups: MeasuredResizeGroup[], registry: AlignedResizeRegistry) {
  const pointer = useRef({ x: NaN, y: NaN });
  useLayoutEffect(() => {
    if (layer.current) return observeResizeProximity(layer.current, groups, registry, pointer.current);
  }, [layer, groups, registry]);
}
