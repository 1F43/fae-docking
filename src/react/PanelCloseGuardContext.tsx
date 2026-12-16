/** Renders panel close guard context in React with panel close guard provider and panel close guard registry. */

import React, { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef } from 'react';

type PanelCloseGuardContextValue = {
  getBlockedReason: (panelId: string) => string | null;
  setBlockedReason: (panelId: string, reason: string | null) => void;
};

const PanelCloseGuardContext = createContext<PanelCloseGuardContextValue | null>(null);

export function PanelCloseGuardProvider({ children }: { children: React.ReactNode }) {
  const reasonsRef = useRef(new Map<string, string>());

  const getBlockedReason = useCallback(
    (panelId: string) => reasonsRef.current.get(panelId) ?? null,
    [],
  );
  const setBlockedReason = useCallback((panelId: string, reason: string | null) => {
    if (reason) reasonsRef.current.set(panelId, reason);
    else reasonsRef.current.delete(panelId);
  }, []);

  const value = useMemo(
    () => ({ getBlockedReason, setBlockedReason }),
    [getBlockedReason, setBlockedReason],
  );
  return <PanelCloseGuardContext.Provider value={value}>{children}</PanelCloseGuardContext.Provider>;
}

export function usePanelCloseGuard(panelId: string, blockedReason: string | null) {
  const registry = useContext(PanelCloseGuardContext);

  useLayoutEffect(() => {
    if (!registry) return;
    registry.setBlockedReason(panelId, blockedReason);
    return () => registry.setBlockedReason(panelId, null);
  }, [blockedReason, panelId, registry]);
}

export function usePanelCloseGuardRegistry() {
  const registry = useContext(PanelCloseGuardContext);
  if (!registry) throw new Error('usePanelCloseGuardRegistry must be used inside PanelCloseGuardProvider');
  return registry;
}
