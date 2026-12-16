/** Renders dock panel dialog in React and forwards close and pointer down events to the caller. */

import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { bindPanelDialog, dialogHost } from '../workspace/dialog';
import { RelocatedView } from './RelocatedView';
import { useDockText } from './LocaleProvider';

export interface DockPanelDialogProps {
  title: React.ReactNode; children: React.ReactNode; onClose: () => void;
  renderHeader?: () => React.ReactNode; className?: string; overlayClassName?: string; contentClassName?: string;
  ownerDocument?: Document;
}
/** Ported panel-dialog host. Content still belongs to the workspace panel registry. Renders nothing without a document (SSR). */
export function DockPanelDialog({ title, children, onClose, renderHeader, className = 'dock-dialog',
  overlayClassName = 'dock-dialog-overlay', contentClassName = 'dock-dialog-content', ownerDocument }: DockPanelDialogProps) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const place = useCallback((origin: HTMLTemplateElement | null) => {
    if (origin) setHost(dialogHost(origin, ownerDocument));
  }, [ownerDocument]);
  const doc = host?.ownerDocument;
  const ref = useRef<HTMLDivElement>(null), close = useRef(onClose), text = useDockText();
  close.current = onClose;
  useLayoutEffect(() => {
    const shell = ref.current;
    if (!doc || !shell) return;
    return bindPanelDialog(shell, () => close.current());
  }, [doc]);
  if (!ownerDocument && typeof document === 'undefined') return null;
  return <><template ref={place} />{host && <RelocatedView target={host}><div className={overlayClassName} onPointerDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={ref} className={className} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : text.panelDialog} tabIndex={-1}>
      {renderHeader?.() ?? <div className="dock-dialog-header"><span>{title}</span><button type="button" aria-label={text.dockPanel} onClick={onClose}>{text.dock}</button></div>}
      <div className={contentClassName}>{children}</div>
    </div>
  </div></RelocatedView>}</>;
}
