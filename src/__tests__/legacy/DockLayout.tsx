/** Supplies dock layout for tests that share this fixture. */

import React, { useRef, useState } from 'react';
import { DockPanelDialog } from '../../react/DockPanelDialog';
import { DockSurface } from './DockSurface';
import { useDockController } from '../../react/useDockController';
import { PanelCloseGuardProvider } from '../../react/PanelCloseGuardContext';
import { PanelInstanceProvider, PanelInstanceRegistry, PanelInstanceMount, usePanelChrome } from '../../react/PanelInstanceContext';
import { useDockFolding } from '../../react/useDockFolding';
import { useDockLayoutMembership } from '../../react/useDockLayoutMembership';
import { useDragCtx, useFoldCtx } from '../../react/contexts';
import { TabBar } from '../../react/TabBar';
import { DropZoneOverlay } from '../../react/DockLayout.views.dnd';
import { useDockText } from '../../react/LocaleProvider';
import type { DockLeafProps, DockMinimumSizeResolver, DockPolicy, LayoutNode } from '../../react/types';

export interface DockLayoutProps {
  layout: LayoutNode; onLayoutChange: (layout: LayoutNode) => void;
  renderPanel: (panelId: string) => React.ReactNode;
  labels?: Record<string, string>; isVisible?: boolean; style?: React.CSSProperties;
  policy?: DockPolicy; renderEmpty?: () => React.ReactNode;
  renderHeader?: (panelId: string) => React.ReactNode;
  onAddPanel?: (anchorTabId: string, add: (type: string) => void) => void;
  onLayoutSizeChanged?: () => void;
  getPanelMinimumSize?: DockMinimumSizeResolver;
  /** Defer a panel's first mount until visible; subsequently keep its state alive. Defaults to false. */
  lazyMount?: boolean;
}
const EMPTY_LABELS = {};
export function DockLayout(props: DockLayoutProps) {
  return <PanelCloseGuardProvider><PanelInstanceProvider visible={props.isVisible}><DockLayoutContent {...props} /></PanelInstanceProvider></PanelCloseGuardProvider>;
}
function DockLayoutContent({ layout: requestedLayout, onLayoutChange, renderPanel, labels = EMPTY_LABELS, style, policy, renderEmpty, renderHeader, onAddPanel, onLayoutSizeChanged, getPanelMinimumSize, lazyMount }: DockLayoutProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { layout, panelIds } = useDockLayoutMembership(requestedLayout);
  const controller = useDockController({ layout, onLayoutChange, policy, rootRef });
  const foldedValue = useDockFolding(layout, panelIds);
  const renderLeaf = React.useCallback((props: DockLeafProps) => <DefaultLeaf {...props} renderHeader={renderHeader} onAddPanel={onAddPanel} />, [renderHeader, onAddPanel]);
  const addNewPanel = controller.dragValue.addNewPanel, text = useDockText();
  const renderDefaultEmpty = React.useCallback(() => onAddPanel
    ? <button type="button" className="dock-empty-add" onClick={() => onAddPanel('', type => addNewPanel('', type))}>{text.addPanel}</button>
    : <span>{text.noPanels}</span>, [onAddPanel, addNewPanel, text]);
  return <DockSurface {...controller} layout={layout} labels={labels} onLayoutChange={controller.commitLayout} rootRef={rootRef}
    foldedValue={foldedValue} style={style} renderLeaf={renderLeaf} renderEmpty={renderEmpty ?? renderDefaultEmpty} onLayoutSizeChanged={onLayoutSizeChanged} getPanelMinimumSize={getPanelMinimumSize}>
    <PanelInstanceRegistry panelIds={panelIds} renderPanel={renderPanel} lazyMount={lazyMount} />
  </DockSurface>;
}
type DefaultLeafProps = DockLeafProps & Pick<DockLayoutProps, 'renderHeader' | 'onAddPanel'>;
function DefaultLeaf(props: DefaultLeafProps) {
  const fold = useFoldCtx();
  return <DefaultLeafView {...props} folded={fold.folded.has(props.node.tabs[0])} toggleFold={fold.toggle} />;
}
const DefaultLeafView = React.memo(function DefaultLeafView({ node, labels, onUpdateNode, renderHeader, onAddPanel, folded, toggleFold }:
  DefaultLeafProps & { folded: boolean; toggleFold: (id: string) => void }) {
  const drag = useDragCtx(), chrome = usePanelChrome(node.tabs, node.activeTab), text = useDockText();
  const [floating, setFloating] = useState<string | null>(null);
  const anchor = node.tabs[0];
  const source = drag.dragItem?.kind === 'panel' ? node.tabs.includes(drag.dragItem.anchorTabId) : false;
  const draggedTab = drag.dragItem?.kind === 'tab' ? drag.dragItem.tabId : null;
  const sourceTab = draggedTab !== null && node.tabs.includes(draggedTab);
  const dropAnchor = draggedTab ? node.tabs.find(id => id !== draggedTab) : anchor;
  const target = !!drag.dragItem && !source && !!dropAnchor;
  return <div className="dock-leaf" style={{ height: folded ? 'auto' : '100%', opacity: source ? 0.3 : 1 }}>
    <TabBar tabs={node.tabs} activeTab={node.activeTab} anchorTabId={dropAnchor ?? anchor} showMergeTarget={target && !sourceTab}
      getLabel={id => chrome.titles[id] ?? labels[id] ?? id} tabNames={node.tabNames} tabLinkColors={node.tabLinkColors}
      onActivate={id => { if (id !== node.activeTab) onUpdateNode({ ...node, activeTab: id }); }} isFolded={folded} onFoldToggle={() => toggleFold(anchor)}
      extraRight={<>{renderHeader?.(node.activeTab)}{chrome.headerControls}
        <button type="button" aria-label={text.showPanelAsDialog} onClick={() => setFloating(node.activeTab)}>↗</button>
        {onAddPanel ? <button type="button" aria-label={text.addPanel} onClick={() => onAddPanel(anchor, type => drag.addNewPanel(anchor, type))}>+</button> : null}
        <button type="button" aria-label={text.closeTab} onClick={() => drag.closeTab(node.activeTab)}>×</button></>} />
    <div style={{ display: folded ? 'none' : 'flex', flex: 1, minHeight: 0 }}>
      {node.tabs.map(id => floating === id ? null : <PanelInstanceMount key={id} panelId={id} visible={!folded && id === node.activeTab} />)}
    </div>
    {target ? <DropZoneOverlay anchorTabId={dropAnchor!} isPanelDrag={drag.dragItem?.kind === 'panel'} /> : null}
    {floating && node.tabs.includes(floating) ? <DockPanelDialog title={node.tabNames?.[floating] ?? chrome.titles[floating] ?? labels[floating] ?? floating} onClose={() => setFloating(null)}>
      <PanelInstanceMount panelId={floating} visible />
    </DockPanelDialog> : null}
  </div>;
});
