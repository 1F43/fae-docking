/** Renders dock layout view split in React and forwards layout change and update node events to the caller. */

import React, { useRef } from 'react';
import { DockMinimumSizesContext, useDockSurface } from './surfaceContext';
import { FOLDED_H } from '../splitter/layoutConstants';
import { type LayoutNode, type PanelId, type SplitNode } from './types';
import { allLeavesFolded, firstLeafKey } from './SideDropZones';
import { Splitter } from './Splitter';
import { collectSameDirectionTracks, updateSameDirectionRatios } from '../splitter/splitTracks';
import { adjacentRatioBounds } from '../splitter/minimumSizes';
import { useSplitMinimums } from './useSplitMinimums';
import { useDragCtx, useFoldCtx } from './contexts';
import { DropZoneOverlay, FreedSpaceZone } from './DockLayout.views.dnd';
import { useDockText } from './LocaleProvider';
import { useAlignedBoundaryRegistration } from './useAlignedBoundaryRegistration';
import { createBoundarySegments } from './segmentedResize';
import { AlignedResizeContext } from './alignedResizeContext';
import { boundarySnapRatios, snapBoundaryRatio } from '../splitter/alignedResize';
const LeafContainer = React.memo(function LeafContainer(props: import('./types').DockLeafProps) { return useDockSurface().renderLeaf(props); });

export interface SplitPaneProps {
  node: LayoutNode;
  labels: Record<PanelId, string>;
  onUpdate: (n: LayoutNode) => void;
  layoutRef?: React.MutableRefObject<LayoutNode>;
}

interface RootLayoutUpdateValue {
  layoutRef: React.MutableRefObject<LayoutNode>;
  onLayoutChange: (n: LayoutNode) => void;
}

export const RootLayoutUpdateContext = React.createContext<RootLayoutUpdateValue | null>(null);

function replaceLeafInCurrentLayout(root: LayoutNode, target: LayoutNode, replacement: LayoutNode): LayoutNode {
  if (target.type !== 'leaf' || replacement.type !== 'leaf') return root;
  const anchorTabId = target.tabs[0];
  if (root.type === 'leaf') {
    const matches = root === target
      || (anchorTabId !== undefined && root.tabs.includes(anchorTabId));
    return matches ? replacement : root;
  }
  const first = replaceLeafInCurrentLayout(root.first, target, replacement);
  if (first !== root.first) return { ...root, first };
  const second = replaceLeafInCurrentLayout(root.second, target, replacement);
  return second === root.second ? root : { ...root, second };
}

function useLatestRootUpdate(node: LayoutNode, fallback: (n: LayoutNode) => void) {
  const rootUpdater = React.useContext(RootLayoutUpdateContext);
  return React.useCallback((updated: LayoutNode) => {
    if (!rootUpdater) {
      fallback(updated);
      return;
    }
    const current = rootUpdater.layoutRef.current;
    const nextRoot = node.type === 'leaf' && updated.type === 'leaf'
      ? replaceLeafInCurrentLayout(current, node, updated)
      : replaceNodeByReference(current, node, updated);
    if (nextRoot !== current) rootUpdater.onLayoutChange(nextRoot);
  }, [fallback, node, rootUpdater]);
}

function CollapsedView({ node, labels, onUpdate, layoutRef }: SplitPaneProps) {
  const updateLeaf = useLatestRootUpdate(node, onUpdate);
  if (node.type === 'leaf') {
    return (
      <div style={{ flexShrink: 0, height: FOLDED_H, width: '100%', overflow: 'hidden' }}>
        <LeafContainer
          node={node}
          labels={labels}
          onUpdateNode={updateLeaf}
          layoutRef={layoutRef}
        />
      </div>
    );
  }

  return (
    <>
      <CollapsedView node={node.first} labels={labels} onUpdate={onUpdate} layoutRef={layoutRef} />
      <CollapsedView node={node.second} labels={labels} onUpdate={onUpdate} layoutRef={layoutRef} />
    </>
  );
}

function EmptyLeafSlot({ labels: _labels }: { labels: Record<PanelId, string> }) {
  const { dragItem } = useDragCtx();
  const { renderEmpty } = useDockSurface(), text = useDockText();
  const imgRef = useRef<HTMLDivElement>(null);
  const isDropTarget = dragItem !== null;
  const isPanelDrag = dragItem?.kind === 'panel';

  return (
    <div
      style={{
        position: 'relative', width: '100%', height: '100%',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'transparent', boxSizing: 'border-box',
      }}
    >
      {!isDropTarget && (
        <div
          ref={imgRef}
          className="dock-empty-prompt"
        >
          {renderEmpty?.() ?? <span>{text.noPanels}</span>}
        </div>
      )}
      {isDropTarget && <DropZoneOverlay anchorTabId="" isPanelDrag={!!isPanelDrag} />}
    </div>
  );
}

function replaceNodeByReference(root: LayoutNode, target: LayoutNode, replacement: LayoutNode): LayoutNode {
  if (root === target) return replacement;
  if (root.type === 'leaf') return root;
  const first = replaceNodeByReference(root.first, target, replacement);
  if (first !== root.first) return { ...root, first };
  const second = replaceNodeByReference(root.second, target, replacement);
  return second === root.second ? root : { ...root, second };
}

function FlatSplitPane({ node, labels, onUpdate, layoutRef }: SplitPaneProps & { node: SplitNode }) {
  const { onLayoutSizeChanged } = useDockSurface();
  const minimumSizes = React.useContext(DockMinimumSizesContext);
  const latestMinimumSizes = useRef(minimumSizes);
  latestMinimumSizes.current = minimumSizes;
  const updateSplit = useLatestRootUpdate(node, onUpdate);
  const containerRef = useRef<HTMLDivElement>(null);
  const paneRefs = useRef<Array<HTMLDivElement | null>>([]);
  const resizeBody = useRef<{ body: HTMLElement; previous: string | null } | null>(null);
  const snap = useRef<{ targets: number[]; extent: number } | null>(null);
  const resizeRegistry = React.useContext(AlignedResizeContext);
  const direction = node.direction;
  const tracks = React.useMemo(() => collectSameDirectionTracks(node, direction), [node, direction]);
  const sizing = useSplitMinimums(containerRef, tracks, direction, minimumSizes);
  const latestSizing = useRef(sizing);
  const weightsRef = useRef<number[] | null>(null);
  // Reset only when layout, constraints or viewport size changes. Unrelated
  // context renders must not erase the working weights of a current gesture.
  if (!weightsRef.current || latestSizing.current !== sizing) {
    latestSizing.current = sizing;
    weightsRef.current = sizing.weights.slice();
  }
  paneRefs.current.length = tracks.length;

  const captureBoundary = React.useCallback((index: number) => {
    const first = paneRefs.current[index], second = paneRefs.current[index + 1];
    if (!first || !second) return null;
    const a = first.getBoundingClientRect(), b = second.getBoundingClientRect();
    const size = direction === 'row' ? a.width + b.width : a.height + b.height;
    if (size <= 1) return null;
    const weights = sizing.weights.slice();
    const pair = weights[index] + weights[index + 1], ratio = weights[index] / pair;
    const bounds = adjacentRatioBounds(weights, sizing.minimums, sizing.available, index);
    const valid = () => latestSizing.current === sizing && !!containerRef.current?.isConnected;
    const paint = (values: readonly number[]) => {
      if (paneRefs.current[index]) paneRefs.current[index]!.style.flex = `${values[index]} 1 0%`;
      if (paneRefs.current[index + 1]) paneRefs.current[index + 1]!.style.flex = `${values[index + 1]} 1 0%`;
    };
    return {
      node, minDelta: (bounds.minRatio - ratio) * size, maxDelta: (bounds.maxRatio - ratio) * size, valid,
      preview: (delta: number) => {
        if (!valid()) return;
        weights[index] = pair * (ratio + delta / size);
        weights[index + 1] = pair - weights[index];
        paint(weights);
      },
      restore: () => paint(latestSizing.current.weights),
      replacement: () => updateSameDirectionRatios(node, direction, new Map(tracks.map((track, i) => [track.node, weights[i]]))),
    };
  }, [node, direction, sizing, tracks]);
  const localSegments = React.useCallback((index: number) => {
    const first = paneRefs.current[index], second = paneRefs.current[index + 1];
    if (!first || !second) return [];
    return createBoundarySegments(node, tracks, sizing.weights, index, first, second, () => latestMinimumSizes.current,
      () => latestSizing.current === sizing && !!containerRef.current?.isConnected);
  }, [node, tracks, sizing, minimumSizes]);
  useAlignedBoundaryRegistration(containerRef, direction === 'row', captureBoundary, tracks, localSegments);

  const axisSize = (element: HTMLElement | null) => {
    if (!element) return 0;
    const rect = element.getBoundingClientRect();
    return direction === 'row' ? rect.width : rect.height;
  };
  const getPairSize = (index: number) => {
    const measured = axisSize(paneRefs.current[index]) + axisSize(paneRefs.current[index + 1]);
    if (measured > 1) return measured;
    const container = axisSize(containerRef.current);
    const pairWeight = weightsRef.current![index] + weightsRef.current![index + 1];
    return Math.max(1, container > 1 ? container * pairWeight : 400);
  };
  const setPaneWeight = (index: number, weight: number) => {
    const pane = paneRefs.current[index];
    if (pane) pane.style.flex = `${weight} 1 0%`;
  };
  const discardStaleResize = () => {
    if (latestSizing.current === sizing) return false;
    weightsRef.current = latestSizing.current.weights.slice();
    weightsRef.current.forEach((weight, index) => setPaneWeight(index, weight));
    return true;
  };
  const applyPairRatio = (index: number, nextRatio: number) => {
    if (discardStaleResize()) return;
    const currentWeights = weightsRef.current!;
    const bounds = adjacentRatioBounds(currentWeights, sizing.minimums, sizing.available, index);
    const clampedRatio = Math.max(bounds.minRatio, Math.min(bounds.maxRatio, nextRatio));
    const pairWeight = currentWeights[index] + currentWeights[index + 1];
    if (pairWeight <= 0) return;
    currentWeights[index] = pairWeight * clampedRatio;
    currentWeights[index + 1] = pairWeight * (1 - clampedRatio);
    setPaneWeight(index, currentWeights[index]);
    setPaneWeight(index + 1, currentWeights[index + 1]);
  };
  const commitPairRatio = (index: number, nextRatio: number) => {
    // A model/layout publication during a gesture must never be overwritten by
    // the pointerdown closure's older tree. Keep the new layout and end safely.
    if (discardStaleResize()) return;
    applyPairRatio(index, nextRatio);
    const trackWeights = new Map<LayoutNode, number>();
    tracks.forEach((track, trackIndex) => trackWeights.set(track.node, weightsRef.current![trackIndex]));
    updateSplit(updateSameDirectionRatios(node, direction, trackWeights));
    onLayoutSizeChanged?.();
  };
  const beginDockResize = (index: number, element: HTMLElement) => {
    const body = containerRef.current?.ownerDocument.body;
    if (body) { resizeBody.current = { body, previous: body.getAttribute('data-dock-resizing') }; body.setAttribute('data-dock-resizing', 'true'); }
    if (!resizeRegistry) return;
    const box = element.getBoundingClientRect(), vertical = direction === 'row';
    const extent = getPairSize(index), weights = weightsRef.current!;
    const ratio = weights[index] / (weights[index] + weights[index + 1]);
    const bounds = adjacentRatioBounds(weights, sizing.minimums, sizing.available, index);
    const source = { boundary: { element, vertical, capture: () => null },
      coordinate: vertical ? (box.left + box.right) / 2 : (box.top + box.bottom) / 2,
      start: vertical ? box.top : box.left, end: vertical ? box.bottom : box.right };
    snap.current = { extent, targets: boundarySnapRatios(resizeRegistry, [source], ratio, extent, bounds.minRatio, bounds.maxRatio) };
  };
  const endDockResize = () => {
    snap.current = null;
    const current = resizeBody.current;
    if (!current) return;
    if (current.previous === null) current.body.removeAttribute('data-dock-resizing');
    else current.body.setAttribute('data-dock-resizing', current.previous);
    resizeBody.current = null;
  };

  return (
    <div
      ref={containerRef}
      data-dock-minimum-compressed={sizing.compressed ? 'true' : undefined}
      style={{
        display: 'flex',
        flexDirection: direction === 'row' ? 'row' : 'column',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        minWidth: 0,
        minHeight: 0,
      }}
    >
      {tracks.map((track, index) => (
        <React.Fragment key={firstLeafKey(track.node) || `empty-${index}`}>
          <div
            ref={(element) => { paneRefs.current[index] = element; }}
            data-dock-pane="true"
            style={{ flex: sizing.weights[index], overflow: 'hidden', minWidth: 0, minHeight: 0, contain: 'layout paint' }}
          >
            <SplitPane
              node={track.node}
              labels={labels}
              onUpdate={onUpdate}
              layoutRef={layoutRef}
            />
          </div>
          {index < tracks.length - 1 && (
            <Splitter
              dockBoundary
              direction={direction === 'row' ? 'vertical' : 'horizontal'}
              ratio={weightsRef.current![index] / (weightsRef.current![index] + weightsRef.current![index + 1])}
              {...adjacentRatioBounds(sizing.weights, sizing.minimums, sizing.available, index)}
              getContainerSize={() => getPairSize(index)}
              onRatioPreview={(nextRatio) => applyPairRatio(index, nextRatio)}
              onRatioCommit={(nextRatio) => commitPairRatio(index, nextRatio)}
              snapRatio={nextRatio => snap.current ? snapBoundaryRatio(nextRatio, snap.current.targets, snap.current.extent) : nextRatio}
              onDragStart={element => beginDockResize(index, element)}
              onDragEnd={endDockResize}
              notifyLayoutOnDrag={false}
            />
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

function SplitPaneImpl({ node, labels, onUpdate, layoutRef }: SplitPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const foldCtx = useFoldCtx();
  const { isFixedLeaf } = useDockSurface();
  const updateLeaf = useLatestRootUpdate(node, onUpdate);
  if (!node || typeof node !== 'object' || !('type' in node)) {
    return <EmptyLeafSlot labels={labels} />;
  }

  if (node.type === 'leaf') {
    if (node.tabs.length === 0) return <EmptyLeafSlot labels={labels} />;
    return <LeafContainer node={node} labels={labels} onUpdateNode={updateLeaf} layoutRef={layoutRef} />;
  }

  const { direction, first, second } = node;
  const isRow = direction === 'row';

  const firstFolded = !isRow && allLeavesFolded(first, foldCtx.folded);
  const secondFolded = !isRow && allLeavesFolded(second, foldCtx.folded);

  const firstIsRibbon = !isRow && (first.type === 'leaf' && !!isFixedLeaf?.(first));
  const secondIsRibbon = !isRow && (second.type === 'leaf' && !!isFixedLeaf?.(second));

  if (!isRow && firstIsRibbon && !secondIsRibbon) {
    return (
      <div ref={containerRef} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', width: '100%', height: '100%', overflow: 'hidden', minWidth: 0, minHeight: 0 }}>
        <SplitPane node={first} labels={labels} onUpdate={onUpdate} layoutRef={layoutRef} />
        <div style={{ flex: 1, overflow: 'hidden', minWidth: 0, minHeight: 0 }}>
          <SplitPane node={second} labels={labels} onUpdate={onUpdate} layoutRef={layoutRef} />
        </div>
      </div>
    );
  }

  if (isRow || (!firstFolded && !secondFolded)) {
    return (
      <FlatSplitPane
        node={node}
        labels={labels}
        onUpdate={onUpdate}
        layoutRef={layoutRef}
      />
    );
  }

  if (firstFolded && !secondFolded) {
    return (
      <div ref={containerRef} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', width: '100%', height: '100%', overflow: 'hidden', minWidth: 0, minHeight: 0 }}>
        <CollapsedView node={first} labels={labels} onUpdate={onUpdate} layoutRef={layoutRef} />
        <div style={{ flex: 1, overflow: 'hidden', minWidth: 0, minHeight: 0 }}>
          <SplitPane node={second} labels={labels} onUpdate={onUpdate} layoutRef={layoutRef} />
        </div>
      </div>
    );
  }

  if (secondFolded && !firstFolded) {
    return (
      <div ref={containerRef} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', width: '100%', height: '100%', overflow: 'hidden', minWidth: 0, minHeight: 0 }}>
        <div style={{ flex: 1, overflow: 'hidden', minWidth: 0, minHeight: 0 }}>
          <SplitPane node={first} labels={labels} onUpdate={onUpdate} layoutRef={layoutRef} />
        </div>
        <CollapsedView node={second} labels={labels} onUpdate={onUpdate} layoutRef={layoutRef} />
      </div>
    );
  }

  return (
    <div ref={containerRef} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', width: '100%', height: '100%', overflow: 'hidden', minWidth: 0, minHeight: 0 }}>
      <CollapsedView node={first} labels={labels} onUpdate={onUpdate} layoutRef={layoutRef} />
      <CollapsedView node={second} labels={labels} onUpdate={onUpdate} layoutRef={layoutRef} />
      <FreedSpaceZone anchorTabId={firstLeafKey(second)} />
    </div>
  );
}

export const SplitPane = React.memo(SplitPaneImpl, (prev, next) => (
  prev.node === next.node &&
  prev.labels === next.labels &&
  prev.onUpdate === next.onUpdate &&
  prev.layoutRef === next.layoutRef
));
