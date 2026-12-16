/** Mounts the browser workspace panel in React and forwards ID and entry. */

import React, { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { delegatedCapture, registerEventSurface } from './projectedEvents';
import { PanelBoundary } from './PanelBoundary';
import type { BrowserDock, DockPanelHandle } from '../browser/types';
import type { MountedPanel } from '../workspace/projection';
import { usePanelChrome } from './PanelInstanceContext';
import { PanelVisibilityProvider } from './PanelVisibilityContext';

const attachSurface = (node: HTMLElement | null) => { if (node) registerEventSurface(node); };

function ProjectedView({ slot, header, children }: { slot: string; header?: boolean; children: React.ReactNode }) {

  const Tag = header ? 'span' : 'div';
  return (
    <Tag {...delegatedCapture} slot={slot} className={header ? undefined : 'ui-workspace-panel'}>
      <Tag ref={attachSurface} style={header ? { display: 'inline-flex', alignItems: 'center', minWidth: 0 } : { height: '100%' }}>{children}</Tag>
    </Tag>
  );
}

function RegisteredHeader({ id, dock, children }: {
  id: string; dock: React.RefObject<BrowserDock | null>; children: React.ReactNode;
}) {
  const ids = useMemo(() => [id], [id]);
  const { titles, headerControls } = usePanelChrome(ids, id);
  const title = titles[id];
  const previous = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (previous.current === title) return;
    previous.current = title;
    dock.current?.refreshPanels(id);
  }, [title, dock, id]);
  return <>{children}{headerControls}</>;
}

const PanelContext = React.createContext<DockPanelHandle | null>(null);
export function useDockPanel(): DockPanelHandle {
  const panel = React.useContext(PanelContext);
  if (!panel) throw new Error('A docking panel or header is required');
  return panel;
}
export type WorkspaceComponentProps = { panelId: string; panel: DockPanelHandle };
type PanelComponent = React.ComponentType<WorkspaceComponentProps>;

export const WorkspacePanel = memo(function WorkspacePanel({ entry, Panel, Header, Provider, visible, dock }: {
  entry: MountedPanel;
  Panel: PanelComponent;
  Header?: PanelComponent;
  Provider?: React.ComponentType<React.PropsWithChildren<{ panelId: string }>>;
  visible: boolean;
  dock: React.RefObject<BrowserDock | null>;
}) {
  const views = (
    <>
      <ProjectedView slot={entry.headerSlot} header>
        <PanelBoundary fallback={dock.current?.translate('Unavailable') ?? 'Unavailable'}><RegisteredHeader id={entry.id} dock={dock}>
          {Header && <Header panelId={entry.id} panel={entry.panel} />}
        </RegisteredHeader></PanelBoundary>
      </ProjectedView>
      <ProjectedView slot={entry.slot}>
        <PanelBoundary fallback={dock.current?.translate('Unavailable') ?? 'Unavailable'}>{Panel && <Panel panelId={entry.id} panel={entry.panel} />}</PanelBoundary>
      </ProjectedView>
    </>
  );
  return (
    <PanelContext.Provider value={entry.panel}><PanelVisibilityProvider visible={visible && entry.visible}>
      {Provider ? <Provider panelId={entry.id}>{views}</Provider> : views}
    </PanelVisibilityProvider></PanelContext.Provider>
  );
});
