/** Makes dock panel visibility available so React content can react when its panel is shown or hidden. */

import React, { createContext, useContext } from 'react';

const PanelVisibilityContext = createContext<boolean>(true);

export function PanelVisibilityProvider({ visible, children }: { visible: boolean; children: React.ReactNode }) {
  return (
    <PanelVisibilityContext.Provider value={visible}>
      {children}
    </PanelVisibilityContext.Provider>
  );
}

export function usePanelVisibility(): boolean {
  return useContext(PanelVisibilityContext);
}

