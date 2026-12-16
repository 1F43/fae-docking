/** Provides copy styles, follow theme, and viewport for popout document. */

export function copyStyles(source: HTMLElement, target: Document) {
  const doc = source.ownerDocument;
  const base = target.createElement('base');
  base.href = doc.baseURI;
  target.head.append(base);
  const viewport = target.createElement('meta');
  viewport.name = 'viewport';
  viewport.content =
    doc.querySelector<HTMLMetaElement>('meta[name=viewport]')?.content ?? 'width=device-width, initial-scale=1';
  target.head.append(viewport);
  const scope = source.getRootNode();
  for (const origin of 'host' in scope ? [doc, scope as ShadowRoot] : [doc]) {
    for (const sheet of origin.querySelectorAll('style, link[rel~="stylesheet"]'))
      target.head.append(target.importNode(sheet, true));
    for (const sheet of origin.adoptedStyleSheets ?? []) {
      const style = target.createElement('style');
      style.textContent = Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
      target.head.append(style);
    }
  }
}

export function followTheme(source: HTMLElement, root: HTMLElement) {
  const owner = source.ownerDocument;
  const target = root.ownerDocument.documentElement;
  const ancestors: Element[] = [];
  for (let node: Element | null = source; node; ) {
    ancestors.push(node);
    node = node.assignedSlot ?? node.parentElement ?? (node.getRootNode() as ShadowRoot).host;
  }
  let previous = new Map<string, string>();
  function sync() {
    const computed = owner.defaultView!.getComputedStyle(source);
    const next = new Map<string, string>();
    for (let i = 0, count = computed.length; i < count; i++) {
      const name = computed[i];
      if (!name.startsWith('--')) continue;
      const value = computed.getPropertyValue(name);
      if (previous.get(name) !== value) {
        target.style.setProperty(name, value);
        root.style.setProperty(name, value);
      }
      next.set(name, value);
    }
    for (const name of previous.keys())
      if (!next.has(name)) {
        target.style.removeProperty(name);
        root.style.removeProperty(name);
      }
    previous = next;
    target.style.colorScheme = computed.colorScheme;
    target.className = owner.documentElement.className;
    root.ownerDocument.body.className = (owner.body.className + ' ui-popout-page').trim();
    for (const name of ['data-theme', 'dir', 'lang']) {
      const value = ancestors.find((node) => node.hasAttribute(name))?.getAttribute(name);
      if (value == null) target.removeAttribute(name);
      else target.setAttribute(name, value);
    }
  }
  const observer = new MutationObserver(sync);
  sync();
  for (const node of ancestors)
    observer.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'dir', 'lang'] });
  return () => observer.disconnect();
}
