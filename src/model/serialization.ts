/** Validates, serializes, and migrates dock layout snapshots. */

import type { DockLayoutNode } from './tree';

/** Validate at persistence/import boundaries, not on every pointer frame. */
export function validateDockLayout(value: unknown, { maxDepth = 64, maxPanels = 10000 } = {}): asserts value is DockLayoutNode<string, object> {
  const ids = new Set<string>(), objects = new Set<object>();
  let nodes = 0;
  const visit = (value: unknown, depth: number) => {
    if (!value || typeof value !== 'object' || depth > maxDepth || objects.has(value) || ++nodes > maxPanels * 2 + 1) throw new Error('Invalid, cyclic, or excessive docking layout');
    objects.add(value);
    const node = value as Record<string, unknown>;
    if (node.type === 'leaf') {
      if (!Array.isArray(node.tabs) || typeof node.activeTab !== 'string') throw new Error('Invalid dock leaf');
      const tabs = new Set<string>();
      for (const id of node.tabs) {
        if (typeof id !== 'string' || !id || ids.has(id) || ids.size >= maxPanels) throw new Error('Panel IDs must be nonempty and unique');
        ids.add(id);
        tabs.add(id);
      }
      if (tabs.size ? !tabs.has(node.activeTab) : node.activeTab !== '') throw new Error('Active tab must belong to its leaf; an empty leaf uses an empty string');
      const position = node.headerPosition;
      if (position !== undefined && (typeof position !== 'string' || !['left', 'right', 'top', 'bottom'].includes(position)))
        throw new Error('Invalid group header position');
      if (node.tabGroups !== undefined) {
        const members = new Set<string>(), names = new Set<string>();
        if (!Array.isArray(node.tabGroups)) throw new Error('Invalid tab groups');
        for (const set of node.tabGroups) {
          if (!set || typeof set.id !== 'string' || !set.id || names.has(set.id) || typeof set.label !== 'string' ||
              !Array.isArray(set.tabs)) throw new Error('Invalid tab group');
          names.add(set.id);
          for (const id of set.tabs) {
            if (!tabs.has(id) || members.has(id)) throw new Error('Invalid tab group');
            members.add(id);
          }
        }
      }
      for (const field of ['tabNames', 'tabLinkColors', 'tabComponents']) {
        const record = node[field];
        if (record === undefined) continue;
        if (!record || typeof record !== 'object' || Array.isArray(record) || Object.values(record).some(v => typeof v !== 'string')) throw new Error(`Invalid dock leaf ${field}`);
      }
    } else if (node.type === 'split') {
      if ((node.direction !== 'row' && node.direction !== 'column') || typeof node.ratio !== 'number' || !Number.isFinite(node.ratio) || node.ratio <= 0 || node.ratio >= 1) throw new Error('Invalid dock split');
      visit(node.first, depth + 1); visit(node.second, depth + 1);
    } else throw new Error('Unknown docking node type');
  };
  visit(value, 0);
}
export const DOCK_SNAPSHOT_VERSION = 1;
/** Receives the persisted `layout` payload of an older snapshot (version 0 for an unversioned payload, which may be a bare tree) and returns one in the current shape; it is validated afterwards. */
export type DockLayoutMigration = (layout: unknown, fromVersion: number) => unknown;
export interface DeserializeDockLayoutOptions { maxCharacters?: number; migrate?: DockLayoutMigration; }
export function serializeDockLayout<T extends object>(layout: DockLayoutNode<string, T>): string {
  validateDockLayout(layout);
  return JSON.stringify({ version: DOCK_SNAPSHOT_VERSION, layout });
}
export function deserializeDockLayout<T extends object = object>(json: string, options: number | DeserializeDockLayoutOptions = {}): DockLayoutNode<string, T> {
  const { maxCharacters = 8 * 1024 * 1024, migrate } = typeof options === 'number' ? { maxCharacters: options } : options;
  if (json.length > maxCharacters) throw new Error('Docking snapshot exceeds size limit');
  const value = JSON.parse(json);
  const unversioned = value !== null && typeof value === 'object' && !('version' in value);
  const version = unversioned ? 0 : value?.version;
  let layout: unknown = unversioned && !('layout' in value) ? value : value?.layout;
  if (version !== DOCK_SNAPSHOT_VERSION) {
    if (!migrate || typeof version !== 'number' || !(version < DOCK_SNAPSHOT_VERSION)) throw new Error('Unsupported docking snapshot version');
    layout = migrate(layout, version);
  }
  validateDockLayout(layout);
  return layout;
}
