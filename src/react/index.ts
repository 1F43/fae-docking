/** Re-exports workspace panel, dock workspace, and localization through a single module for consumers. */

export { useDockPanel } from './WorkspacePanel';
export { DockWorkspace, type DockWorkspaceProps } from './DockWorkspace';
export * from './types';
export * from './localization';
export * from './LocaleProvider';
export * from './PanelInstanceContext';
export * from './PanelVisibilityContext';
export * from './PanelCloseGuardContext';
export * from './contexts';
export * from './useDockController';
export * from './useDockFolding';
export * from './useDragThreshold';
export * from './Splitter';
export * from './TabBar';
export * from './DockPanelDialog';
export * from './DockLayout.views.dnd';
export * from '../splitter/layoutConstants';
export { allLeavesFolded, firstLeafKey } from './SideDropZones';

export { Splitview, Gridview, Paneview } from './LayoutViews';
export type { WorkspaceViewProps } from '../workspace/views';

export type { BrowserDock, BrowserLayout, DockAppearance, DockPanelHandle, DockPanelContribution, DockWorkspaceOptions, DockTabGroup } from '../browser/types';
