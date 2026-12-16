/** Renders relocated view in React and forwards panel instance content events to the caller. */

import React, { useLayoutEffect, useRef } from 'react';
import { delegatedCapture, relayViewEvents } from './projectedEvents';

export function RelocatedView({
  target,
  children,
  legacy,
}: React.PropsWithChildren<{ target: Element | null; legacy?: boolean }>) {
  const home = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const parent = home.current,
      node = view.current;
    if (!parent || !node || !target) return;
    target.append(node);
    const disconnect = (!legacy || target.ownerDocument !== parent.ownerDocument) && relayViewEvents(node, parent);
    return () => {
      if (disconnect) disconnect();
      parent.append(node);
    };
  }, [target, legacy]);
  return (
    <div {...delegatedCapture} ref={home} style={{ display: 'contents' }}>
      <div
        ref={view}
        data-panel-instance-content={legacy || undefined}
        style={{
          display: legacy ? 'flex' : 'contents',
          ...(legacy && {
            flex: '1 1 0%',
            flexDirection: 'column',
            minWidth: 0,
            minHeight: 0,
            width: '100%',
            height: '100%',
          }),
        }}
      >
        {children}
      </div>
    </div>
  );
}
