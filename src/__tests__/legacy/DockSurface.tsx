/** Supplies dock surface for tests that share this fixture. */

import React, { useMemo } from 'react';
import { DragContext, FoldContext } from '../../react/contexts';
import type { DragCtx, FoldCtx, LayoutNode } from '../../react/types';
import { DockMinimumSizesContext, DockSurfaceContext, type DockSurfaceSlots } from '../../react/surfaceContext';
import { RootDropZones } from '../../react/DockLayout.views.dnd';
import { RootLayoutUpdateContext, SplitPane } from '../../react/DockLayout.view.split';
import { createMinimumSizeLookup, type MinimumSize } from '../../splitter/minimumSizes';
import { AlignedResizeRegistry } from '../../splitter/alignedResize';
import { AlignedResizeContext } from '../../react/alignedResizeContext';
import { AlignedResizeOverlay } from '../../react/AlignedResizeOverlay';

export interface DockSurfaceProps extends DockSurfaceSlots {
  layout: LayoutNode; labels: Record<string, string>; onLayoutChange: (layout: LayoutNode) => void;
  foldedValue: FoldCtx; dragValue: DragCtx; dropOnBackground: (side: import('../../react/types').DropSide) => void;
  layoutRef: React.MutableRefObject<LayoutNode>; style?: React.CSSProperties; children?: React.ReactNode;
}
export function DockSurface({ layout, labels, onLayoutChange, foldedValue, dragValue, dropOnBackground,
  layoutRef, rootRef, renderLeaf, renderEmpty, isFixedLeaf, getPanelMinimumSize, onLayoutSizeChanged, style, children }: DockSurfaceProps) {
  const notification = React.useRef<{ view: Window; id: number } | null>(null);
  const resizeRegistry = useMemo(() => new AlignedResizeRegistry(), []);
  const callback = React.useRef(onLayoutSizeChanged);
  callback.current = onLayoutSizeChanged;
  const notifySize = React.useCallback(() => {
    const view = rootRef.current?.ownerDocument.defaultView;
    if (!view || notification.current || !callback.current) return;
    const id = view.requestAnimationFrame(() => { notification.current = null; callback.current?.(); });
    notification.current = { view, id };
  }, [rootRef]);
  React.useEffect(() => () => {
    if (notification.current) notification.current.view.cancelAnimationFrame(notification.current.id);
    notification.current = null;
  }, []);
  const commit = React.useCallback((next: LayoutNode) => { onLayoutChange(next); layoutRef.current = next; }, [layoutRef, onLayoutChange]);
  const update = useMemo(() => ({ layoutRef, onLayoutChange: commit }), [layoutRef, commit]);
  const tabMinimums = useMemo(() => new WeakMap<readonly string[], MinimumSize>(), [getPanelMinimumSize]);
  const minimumSizes = useMemo(() => getPanelMinimumSize ? createMinimumSizeLookup(getPanelMinimumSize, foldedValue.folded, isFixedLeaf, tabMinimums) : undefined,
    [getPanelMinimumSize, foldedValue.folded, isFixedLeaf, tabMinimums]);
  const slots = useMemo(() => ({ rootRef, renderLeaf, renderEmpty, isFixedLeaf, onLayoutSizeChanged: notifySize }), [rootRef, renderLeaf, renderEmpty, isFixedLeaf, notifySize]);
  return <DockSurfaceContext.Provider value={slots}><FoldContext.Provider value={foldedValue}><DragContext.Provider value={dragValue}>
    <div ref={rootRef} className="ui-dock" data-dock-layout="true" style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', ...style }}>
      <RootDropZones onDrop={dropOnBackground} />
      <AlignedResizeContext.Provider value={resizeRegistry}><DockMinimumSizesContext.Provider value={minimumSizes}>
        <RootLayoutUpdateContext.Provider value={update}><SplitPane node={layout} labels={labels} onUpdate={commit} layoutRef={layoutRef} /></RootLayoutUpdateContext.Provider>
      </DockMinimumSizesContext.Provider></AlignedResizeContext.Provider>
      <AlignedResizeOverlay registry={resizeRegistry} rootRef={rootRef} layoutRef={layoutRef} onLayoutChange={commit} onLayoutSizeChanged={notifySize} />
      {children}
    </div>
  </DragContext.Provider></FoldContext.Provider></DockSurfaceContext.Provider>;
}
