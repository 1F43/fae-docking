/** Renders dock tabs and wires selection, keyboard navigation, and inline renaming. */

import { bindSelectionIndicator, createTabStrip } from '@fae-suite/core/tabs';
import { dockIcon } from './dockIcon';
import { edgeShortcuts } from './gestures';
import type { BrowserDock, BrowserGroup, DockPanelDefinition } from './types';

export function drawTabList(
  tabs: HTMLElement,
  group: BrowserGroup,
  dock: BrowserDock,
  panel: (id: string) => DockPanelDefinition,
  panelDomId: (id: string) => string,
  placement: string,
) {
  const doc = tabs.ownerDocument,
    t = dock.translate;
  const sorted = [...group.tabs].sort(
    (a, b) => Number(group.pinnedTabs?.includes(b) ?? false) - Number(group.pinnedTabs?.includes(a) ?? false),
  );
  const buttons = new Map<string, HTMLElement>();
  const editors = new Map<string, () => void>();
  const title = (id: string) => group.tabNames?.[id] || panel(id).title || id;
  const strip = createTabStrip(tabs, {
    ids: sorted, selected: group.activeTab, title, onSelect: id => dock.activate(id),
    onNavigate: id => dock.focusPanel(id), onRename: (id, name) => dock.rename(id, name), renameLabel: t('Tab name'),
    configureTab(tab, id) {
      buttons.set(id, tab);
      tab.className = 'dock-tab';
      tab.setAttribute('part', group.activeTab === id ? 'tab active-tab' : 'tab');
      tab.dataset.tab = id;
      const body = panelDomId(id);
      tab.id = body + '-' + placement + '-tab';
      tab.setAttribute('aria-controls', body);
      if (dock.keyboardShortcuts) tab.setAttribute('aria-keyshortcuts', edgeShortcuts + ' F6 Shift+F6 Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown Control+m');
      const color = group.tabLinkColors?.[id];
      if (color) tab.style.setProperty('--ui-tab-accent', color);
      try {
        const content = panel(id).tabLabel?.(doc);
        if (content) tab.replaceChildren(content);
      } catch (error) { console.error(error); tab.textContent = title(id); }
      if (group.pinnedTabs?.includes(id)) {
        tab.dataset.pinned = '';
        tab.append(dockIcon(doc, 'pin'));
      }
    },
  });
  const sets = group.tabGroups?.filter(set => set.tabs.some(id => sorted.includes(id))) ?? [];
  for (const set of sets) {
    const members = set.tabs.map(id => buttons.get(id)).filter((tab): tab is HTMLElement => !!tab);
    const chip = doc.createElement('button');
    chip.type = 'button';
    chip.className = 'ui-tab-group-label';
    chip.textContent = set.label;
    chip.setAttribute('aria-expanded', String(!set.collapsed));
    if (set.color) chip.style.setProperty('--ui-tab-group-color', set.color);
    chip.onclick = () => dock.setTabGroup(group.activeTab, { ...set, tabs: members.map(tab => tab.dataset.tab!), collapsed: !set.collapsed });
    chip.draggable = true;
    chip.ondragstart = event => {
      event.dataTransfer?.setData('application/x-ui-tab-group', JSON.stringify([group.groupId, set.id]));
      event.stopPropagation();
    };
    chip.ondragover = event => { if (event.dataTransfer?.types.includes('application/x-ui-tab-group')) event.preventDefault(); };
    chip.ondrop = event => {
      const payload = event.dataTransfer?.getData('application/x-ui-tab-group');
      if (!payload) return;
      event.preventDefault();
      try {
        const [source, key] = JSON.parse(payload);
        if (source === group.groupId && sets.some(item => item.id === key))
          dock.moveTabGroup(group.activeTab, key, (group.tabGroups ?? []).findIndex(item => item.id === set.id));
      } catch { return; }
    };
    chip.onkeydown = event => {
      if (!event.altKey || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
      const index = (group.tabGroups ?? []).findIndex(item => item.id === set.id);
      event.preventDefault();
      dock.moveTabGroup(group.activeTab, set.id, index + (event.key === 'ArrowLeft' ? -1 : 1));
    };
    tabs.append(chip, ...members);
    for (const tab of members) if (set.collapsed) tab.hidden = true;
  }
  for (const id of sorted) editors.set(id, () => strip.rename(id));
  const indicator = bindSelectionIndicator(tabs);
  function positionIndicator(id: string) {
    const button = buttons.get(id);
    tabs.style.setProperty('--dock-selection-color', button?.style.getPropertyValue('--ui-tab-accent') || '');
    indicator.update(button);
  }
  let selected = group.activeTab;
  positionIndicator(selected);
  function select(id: string) {
    if (selected === id) return;
    strip.setSelected(id);
    buttons.get(selected)?.setAttribute('part', 'tab');
    buttons.get(id)?.setAttribute('part', 'tab active-tab');
    selected = id;
    positionIndicator(id);
  }
  return {
    sorted, editors, title, select, button: (id: string) => buttons.get(id),
    dispose() {
      indicator.dispose();
      strip.dispose();
      editors.clear();
      buttons.clear();
    },
  };
}
