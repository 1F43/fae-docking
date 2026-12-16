/** Wraps the Core splitter with the existing class for standalone Docking handles. */

import { createSplitter as mountSplitter, type StandaloneSplitterOptions } from '@fae-suite/core/splitter';

export type { StandaloneSplitterOptions } from '@fae-suite/core/splitter';

export function createSplitter(host: HTMLElement, options: StandaloneSplitterOptions) {
  const withClass = (next: StandaloneSplitterOptions) => ({
    ...next,
    className: next.className ? 'dock-splitter ' + next.className : 'dock-splitter',
  });
  const splitter = mountSplitter(host, withClass(options));
  return { ...splitter, update(next: StandaloneSplitterOptions) { splitter.update(withClass(next)); } };
}
