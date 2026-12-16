/** Defines workspace input fields for ID, group, and native event. */

import { linkedDrop } from './groupTransfer';
import { findDockLeaf } from '../DockTree';
import type { WorkspaceEvents } from './events';
import { bindGestures } from './gestures';
import { railMembers, railEdge, placeGroupAtEdge, placeFloatingPanel } from './layout';
import type { DockSurfaceView } from './surface';
import type { BrowserDock, BrowserLayout, DockTarget } from './types';

export function workspaceDragPolicy(getDock: () => BrowserDock, events: WorkspaceEvents) {
  return function allowDragEvent(
    id: string,
    group: boolean,
    nativeEvent: PointerEvent | KeyboardEvent,
    target?: DockTarget,
  ) {
    let allowed = true;
    const event = {
      id,
      group,
      nativeEvent,
      preventDefault() {
        allowed = false;
      },
    };
    if (target && !getDock().canDrop(id, target, group)) return false;
    if (target) events.emit('beforeDrop', { ...event, target });
    else events.emit('beforeDrag', event);
    return allowed;
  };
}

export function bindWorkspaceGestures(
  surface: DockSurfaceView,
  api: BrowserDock,
  allowDragEvent: ReturnType<typeof workspaceDragPolicy>,
  place: (layout: BrowserLayout, id: string) => void,
  commit: (layout: BrowserLayout) => void,
  refresh: () => void,
  clearLinked: () => void,
) {
  return bindGestures(surface.root, {
    keyboardShortcuts: api.keyboardShortcuts,
    preview: surface.dropPreview,
    linked: (x, y, id, whole) => linkedDrop(api, x, y, id, whole), clearLinked,
    groupMembers: api.getGroupPanelIds,
    beforeDrag: allowDragEvent,
    beforeDrop: allowDragEvent,
    closeRailFlyout: (id) => surface.rails.closeForDrag(id),
    edge: (id, edge, group) => (group ? place(placeGroupAtEdge(api.layout, id, edge), id) : api.dockToEdge(id, edge)),
    isAutoHiddenGroup: (id) => {
      const source = findDockLeaf(api.layout, id);
      const edge = source && railEdge(source, id);
      return !!edge && railMembers(api.layout, edge).length > 1;
    },
    hide: (id, edge, group) => (group ? api.autoHideGroup(id, edge) : api.autoHide(id, edge)),
    canDrag: () => api.options.allowDrag,
    autoFloat: (id, group) => api.options.autoFloatOnDrag === true && api.canPerform(id, 'float', group),
    previewFloat: (id, bounds, wholeGroup) => surface.previewFloat(id, bounds, wholeGroup),
    endFloatPreview: () => surface.endFloatPreview(),
    float: (id, bounds, wholeGroup) => commit(placeFloatingPanel(api.layout, id, bounds, wholeGroup)),
    refresh,
    move: api.move,
    moveGroup: api.moveGroup,
  });
}
