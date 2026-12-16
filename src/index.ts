/** Exposes docking models, browser controls, and shared types. */

export * from './DockTree';
export * from './DockSerialization';
export { adoptFixedBarPanels } from './browser/layout';
export { createDock } from './browser/createDock';
export { createSplitter, type StandaloneSplitterOptions } from './splitter/createSplitter';
export * from './browser/types';
export { createDockTranslator } from './browser/localization';

export { attachDockScroll } from './browser/scroll';
export * from './browser/layoutViews';
export { dockIcon, type DockIconName } from './browser/dockIcon';
