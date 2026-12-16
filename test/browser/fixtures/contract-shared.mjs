/** Supplies the shared panes, size constraints, and panel resolvers used by adapter contract tests. */

import { createDock } from '@fae-suite/docking';

export const sizes = [() => window.calls.push(0), () => window.calls.push(1)];
export const resolvers = ['A', 'B'].map((name) => (id) => (id === 'alias' ? name : id));
export const initialPanels = [{ id: 'a', component: 'A' }];
export const panelOptions = () => ({ closeBehavior: 'retain' });
export const panes = [{ id: 'one' }, { id: 'two' }];
export const region = { direction: 'row', first: 'one', second: 'two' };
export const ready = (api) => {
  window.d = api;
};
export const fail = () => {
  throw new Error('fixture panel failed');
};

window.secondWorkspace = (withinRoot = false) => {
  const host = document.createElement('section');
  host.style.cssText = 'height:350px;width:640px';
  (withinRoot ? document.querySelector('main') : document.body).append(host);
  return createDock(host, { panels: {}, initialPanels: [] });
};
