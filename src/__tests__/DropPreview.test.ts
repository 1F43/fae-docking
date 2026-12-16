import { expect, it, vi } from 'vitest';
import { DropPreview } from '../browser/dropPreview';
import type { EdgeRails } from '../browser/edgeRails';

it('resolves overlapping floating panels without reading the layers of missed panels', () => {
  const root = document.createElement('div');
  const bounds = { x: 0, y: 0, width: 800, height: 600 };
  Object.defineProperties(root, {
    clientWidth: { value: bounds.width },
    clientHeight: { value: bounds.height },
    elementFromPoint: { value: () => null },
  });
  root.getBoundingClientRect = () => DOMRect.fromRect(bounds);
  const layers = new Map<Element, number>();
  for (const [index, level] of [1, 4, 4, 8].entries()) {
    const shell = root.appendChild(document.createElement('dialog'));
    shell.open = true;
    shell.dataset.floating = '';
    shell.dataset.panel = String(index);
    shell.dataset.floatWindow = String(index);
    shell.getBoundingClientRect = () => new DOMRect(index === 3 ? 400 : 100, 100, 200, 200);
    layers.set(shell, level);
  }
  const styles = vi.spyOn(window, 'getComputedStyle').mockImplementation(element =>
    ({ zIndex: String(layers.get(element)) }) as CSSStyleDeclaration);
  const preview = new DropPreview(root, () => [], () => bounds, () => undefined,
    { dropTarget: () => undefined } as unknown as EdgeRails, key => key, () => true, () => undefined);
  try {
    expect(preview.show(200, 200, 'source')).toEqual({ anchor: '1', side: 'center' });
    expect(styles).toHaveBeenCalledTimes(3);
    const mutations = new MutationObserver(() => {});
    mutations.observe(root, { attributes: true, subtree: true });
    expect(preview.show(201, 201, 'source')?.anchor).toBe('1');
    expect(mutations.takeRecords()).toHaveLength(0);
    mutations.disconnect();
    expect(preview.show(200, 200, 'source', true, '1')?.anchor).toBe('2');
    preview.beginDrag(['1', '2']);
    expect(preview.show(200, 200, 'source')?.anchor).toBe('0');
    preview.endDrag();
    expect(root.querySelector('.ui-workspace-drop')).toBeNull();
  } finally {
    styles.mockRestore();
  }
});
