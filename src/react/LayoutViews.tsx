/** Exposes React views for split layouts, using the shared browser workspace behavior. */

import React, { useLayoutEffect, useRef } from 'react';
import { projectedLayoutView, type ViewKind, type WorkspaceViewProps } from '../workspace/views';

function layoutComponent(kind: ViewKind) {
  return function LayoutView({ children, ...props }: React.PropsWithChildren<WorkspaceViewProps>) {
    const host = useRef<HTMLDivElement>(null);
    const controller = useRef<ReturnType<typeof projectedLayoutView> | null>(null);
    useLayoutEffect(() => {
      controller.current = projectedLayoutView(host.current!, kind);
      return () => {
        controller.current?.dispose();
        controller.current = null;
      };
    }, []);
    useLayoutEffect(() => controller.current?.update(props));
    return (
      <div ref={host} style={{ height: '100%' }}>
        {children}
      </div>
    );
  };
}
export const Splitview = layoutComponent('split'),
  Gridview = layoutComponent('grid'),
  Paneview = layoutComponent('pane');
