/** Renders dock layout views dnd in React and forwards freed space anchor and pointer enter events to the caller. */

import React, { useEffect, useMemo, useState } from 'react';
import type { DropSide, PanelId } from './types';
import { SIDE_ZONES } from './SideDropZones';
import { useDragCtx } from './contexts';
import { useDockSurface } from './surfaceContext';
import { TAB_BAR_H } from '../splitter/layoutConstants';
import { useDockText } from './LocaleProvider';

export function FreedSpaceZone({ anchorTabId }: { anchorTabId: PanelId }) {
  const { dragItem } = useDragCtx();
  const [hovered, setHovered] = useState(false);
  const isDragging = dragItem !== null;
  const active = isDragging && hovered;
  useEffect(() => { if (!isDragging) setHovered(false); }, [isDragging]);
  return (
    <div
      data-freed-space-anchor={anchorTabId}
      onPointerEnter={() => { if (isDragging) setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
      className={`dock-freed-space${active ? ' dock-freed-space--active' : ''}`}
    >
      <div className="dock-drop-preview" aria-hidden="true" />
    </div>
  );
}

const ROOT_EDGE_HIT_PX = 22;
const ROOT_ZONE_DEFS: { side: DropSide; preview: React.CSSProperties }[] = [
  { side: 'left', preview: { left: 0, top: 0, width: '28%', height: '100%' } },
  { side: 'right', preview: { right: 0, top: 0, width: '28%', height: '100%' } },
  { side: 'top', preview: { left: 0, top: 0, width: '100%', height: '28%' } },
  { side: 'bottom', preview: { left: 0, bottom: 0, width: '100%', height: '28%' } },
];

export function RootDropZones({ onDrop }: { onDrop: (side: DropSide) => void }) {
  const { rootRef } = useDockSurface();
  const { dragItem } = useDragCtx();
  const [activeSide, setActiveSide] = useState<DropSide | null>(null);
  const [topInset, setTopInset] = useState(0);
  useEffect(() => {
    if (!dragItem) { setActiveSide(null); return; }
    const rootEl = rootRef.current;
    if (!rootEl) return;
    const document = rootEl.ownerDocument;
    const window = document.defaultView!;
    let rect = rootEl.getBoundingClientRect();
    let protectedTop = 0;
    let rafId: number | null = null;
    let pendingX = 0;
    let pendingY = 0;
    const detectSide = (clientX: number, clientY: number): DropSide | null => {
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return null;
      if (y < protectedTop) return null;
      if (x < ROOT_EDGE_HIT_PX) return 'left';
      if (x > rect.width - ROOT_EDGE_HIT_PX) return 'right';
      if (y < protectedTop + ROOT_EDGE_HIT_PX) return 'top';
      if (y > rect.height - ROOT_EDGE_HIT_PX) return 'bottom';
      return null;
    };
    const recalcRect = () => {
      rect = rootEl.getBoundingClientRect();
      const header = rootEl.querySelector<HTMLElement>('[data-top-docked-panel="true"]');
      protectedTop = header ? Math.max(0, header.getBoundingClientRect().bottom - rect.top) : 0;
      setTopInset(protectedTop);
    };
    recalcRect();
    const onMove = (e: PointerEvent) => {
      pendingX = e.clientX;
      pendingY = e.clientY;
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        setActiveSide(detectSide(pendingX, pendingY));
      });
    };
    const onUp = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.('[data-dock-header-merge-target]')) return;
      const side = detectSide(e.clientX, e.clientY);
      if (side) onDrop(side);
      setActiveSide(null);
    };
    window.addEventListener('resize', recalcRect);
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', recalcRect);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
    };
  }, [dragItem, onDrop, rootRef]);
  // Hit testing happens in the pointermove listener above, so only the preview geometry depends on the inset.
  const zoneDefs = useMemo(() => {
    const contentHeight = `calc(100% - ${topInset}px)`;
    return ROOT_ZONE_DEFS.map((zone) => {
      if (zone.side === 'left' || zone.side === 'right') return { ...zone, preview: { ...zone.preview, top: topInset, height: contentHeight } };
      if (zone.side === 'top') return { ...zone, preview: { ...zone.preview, top: topInset } };
      return zone;
    });
  }, [topInset]);
  const text = useDockText();
  if (!dragItem) return null;
  const previewDef = activeSide ? zoneDefs.find(z => z.side === activeSide) : null;
  const previewLabel = activeSide === 'left' ? text.dockLeft : activeSide === 'right' ? text.dockRight : activeSide === 'top' ? text.dockTop : text.dockBottom;
  return <>
    {previewDef ? (
      <div className="dock-drop-region dock-drop-region--root" style={previewDef.preview} aria-hidden="true">
        <div className="dock-drop-preview">
          <span className="dock-drop-label">{previewLabel}</span>
        </div>
      </div>
    ) : null}
  </>;
}

export function DropZoneOverlay({ anchorTabId, isPanelDrag }: { anchorTabId: PanelId; isPanelDrag: boolean }) {
  const { dropOnSide, dropOnCenter } = useDragCtx();
  const [activeSide, setActiveSide] = useState<DropSide | null>(null);
  const centerActive = activeSide === 'center', text = useDockText();
  const sideLabel = activeSide === 'left' ? text.dockLeft : activeSide === 'right' ? text.dockRight : activeSide === 'top' ? text.dockTop : text.dockBottom;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: TAB_BAR_H, bottom: 0, zIndex: 120 }}>
      {activeSide && activeSide !== 'center' ? (
        <div className="dock-drop-region" style={SIDE_ZONES.find(z => z.side === activeSide)!.highlight} aria-hidden="true">
          <div className="dock-drop-preview"><span className="dock-drop-label">{sideLabel}</span></div>
        </div>
      ) : null}
      {centerActive ? (
        <div className="dock-drop-region dock-drop-region--center" aria-hidden="true">
          <div className="dock-drop-preview"><span className="dock-drop-label">{text.merge}</span></div>
        </div>
      ) : null}
      <div style={{ position: 'absolute', left: 0, top: 0, width: '35%', height: '100%', zIndex: 121 }} onPointerEnter={() => setActiveSide('left')} onPointerLeave={() => setActiveSide(null)} onPointerUp={() => { dropOnSide(anchorTabId, 'left'); setActiveSide(null); }} />
      <div style={{ position: 'absolute', right: 0, top: 0, width: '35%', height: '100%', zIndex: 121 }} onPointerEnter={() => setActiveSide('right')} onPointerLeave={() => setActiveSide(null)} onPointerUp={() => { dropOnSide(anchorTabId, 'right'); setActiveSide(null); }} />
      <div style={{ position: 'absolute', left: '35%', top: 0, width: '30%', height: '40%', zIndex: 121 }} onPointerEnter={() => setActiveSide('top')} onPointerLeave={() => setActiveSide(null)} onPointerUp={() => { dropOnSide(anchorTabId, 'top'); setActiveSide(null); }} />
      <div style={{ position: 'absolute', left: '35%', bottom: 0, width: '30%', height: '40%', zIndex: 121 }} onPointerEnter={() => setActiveSide('bottom')} onPointerLeave={() => setActiveSide(null)} onPointerUp={() => { dropOnSide(anchorTabId, 'bottom'); setActiveSide(null); }} />
      {isPanelDrag ? <div style={{ position: 'absolute', left: '35%', top: '30%', width: '30%', height: '40%', zIndex: 121 }} onPointerEnter={() => setActiveSide('center')} onPointerLeave={() => setActiveSide(null)} onPointerUp={() => { dropOnCenter(anchorTabId); setActiveSide(null); }} /> : null}
    </div>
  );
}
