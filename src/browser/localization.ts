/** Looks up translated dock labels with the browser locale and message overrides. */

import { createMessageFormatter } from '@fae-suite/core/locale';
import { dockMessages, resolveDockLocale, type DockText } from '../localization';

const entries: Record<string, readonly [string, string, string, string]> = {
  'Closed panels': ['Panneaux fermés', 'Paneles cerrados', 'Geschlossene Bereiche', '已关闭的面板'],
  'Reopen {name}': ['Rouvrir {name}', 'Volver a abrir {name}', '{name} wieder öffnen', '重新打开{name}'],
  left: ['gauche', 'izquierda', 'links', '左侧'],
  right: ['droite', 'derecha', 'rechts', '右侧'],
  top: ['haut', 'arriba', 'oben', '顶部'],
  bottom: ['bas', 'abajo', 'unten', '底部'],
  center: ['centre', 'centro', 'Mitte', '中央'],
  'Enter to dock': ['Entrée pour ancrer', 'Intro para acoplar', 'Eingabe zum Andocken', '按回车停靠'],
  Unavailable: ['Indisponible', 'No disponible', 'Nicht verfügbar', '不可用'],
  'Tab selects a panel. Arrows choose a side. Home selects center. Escape cancels.': [
    'Tab sélectionne un panneau. Les flèches choisissent un côté. Début sélectionne le centre. Échap annule.',
    'Tab selecciona un panel. Las flechas eligen un lado. Inicio selecciona el centro. Esc cancela.',
    'Tab wählt ein Panel, die Pfeiltasten eine Seite. Pos1 wählt die Mitte. Esc bricht ab.',
    '按 Tab 选择面板，方向键选择停靠方向，Home 选择中央，Esc 取消。'
  ],
  'Scroll tabs up': ['Faire défiler les onglets vers le haut', 'Desplazar pestañas hacia arriba', 'Tabs nach oben scrollen', '向上滚动标签'],
  'Scroll tabs down': ['Faire défiler les onglets vers le bas', 'Desplazar pestañas hacia abajo', 'Tabs nach unten scrollen', '向下滚动标签'],
  'Drop tab to return to workspace': ['Déposer l’onglet pour le ramener dans l’espace de travail', 'Soltar la pestaña para devolverla al espacio de trabajo', 'Tab ablegen, um ihn in den Arbeitsbereich zurückzuholen', '松开标签以移回工作区'],
  'Open group in new window': ['Ouvrir le groupe dans une nouvelle fenêtre', 'Abrir el grupo en otra ventana', 'Gruppe in neuem Fenster öffnen', '在新窗口中打开组'],
  'Return group to workspace': ['Ramener le groupe dans l’espace de travail', 'Devolver el grupo al espacio de trabajo', 'Gruppe in den Arbeitsbereich zurückholen', '将组移回工作区'],
  'Move floating group': ['Déplacer le groupe flottant', 'Mover el grupo flotante', 'Schwebende Gruppe verschieben', '移动浮动组'],
  'Add tab': ['Ajouter un onglet', 'Añadir pestaña', 'Tab hinzufügen', '添加标签'],
  'Docking workspace': ['Espace d’ancrage', 'Área de acoplamiento', 'Andockbereich', '停靠工作区'],
  Panels: ['Panneaux', 'Paneles', 'Panels', '面板'],
  'Select a tab': ['Sélectionner un onglet', 'Seleccionar una pestaña', 'Tab auswählen', '选择标签'],
  'Panel actions': ['Actions du panneau', 'Acciones del panel', 'Panelaktionen', '面板操作'],
  'Rename tab': ['Renommer l’onglet', 'Cambiar nombre de pestaña', 'Tab umbenennen', '重命名标签'],
  'Float panel': ['Faire flotter le panneau', 'Hacer flotante el panel', 'Panel lösen', '浮动面板'],
  'Float group': ['Faire flotter le groupe', 'Hacer flotante el grupo', 'Gruppe lösen', '浮动组'],
  'Dock group': ['Ancrer le groupe', 'Acoplar grupo', 'Gruppe andocken', '停靠组'],
  'Close group': ['Fermer le groupe', 'Cerrar grupo', 'Gruppe schließen', '关闭组'],
  'Collapse bar': ['Réduire la barre', 'Contraer barra', 'Leiste einklappen', '折叠栏'],
  'Expand bar': ['Développer la barre', 'Expandir barra', 'Leiste ausklappen', '展开栏'],
  'Pin tab': ['Épingler l’onglet', 'Fijar pestaña', 'Tab anheften', '固定标签'],
  'Unpin tab': ['Désépingler l’onglet', 'Desfijar pestaña', 'Tab lösen', '取消固定标签'],
  'Auto-hide group': [
    'Masquer automatiquement le groupe',
    'Ocultar grupo automáticamente',
    'Gruppe automatisch ausblenden',
    '自动隐藏组',
  ],
  'Auto-hide panel': [
    'Masquer automatiquement le panneau',
    'Ocultar panel automáticamente',
    'Panel automatisch ausblenden',
    '自动隐藏面板',
  ],
  'Expand group': ['Développer le groupe', 'Expandir grupo', 'Gruppe ausklappen', '展开组'],
  'Collapse group': ['Réduire le groupe', 'Contraer grupo', 'Gruppe einklappen', '折叠组'],
  'Restore group': ['Restaurer le groupe', 'Restaurar grupo', 'Gruppe wiederherstellen', '还原组'],
  'Maximize group': ['Agrandir le groupe', 'Maximizar grupo', 'Gruppe maximieren', '最大化组'],
  'Group actions': ['Actions du groupe', 'Acciones del grupo', 'Gruppenaktionen', '组操作'],
  'Drag group or click for actions': [
    'Faire glisser le groupe ou cliquer pour les actions',
    'Arrastrar el grupo o pulsar para ver acciones',
    'Gruppe ziehen oder für Aktionen klicken',
    '拖动组或点击以查看操作',
  ],
  Pin: ['Épingler', 'Fijar', 'Anheften', '固定'],
  'Return panel to its dock': [
    'Ré-ancrer le panneau',
    'Volver a acoplar el panel',
    'Panel wieder andocken',
    '重新停靠面板',
  ],
  'Keep this panel docked at this edge': [
    'Garder le panneau ancré à ce bord',
    'Mantener el panel acoplado en este borde',
    'Panel an dieser Kante fixieren',
    '将面板固定在此边缘',
  ],
  'Maximize panel': ['Agrandir le panneau', 'Maximizar panel', 'Panel maximieren', '最大化面板'],
  'Restore panel': ['Restaurer le panneau', 'Restaurar panel', 'Panel wiederherstellen', '还原面板'],
  'Close panel': ['Fermer le panneau', 'Cerrar panel', 'Panel schließen', '关闭面板'],
  'Pin panel': ['Épingler le panneau', 'Fijar panel', 'Panel anheften', '固定面板'],
  'Pin group': ['Épingler le groupe', 'Fijar grupo', 'Gruppe anheften', '固定组'],
  'Close dialog': ['Fermer la boîte de dialogue', 'Cerrar diálogo', 'Dialog schließen', '关闭对话框'],
  'Close bar': ['Fermer la barre', 'Cerrar barra', 'Leiste schließen', '关闭栏'],
  'Auto-hide': ['Masquage automatique', 'Ocultar automáticamente', 'Automatisch ausblenden', '自动隐藏'],
  'Resize aligned panels': [
    'Redimensionner les panneaux alignés',
    'Redimensionar paneles alineados',
    'Ausgerichtete Panels skalieren',
    '调整对齐面板大小',
  ],
  'Resize floating panel': [
    'Redimensionner le panneau flottant',
    'Redimensionar panel flotante',
    'Schwebendes Panel skalieren',
    '调整浮动面板大小',
  ],
  'Scroll tabs left': [
    'Faire défiler les onglets vers la gauche',
    'Desplazar pestañas a la izquierda',
    'Tabs nach links scrollen',
    '向左滚动标签',
  ],
  'Scroll tabs right': [
    'Faire défiler les onglets vers la droite',
    'Desplazar pestañas a la derecha',
    'Tabs nach rechts scrollen',
    '向右滚动标签',
  ],
  'Unpin from left': [
    'Désépingler à gauche',
    'Desfijar a la izquierda',
    'Anheftung links lösen',
    '取消左侧固定',
  ],
  'left auto-hidden panels': [
    'Panneaux masqués à gauche',
    'Paneles ocultos a la izquierda',
    'Ausgeblendete Panels links',
    '左侧自动隐藏面板',
  ],
  'Resize left flyout': [
    'Redimensionner le volet à gauche',
    'Redimensionar el panel a la izquierda',
    'Ausklappbereich links skalieren',
    '调整左侧弹出面板大小',
  ],
  'Unpin from right': [
    'Désépingler à droite',
    'Desfijar a la derecha',
    'Anheftung rechts lösen',
    '取消右侧固定',
  ],
  'right auto-hidden panels': [
    'Panneaux masqués à droite',
    'Paneles ocultos a la derecha',
    'Ausgeblendete Panels rechts',
    '右侧自动隐藏面板',
  ],
  'Resize right flyout': [
    'Redimensionner le volet à droite',
    'Redimensionar el panel a la derecha',
    'Ausklappbereich rechts skalieren',
    '调整右侧弹出面板大小',
  ],
  'Unpin from top': ['Désépingler en haut', 'Desfijar arriba', 'Anheftung oben lösen', '取消顶部固定'],
  'top auto-hidden panels': [
    'Panneaux masqués en haut',
    'Paneles ocultos arriba',
    'Ausgeblendete Panels oben',
    '顶部自动隐藏面板',
  ],
  'Resize top flyout': [
    'Redimensionner le volet en haut',
    'Redimensionar el panel arriba',
    'Ausklappbereich oben skalieren',
    '调整顶部弹出面板大小',
  ],
  'Unpin from bottom': ['Désépingler en bas', 'Desfijar abajo', 'Anheftung unten lösen', '取消底部固定'],
  'bottom auto-hidden panels': [
    'Panneaux masqués en bas',
    'Paneles ocultos abajo',
    'Ausgeblendete Panels unten',
    '底部自动隐藏面板',
  ],
  'Resize bottom flyout': [
    'Redimensionner le volet en bas',
    'Redimensionar el panel abajo',
    'Ausklappbereich unten skalieren',
    '调整底部弹出面板大小',
  ],
};

export function createDockTranslator(
  locale?: string,
  overrides?: Readonly<Record<string, string | undefined>>,
) {
  const { language } = resolveDockLocale(locale);
  const index = ['fr', 'es', 'de', 'zh'].indexOf(language);
  const catalog = new Map<string, string>();
  for (const key of Object.keys(dockMessages.en) as (keyof DockText)[])
    catalog.set(dockMessages.en[key], dockMessages[language][key]);
  for (const [key, values] of Object.entries(entries)) catalog.set(key, values[index] ?? key);
  return createMessageFormatter(catalog, overrides);
}
