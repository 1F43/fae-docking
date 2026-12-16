/** Exercises workspace regressions in a real browser using click and pointer interactions. */

import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { createWorkspacePage, withBrowser } from './browser.mjs';

const bundle = await build({
  entryPoints: [fileURLToPath(new URL('../../dist/index.js', import.meta.url))],
  bundle: true, format: 'iife', globalName: 'docking', write: false, outdir: 'site',
});

await withBrowser(async browser => {
  const page = await createWorkspacePage(browser);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const css = bundle.outputFiles.find(file => file.path.endsWith('.css'));
  if (css) await page.addStyleTag({ content: css.text });
  await page.addScriptTag({ content: bundle.outputFiles.find(file => file.path.endsWith('.js')).text });
  await page.evaluate(() => {
    const host = document.createElement('main');
    host.style.cssText = 'width:840px;height:540px';
    document.body.append(host);
    const inputs = window.inputs = new Map();
    const spec = {
      allowNativePopout: true,
      mountHeader(host, id) {
        const field = host.ownerDocument.createElement('input');
        field.value = id + ' controls';
        field.dataset.controls = id;
        host.append(field);
      },
      mount(el, id) {
        const input = el.ownerDocument.createElement('input');
        inputs.set(id, input);
        input.value = id + ' draft';
        el.append(input);
      },
    };
    window.workspace = docking.createDock(host, {
      layout: docking.createDockRow(.7, docking.createDockLeaf(['a','b','c']), docking.createDockLeaf('d')),
      panel: id => id === 'broken' ? { mount() { throw Error('Failed to load view'); } } : spec,
      groupActions: () => document.createElement('input'),
    });
  });
  const selection = await page.evaluate(() => {
    const host = document.body.appendChild(document.createElement('main'));
    host.style.cssText = 'width:800px;height:420px';
    const fields = new Map(), headers = new Map(), added = [];
    const dock = docking.createDock(host, {
      layout: docking.createDockRow(.5, docking.createDockLeaf(['editor', 'notes', 'locked']), docking.createDockLeaf('other')),
      appearance: { renderer: 'always', showAddButton: true, showClose: true, tabOverflow: 'menu' },
      onAddTab: id => added.push(id),
      panel: id => ({
        canClose: () => id !== 'locked',
        mount(target) {
          const field = target.appendChild(document.createElement('input'));
          field.value = id + ' draft';
          fields.set(id, field);
        },
        mountHeader(target) {
          const field = target.appendChild(document.createElement('input'));
          field.value = id + ' filter';
          headers.set(id, field);
        },
      }),
    });
    const frame = dock.getGroupElement('editor');
    const add = frame.querySelector('.ui-add-tab');
    const chooser = frame.querySelector('.ui-tabs-menu');
    const input = fields.get('editor'), control = headers.get('editor');
    const veto = dock.on('beforeLayoutChange', e => e.preventDefault());
    dock.activate('notes');
    const respectedVeto = chooser.textContent === 'editor';
    veto();
    dock.activate('notes');
    add.click();
    const sameChrome = add === frame.querySelector('.ui-add-tab') && chooser.textContent === 'notes';
    dock.activate('locked');
    const guarded = !frame.querySelector('[data-window-action="close"]');
    dock.activate('editor');
    const ratio = dock.layout.ratio;
    host.querySelector('.ui-browser-divider').dispatchEvent(new KeyboardEvent('keydown', {
      key: 'ArrowRight', bubbles: true, cancelable: true,
    }));
    const resized = dock.layout.ratio !== ratio && dock.layout.first.activeTab === 'editor';
    const survived = fields.get('editor') === input && input.value === 'editor draft' &&
      headers.get('editor') === control && frame.contains(control) && control.value === 'editor filter';
    dock.dispose();
    host.remove();
    return { respectedVeto, sameChrome, guarded, added, resized, survived };
  });
  assert.deepEqual(selection, {
    respectedVeto: true, sameChrome: true, guarded: true, added: ['notes'], resized: true, survived: true,
  });
  const scroll = await page.evaluate(async () => {
    const host = document.body.appendChild(document.createElement('div'));
    host.style.cssText = 'width:320px;height:160px';
    const names = Array.from({ length: 40 }, (_, i) => 'document-' + i);
    const dock = docking.createDock(host, { layout: docking.createDockLeaf(names), panel: () => ({
      mount(body) { body.appendChild(document.createElement('div')).style.height = '500px'; },
    }) });
    const last = dock.getTabElement(names.at(-1)), strip = last.parentElement;
    const x = window.scrollX, y = window.scrollY;
    dock.activate(names.at(-1));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const tab = last.getBoundingClientRect(), area = strip.getBoundingClientRect();
    const visible = strip.scrollLeft > 0 && tab.right <= area.right + 1 && tab.left >= area.left - 1;
    const thumb = strip.parentElement.querySelector('.ui-overlay-thumb[data-axis="x"]:not([hidden])');
    const shared = thumb && getComputedStyle(strip).scrollbarWidth === 'none' &&
      getComputedStyle(thumb).height === '3px' && getComputedStyle(thumb).borderTopLeftRadius === '1.5px';
    const stationary = window.scrollX === x && window.scrollY === y;
    const panel = host.querySelector('.ui-panel-host[open] .ui-panel-body');
    const panelThumb = panel.parentElement.querySelector('.ui-overlay-thumb[data-axis="y"]:not([hidden])');
    const sharedPanel = panelThumb && getComputedStyle(panel).scrollbarWidth === 'none' && getComputedStyle(panelThumb).width === '3px';
    dock.setOptions({ tabOverflow: 'menu' });
    host.querySelector('.ui-tabs-menu').click();
    const entries = host.querySelector('.ui-group-menu:popover-open .ui-menu-entries');
    const menuThumb = entries?.parentElement.querySelector('.ui-overlay-thumb[data-axis="y"]:not([hidden])');
    const sharedMenu = menuThumb && getComputedStyle(entries).scrollbarWidth === 'none' && getComputedStyle(menuThumb).width === '3px';
    dock.dispose();
    host.remove();
    return { visible, stationary, shared: !!shared, sharedPanel: !!sharedPanel, sharedMenu: !!sharedMenu };
  });
  assert.deepEqual(scroll, { visible: true, stationary: true, shared: true, sharedPanel: true, sharedMenu: true });
  const independentPanels = await page.evaluate(() => {
    const host = document.createElement('main');
    document.body.append(host);
    const peer = docking.createDock(host, { layout: docking.createDockLeaf('a'), panel: () => ({ mount() {} }) });
    try {
      const target = dock => document.getElementById(dock.getTabElement('a').getAttribute('aria-controls'));
      const original = target(workspace), second = target(peer);
      return original !== second && original?.contains(inputs.get('a')) && host.contains(second);
    } finally {
      peer.dispose();
      host.remove();
    }
  });
  assert.equal(independentPanels, true, 'Tabs in two workspaces with the same panel name control their own panels');

  const actual = await page.evaluate(() => {
    const d = workspace;
    const input = d.getGroupElement('a').querySelector('[data-group-actions]');
    const tab = d.getTabElement('a');
    input.value = 'editing';
    input.focus();
    d.setPanelData('a', { latest: 1 });
    const stable = input === document.activeElement && tab === d.getTabElement('a') && !d.canUndo;
    d.move('a', 'd', 'center');
    d.setPanelData('a', { latest: 2 });
    d.undo();
    const latest = d.getPanelData('a');
    d.add('broken');
    const failed = document.querySelector('[data-panel="broken"] [role=alert]')?.textContent;
    d.rename('d', 'Healthy');
    d.close('broken');
    return { stable, latest, failed };
  });
  assert.deepEqual(actual, { stable: true, latest: { latest: 2 }, failed: 'Failed to load view' });

  for (const side of ['left','top','right','bottom','center']) {
    const result = await page.evaluate(side => {
      const d = workspace, snapshot = d.saveLayout();
      d.autoHide('a', 'left');
      d.autoHide('b', 'left');
      d.floatPanel('d');
      d.moveGroup('a','d',side);
      const moved = ['a','b','d'].every(id => d.getPanelLocation(id).kind === 'floating');
      d.restoreLayout(snapshot);
      return moved;
    }, side);
    assert.ok(result, side);
  }

  for (const closed of ['a','b','c']) {
    const snapshot = await page.evaluate(() => workspace.saveLayout());
    const [child] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => workspace.popoutGroup('a'))]);
    await child.getByRole('tab', { name: closed, exact: true }).waitFor();
    const result = await page.evaluate(closed => {
      const d = workspace, remaining = ['a','b','c'].filter(id => id !== closed);
      const before = remaining.map(id => inputs.get(id));
      d.close(closed);
      const child = d.getPopouts()[0]?.window;
      const live = remaining.every((id, i) => inputs.get(id) === before[i] &&
        inputs.get(id).value === id + ' draft' && inputs.get(id).ownerDocument === child?.document);
      d.returnPopoutTab(remaining[0]);
      const last = remaining[1];
      const separated = d.getPanelLocation(last)?.kind === 'popout' &&
        d.getPanelLocation(remaining[0])?.kind === 'docked';
      d.close(last);
      return { live, separated, closed: child?.closed };
    }, closed);
    assert.deepEqual(result, { live: true, separated: true, closed: true });
    await page.evaluate(saved => workspace.restoreLayout(saved), snapshot);
  }

  const [child] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => workspace.popoutGroup('a'))]);
  const first = await child.getByRole('tab', { name: 'a', exact: true }).boundingBox();
  const main = await child.locator('[data-panel][open]').boundingBox();
  await child.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  await child.mouse.down();
  await child.mouse.move(main.x + main.width / 2, main.y + main.height - 16, { steps: 14 });
  await child.mouse.up();
  assert.equal(await child.locator('[data-panel][open]').count(), 2);
  const result = await page.evaluate(() => {
    const d = workspace;
    const input = inputs.get('a');
    window.header = d.getGroupElement('a').querySelector('[data-controls=a]');
    header.value = 'custom header draft';
    d.addPanel({ id: 'e', position: { referencePanel: 'a', direction: 'right' } });
    return input === inputs.get('a') && input.value === 'a draft' && d.getPopouts().length === 1;
  });
  assert.ok(result);
  await child.locator('[data-panel="e"] .ui-panel-body input').waitFor();
  assert.equal(await child.locator('[data-panel][open]').count(), 3);
  await page.evaluate(() => workspace.returnPopout('a'));
  assert.ok(await page.evaluate(() => ['a','b','c','e'].every(id => workspace.getPanelLocation(id).kind === 'docked' &&
    inputs.get(id).ownerDocument === document && inputs.get(id).value === id + ' draft')));
  await page.evaluate(() => workspace.activate('a'));
  assert.ok(await page.evaluate(() => header === workspace.getGroupElement('a').querySelector('[data-controls=a]') &&
    header.value === 'custom header draft'));

  const roundTrip = await page.evaluate(() => {
    const d = workspace;
    d.popoutGroup('b');
    const saved = d.saveLayout({ includePopouts: true });
    d.returnPopout('b');
    d.restoreLayout(saved, { restorePopouts: true });
    const restored = d.getPanelLocation('b').kind;
    d.returnPopout('b');
    const statuses = [];
    d.on('dialogChanged', e => statuses.push(['dialog', e.id]));
    d.on('maximizedChanged', e => statuses.push(['max', e.id]));
    d.maximize('e');
    d.showDialog('e');
    d.close('e');
    return { restored, statuses };
  });
  assert.equal(roundTrip.restored, 'popout');
  assert.ok(roundTrip.statuses.some(([kind, id]) => kind === 'max' && id === null));
  assert.ok(roundTrip.statuses.some(([kind, id]) => kind === 'dialog' && id === null));

  const controls = await page.evaluate(() => {
    const host = document.querySelector('main');
    workspace.dispose();
    const registry = { a: { capabilities: { float: false, autoHide: false }, mount() {} } };
    const d = docking.createDock(host, {
      layout: docking.createDockRow(.5, docking.createDockLeaf('a'), docking.createDockLeaf('later')),
      missingComponent: 'placeholder', panels: registry,
    });
    const placeholder = d.getGroupElement('later') && host.querySelector('[data-panel="later"]').textContent.includes('later');
    const handle = d.getPanelHandle('a');
    const sizes = [];
    const stop = handle.observe(value => sizes.push(value.width));
    const sized = d.setPaneSize('a', 240);
    const width = d.getGroupElement('a').getBoundingClientRect().width;
    d.autoHide('a', 'left');
    d.floatPanel('a');
    const placement = handle.location.kind;
    registry.later = { mount(body) { body.textContent = 'Loaded'; } };
    d.refreshPanels('later');
    const loaded = host.querySelector('[data-panel="later"] .ui-panel-body').textContent;
    stop();
    d.dispose();
    let mounted = 0;
    const view = docking.createSplitview(host, ['a','b'].map(id => ({ id, mount() { mounted++; } })));
    const original = view.layout;
    view.setPaneSize('a', 240);
    view.setLayout(original);
    const restored = original === view.layout;
    view.dispose();
    return { placeholder, observed: sizes.length > 0, sized, width, placement, loaded, restored, mounted };
  });
  assert.deepEqual(controls, { placeholder: true, observed: true, sized: true, width: 240,
    placement: 'docked', loaded: 'Loaded', restored: true, mounted: 2 });

  assert.deepEqual(errors, []);
  await page.close();
});
console.log('Docking metadata, rail moves, failed mounts, native sibling lifetime and native splits passed.');

