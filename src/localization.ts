/** Resolves the docking locale and looks up localized control labels with message overrides. */

import { createLocaleResolver } from '@fae-suite/core/locale';

export interface DockText {
  dragPanel: string; expandPanel: string; collapsePanel: string; merge: string; tabName: string;
  resizePanels: string; resizeAlignedPanels: string; panelDialog: string; dockPanel: string; dock: string;
  showPanelAsDialog: string; addPanel: string; closeTab: string; noPanels: string;
  dockLeft: string; dockRight: string; dockTop: string; dockBottom: string;
}

export const dockMessages = {
  en: { dragPanel: 'Drag panel', expandPanel: 'Expand panel', collapsePanel: 'Collapse panel', merge: 'Merge', tabName: 'Tab name',
    resizePanels: 'Resize panels', resizeAlignedPanels: 'Resize aligned panels together', panelDialog: 'Panel dialog', dockPanel: 'Dock panel', dock: 'Dock',
    showPanelAsDialog: 'Show panel as dialog', addPanel: 'Add panel', closeTab: 'Close tab', noPanels: 'No panels',
    dockLeft: 'Dock left', dockRight: 'Dock right', dockTop: 'Dock top', dockBottom: 'Dock bottom' },
  de: { dragPanel: 'Panel ziehen', expandPanel: 'Panel erweitern', collapsePanel: 'Panel einklappen', merge: 'Zusammenführen', tabName: 'Tab-Name',
    resizePanels: 'Panelgröße ändern', resizeAlignedPanels: 'Ausgerichtete Panels gemeinsam skalieren', panelDialog: 'Panel-Dialog', dockPanel: 'Panel andocken', dock: 'Andocken',
    showPanelAsDialog: 'Panel als Dialog anzeigen', addPanel: 'Panel hinzufügen', closeTab: 'Tab schließen', noPanels: 'Keine Panels',
    dockLeft: 'Links andocken', dockRight: 'Rechts andocken', dockTop: 'Oben andocken', dockBottom: 'Unten andocken' },
  es: { dragPanel: 'Arrastrar panel', expandPanel: 'Expandir panel', collapsePanel: 'Contraer panel', merge: 'Combinar', tabName: 'Nombre de la pestaña',
    resizePanels: 'Cambiar el tamaño de los paneles', resizeAlignedPanels: 'Redimensionar juntos los paneles alineados', panelDialog: 'Diálogo del panel', dockPanel: 'Acoplar panel', dock: 'Acoplar',
    showPanelAsDialog: 'Mostrar panel como diálogo', addPanel: 'Añadir panel', closeTab: 'Cerrar pestaña', noPanels: 'Sin paneles',
    dockLeft: 'Acoplar a la izquierda', dockRight: 'Acoplar a la derecha', dockTop: 'Acoplar arriba', dockBottom: 'Acoplar abajo' },
  fr: { dragPanel: 'Faire glisser le panneau', expandPanel: 'Développer le panneau', collapsePanel: 'Réduire le panneau', merge: 'Fusionner', tabName: "Nom de l'onglet",
    resizePanels: 'Redimensionner les panneaux', resizeAlignedPanels: 'Redimensionner ensemble les panneaux alignés', panelDialog: 'Boîte de dialogue du panneau', dockPanel: 'Ancrer le panneau', dock: 'Ancrer',
    showPanelAsDialog: 'Afficher le panneau en boîte de dialogue', addPanel: 'Ajouter un panneau', closeTab: "Fermer l'onglet", noPanels: 'Aucun panneau',
    dockLeft: 'Ancrer à gauche', dockRight: 'Ancrer à droite', dockTop: 'Ancrer en haut', dockBottom: 'Ancrer en bas' },
  zh: { dragPanel: '拖动面板', expandPanel: '展开面板', collapsePanel: '折叠面板', merge: '合并', tabName: '标签名称',
    resizePanels: '调整面板大小', resizeAlignedPanels: '同时调整对齐面板的大小', panelDialog: '面板对话框', dockPanel: '停靠面板', dock: '停靠',
    showPanelAsDialog: '以对话框显示面板', addPanel: '添加面板', closeTab: '关闭标签', noPanels: '无面板',
    dockLeft: '停靠到左侧', dockRight: '停靠到右侧', dockTop: '停靠到顶部', dockBottom: '停靠到底部' },
} as const satisfies Record<string, DockText>;

export type DockLanguage = keyof typeof dockMessages;

export const resolveDockLocale = createLocaleResolver(Object.keys(dockMessages) as DockLanguage[], 'en');

export function createDockText(locale?: string, messages?: Partial<DockText>): DockText {
  return { ...dockMessages[resolveDockLocale(locale).language], ...messages };
}
