/** Registers an aligned split boundary with the parent resize group while the React view is mounted. */

import { useContext, useLayoutEffect } from 'react';
import type React from 'react';
import { AlignedResizeContext } from './alignedResizeContext';
import type { ResizeParticipant } from '../splitter/alignedResize';
import type { SplitTrack } from '../splitter/splitTracks';
import type { LocalBoundarySegment } from './segmentedResize';

export function useAlignedBoundaryRegistration(container: React.RefObject<HTMLDivElement | null>, vertical: boolean,
  capture: (index: number) => ResizeParticipant | null, tracks: SplitTrack[], localSegments: (index: number) => LocalBoundarySegment[]) {
  const registry = useContext(AlignedResizeContext);
  useLayoutEffect(() => {
    if (!registry || !container.current) return;
    let index = 0;
    const releases: Array<() => void> = [];
    for (const element of Array.from(container.current.children)) {
      if (!(element instanceof container.current.ownerDocument.defaultView!.HTMLElement) || !element.hasAttribute('data-resize')) continue;
      const boundaryIndex = index++;
      releases.push(registry.register({ element: element as HTMLElement, vertical,
        capture: () => capture(boundaryIndex), localSegments: () => localSegments(boundaryIndex) }));
    }
    return () => releases.forEach(release => release());
  }, [container, vertical, capture, registry, tracks, localSegments]);
}
