/** Uses the Core handle for Docking dividers and applies the dock handle class. */

import { splitterElement as createHandle, type SplitterProps } from '@fae-suite/core/splitter';

export function splitterElement(doc: Document, grip: 'segment' | 'aligned', props: () => SplitterProps) {
  const control = createHandle(doc, grip, props);
  control.element.classList.add('dock-splitter');
  return control;
}
