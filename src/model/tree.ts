/** Models dock leaves and splits and provides immutable tree operations. */

export type DockDropSide = 'left' | 'right' | 'top' | 'bottom' | 'center';
export type DockSplitDirection = 'row' | 'column';

export type DockLeafNode<TTabId extends string = string, TMetadata extends object = Record<string, never>> = {
  type: 'leaf';
  tabs: TTabId[];
  activeTab: TTabId;
} & TMetadata;

export interface DockSplitNode<TTabId extends string = string, TMetadata extends object = Record<string, never>> {
  type: 'split';
  direction: DockSplitDirection;
  ratio: number;
  first: DockLayoutNode<TTabId, TMetadata>;
  second: DockLayoutNode<TTabId, TMetadata>;
}

export type DockLayoutNode<TTabId extends string = string, TMetadata extends object = Record<string, never>> =
  | DockLeafNode<TTabId, TMetadata>
  | DockSplitNode<TTabId, TMetadata>;

export function createDockLeaf<TTabId extends string, TMetadata extends object = Record<string, never>>(
  tabs: TTabId | TTabId[],
  activeTab?: TTabId,
  metadata?: TMetadata,
): DockLeafNode<TTabId, TMetadata> {
  const values = Array.from(new Set(Array.isArray(tabs) ? tabs : tabs === '' ? [] : [tabs]));
  return { ...metadata, type: 'leaf', tabs: values, activeTab: activeTab && values.includes(activeTab) ? activeTab : values[0] ?? '' } as DockLeafNode<TTabId, TMetadata>;
}

function validRatio(ratio: number): number {
  if (!Number.isFinite(ratio) || ratio <= 0 || ratio >= 1) throw new RangeError('Dock split ratio must be between 0 and 1');
  return ratio;
}

export const createDockRow = <TTabId extends string, TMetadata extends object>(
  ratio: number,
  first: DockLayoutNode<TTabId, TMetadata>,
  second: DockLayoutNode<TTabId, TMetadata>,
): DockSplitNode<TTabId, TMetadata> => ({ type: 'split', direction: 'row', ratio: validRatio(ratio), first, second });

export const createDockColumn = <TTabId extends string, TMetadata extends object>(
  ratio: number,
  first: DockLayoutNode<TTabId, TMetadata>,
  second: DockLayoutNode<TTabId, TMetadata>,
): DockSplitNode<TTabId, TMetadata> => ({ type: 'split', direction: 'column', ratio: validRatio(ratio), first, second });

export function collectDockTabIds<TTabId extends string, TMetadata extends object>(
  node: DockLayoutNode<TTabId, TMetadata> | null | undefined,
  result: TTabId[] = [],
): TTabId[] {
  if (!node || typeof node !== 'object') return result;
  if (node.type === 'leaf') result.push(...node.tabs);
  else {
    collectDockTabIds(node.first, result);
    collectDockTabIds(node.second, result);
  }
  return result;
}

/** Keeps the first occurrence of each tab ID, dropping emptied leaves; returns the same tree when unique. */
export function dedupeDockTabIds<TTabId extends string, TMetadata extends object>(
  root: DockLayoutNode<TTabId, TMetadata>,
): DockLayoutNode<TTabId, TMetadata> {
  const seen = new Set<TTabId>(), visited = new Set<object>();
  const visit = (node: DockLayoutNode<TTabId, TMetadata>, depth: number): DockLayoutNode<TTabId, TMetadata> | null => {
    // Leave malformed or cyclic input untouched so validation reports it.
    if (!node || typeof node !== 'object' || visited.has(node) || depth > 64) return node;
    visited.add(node);
    if (node.type === 'leaf') {
      if (!Array.isArray(node.tabs)) return node;
      const tabs = node.tabs.filter(id => !seen.has(id) && !!seen.add(id));
      if (tabs.length === node.tabs.length) return node;
      if (tabs.length === 0) return null;
      return { ...node, tabs, activeTab: tabs.includes(node.activeTab) ? node.activeTab : tabs[0]! };
    }
    if (node.type !== 'split') return node;
    const first = visit(node.first, depth + 1), second = visit(node.second, depth + 1);
    if (first === null || second === null) return first ?? second;
    return first === node.first && second === node.second ? node : { ...node, first, second };
  };
  return visit(root, 0) ?? createDockLeaf<TTabId, TMetadata>([]);
}

export function hasEmptyDockLeaf<TTabId extends string, TMetadata extends object>(node: DockLayoutNode<TTabId, TMetadata>): boolean {
  if (node.type === 'leaf') return node.tabs.length === 0;
  return hasEmptyDockLeaf(node.first) || hasEmptyDockLeaf(node.second);
}

export function fillEmptyDockLeaf<TTabId extends string, TMetadata extends object>(
  node: DockLayoutNode<TTabId, TMetadata>,
  tabId: TTabId,
): DockLayoutNode<TTabId, TMetadata> {
  if (node.type === 'leaf') {
    return node.tabs.length === 0 ? { ...node, tabs: [tabId], activeTab: tabId } : node;
  }
  const first = fillEmptyDockLeaf(node.first, tabId);
  if (first !== node.first) return { ...node, first };
  const second = fillEmptyDockLeaf(node.second, tabId);
  return second === node.second ? node : { ...node, second };
}

export function findDockLeaf<TTabId extends string, TMetadata extends object>(
  root: DockLayoutNode<TTabId, TMetadata>,
  tabId: TTabId | '',
): DockLeafNode<TTabId, TMetadata> | null {
  if (root.type === 'leaf') {
    const matches = tabId === '' ? root.tabs.length === 0 : root.tabs.includes(tabId);
    return matches ? root : null;
  }
  return findDockLeaf(root.first, tabId) ?? findDockLeaf(root.second, tabId);
}

export function removeDockTab<TTabId extends string, TMetadata extends object>(
  root: DockLayoutNode<TTabId, TMetadata>,
  tabId: TTabId,
): [DockLayoutNode<TTabId, TMetadata> | null, boolean] {
  if (root.type === 'leaf') {
    if (!root.tabs.includes(tabId)) return [root, false];
    const tabs = root.tabs.filter((value) => value !== tabId);
    if (tabs.length === 0) return [null, true];
    return [{ ...root, tabs, activeTab: root.activeTab === tabId ? tabs[0] : root.activeTab }, true];
  }
  const [first, foundFirst] = removeDockTab(root.first, tabId);
  if (foundFirst) return [first === null ? root.second : { ...root, first }, true];
  const [second, foundSecond] = removeDockTab(root.second, tabId);
  if (foundSecond) return [second === null ? root.first : { ...root, second }, true];
  return [root, false];
}

export function removeDockLeaf<TTabId extends string, TMetadata extends object>(
  root: DockLayoutNode<TTabId, TMetadata>,
  tabId: TTabId | '',
): [DockLayoutNode<TTabId, TMetadata> | null, DockLeafNode<TTabId, TMetadata> | null] {
  if (root.type === 'leaf') {
    const matches = tabId === '' ? root.tabs.length === 0 : root.tabs.includes(tabId);
    return matches ? [null, root] : [root, null];
  }
  const [first, firstLeaf] = removeDockLeaf(root.first, tabId);
  if (firstLeaf) return [first === null ? root.second : { ...root, first }, firstLeaf];
  const [second, secondLeaf] = removeDockLeaf(root.second, tabId);
  if (secondLeaf) return [second === null ? root.first : { ...root, second }, secondLeaf];
  return [root, null];
}

export function addDockTab<TTabId extends string, TMetadata extends object>(
  root: DockLayoutNode<TTabId, TMetadata>,
  targetTabId: TTabId | '',
  tabId: TTabId,
  updateMetadata?: (leaf: DockLeafNode<TTabId, TMetadata>) => Partial<TMetadata>,
): DockLayoutNode<TTabId, TMetadata> {
  if (findDockLeaf(root, tabId)) return root;
  return updateDockLeaf(root, targetTabId, (current) => ({
    ...current, ...updateMetadata?.(current), type: 'leaf', tabs: [...current.tabs, tabId], activeTab: tabId,
  }));
}

/** Rebuild only the path to the first matching leaf. Missing targets preserve identity. */
export function updateDockLeaf<TTabId extends string, TMetadata extends object>(
  root: DockLayoutNode<TTabId, TMetadata>,
  targetTabId: TTabId | '',
  update: (leaf: DockLeafNode<TTabId, TMetadata>) => DockLayoutNode<TTabId, TMetadata>,
): DockLayoutNode<TTabId, TMetadata> {
  if (root.type === 'leaf') {
    const matches = targetTabId === '' ? root.tabs.length === 0 : root.tabs.includes(targetTabId);
    if (!matches) return root;
    return update(root);
  }
  const first = updateDockLeaf(root.first, targetTabId, update);
  if (first !== root.first) return { ...root, first };
  const second = updateDockLeaf(root.second, targetTabId, update);
  return second === root.second ? root : { ...root, second };
}

export function insertDockLeaf<TTabId extends string, TMetadata extends object>(
  root: DockLayoutNode<TTabId, TMetadata>,
  targetTabId: TTabId | '',
  inserted: DockLeafNode<TTabId, TMetadata>,
  side: Exclude<DockDropSide, 'center'>,
): DockLayoutNode<TTabId, TMetadata> {
  return updateDockLeaf(root, targetTabId, (target) => {
    const direction = side === 'left' || side === 'right' ? 'row' : 'column';
    const insertedFirst = side === 'left' || side === 'top';
    return {
      type: 'split',
      direction,
      ratio: 0.5,
      first: insertedFirst ? inserted : target,
      second: insertedFirst ? target : inserted,
    };
  });
}
