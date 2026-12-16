/** Binds split minimums to the React lifecycle and releases it when the component unmounts. */

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { flushSync } from 'react-dom';
import { allocateTrackSpace, type MinimumSizeMap } from '../splitter/minimumSizes';
import { SPLITTER_THICKNESS } from '../splitter/layoutConstants';
import type { SplitTrack } from '../splitter/splitTracks';

/** Observe only constrained split groups; callbacks never publish a layout. */
export function useSplitMinimums(container: React.RefObject<HTMLDivElement | null>, tracks: SplitTrack[], direction: 'row' | 'column', minimumSizes?: MinimumSizeMap) {
  const [extent, setExtent] = useState(0);
  const previousMinimums = useRef<number[]>([]);
  const minimums = useMemo(() => {
    const next = tracks.map(track => minimumSizes?.get(track.node)?.[direction === 'row' ? 'width' : 'height'] ?? 0);
    if (next.length === previousMinimums.current.length && next.every((value, index) => value === previousMinimums.current[index])) return previousMinimums.current;
    previousMinimums.current = next;
    return next;
  }, [tracks, direction, minimumSizes]);
  const enabled = minimums.some(minimum => minimum > 0);
  useLayoutEffect(() => {
    const element = container.current, view = element?.ownerDocument.defaultView;
    if (!enabled || !element || !view) return;
    let frame: number | null = null, disposed = false, latest = 0;
    let firstObservation = true;
    const publish = () => { frame = null; if (!disposed) setExtent(previous => Math.abs(previous - latest) < 0.01 ? previous : latest); };
    const measure = () => { latest = direction === 'row' ? element.clientWidth : element.clientHeight; publish(); };
    const schedule = (value: number) => {
      if (disposed) return;
      latest = value;
      if (frame === null) frame = view.requestAnimationFrame(publish);
    };
    const observer = view.ResizeObserver ? new view.ResizeObserver(entries => {
      const entry = entries.find(entry => entry.target === element);
      if (entry) {
        const size = direction === 'row' ? entry.contentRect.width : entry.contentRect.height;
        if (firstObservation) {
          firstObservation = false;
          latest = size;
          flushSync(publish);
        } else schedule(size);
      }
    }) : null;
    const onResize = () => schedule(direction === 'row' ? element.clientWidth : element.clientHeight);
    observer?.observe(element);
    if (!observer) { measure(); view.addEventListener('resize', onResize); }
    return () => { disposed = true; observer?.disconnect(); view.removeEventListener('resize', onResize); if (frame !== null) view.cancelAnimationFrame(frame); };
  }, [container, direction, enabled]);
  return useMemo(() => {
    const available = enabled ? Math.max(0, extent - (tracks.length - 1) * SPLITTER_THICKNESS) : 0;
    const weights = tracks.map(track => track.weight);
    return { ...allocateTrackSpace(weights, minimums, available), available };
  }, [tracks, minimums, enabled, extent]);
}
