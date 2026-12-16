/** Connects geometry, header, and panels for group view. */

import type { Bounds } from './geometry';
import { drawHeader } from './header';
import type { PanelHosts } from './panels';
import type { BrowserGroup, DockAppearance } from './types';

export class GroupView {
  readonly frame: HTMLElement;
  readonly header: HTMLElement;
  readonly chrome: HTMLElement;
  group?: BrowserGroup;
  lastBounds?: Bounds;
  lastHeaderHeight?: number;
  appearance?: Readonly<DockAppearance>;
  maximized?: boolean;
  preserveGroupControl?: boolean;
  disposeHeader?: ReturnType<typeof drawHeader>;

  constructor(root: HTMLElement, id: string) {
    const frame = root.ownerDocument.createElement('section');
    const header = root.ownerDocument.createElement('header');
    frame.className = 'dock-leaf ui-group-frame';
    frame.setAttribute('part', 'group');
    frame.dataset.group = id;
    header.className = 'dock-header ui-group-header';
    header.setAttribute('part', 'header');
    const chrome = root.ownerDocument.createElement('div');
    chrome.className = 'ui-group-chrome';
    chrome.append(header);
    frame.append(chrome);
    root.append(frame);
    this.frame = frame;
    this.header = header;
    this.chrome = chrome;
  }

  updateHeader(config: Parameters<typeof drawHeader>[1], detached: boolean, hosts: PanelHosts, next: BrowserGroup) {
    const focused = (this.header.getRootNode() as Document | ShadowRoot).activeElement;
    const focusTab = this.header.contains(focused) ? (focused as HTMLElement).dataset.tab : undefined;
    const previous = this.group;
    const reuse = previous && this.appearance === config.options && previous.activeTab !== next.activeTab &&
      Object.keys(previous).length === Object.keys(next).length &&
      (Object.keys(next) as (keyof BrowserGroup)[]).every(key => key === 'activeTab' || previous[key] === next[key])
      ? this.disposeHeader?.strip : undefined;
    if (reuse && !detached && !this.preserveGroupControl && this.maximized === config.maximized &&
        this.disposeHeader?.select(config.group)) return true;
    this.disposeHeader?.(!!reuse);
    hosts.parkHeaders(this.header);
    const control =
      (detached || this.preserveGroupControl) && this.header.querySelector<HTMLElement>('[data-group-actions]');
    this.preserveGroupControl = false;
    this.disposeHeader = drawHeader(this.header, control ? { ...config, groupActions: () => control } : config, reuse);
    if (focusTab)
      this.header
        .querySelector<HTMLElement>('[data-tab="' + CSS.escape(focusTab) + '"]')
        ?.focus({ preventScroll: true });
    return !!reuse;
  }
}
