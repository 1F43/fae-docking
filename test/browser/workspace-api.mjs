/** Exercises workspace API in a real browser using click, keyboard, pointer, and form input interactions. */

import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { createWorkspacePage, withBrowser } from './browser.mjs';

const entry = fileURLToPath(new URL('../../dist/index.js', import.meta.url));
const lib = await build({
  entryPoints: [entry],
  format: 'iife',
  globalName: 'docking',
  bundle: true,
  write: false,
  loader: { '.css': 'empty' },
});

await withBrowser(async (browser) => {
  const page = await createWorkspacePage(browser, { viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addScriptTag({ content: lib.outputFiles[0].text });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => {
    const host = document.createElement('div');
    host.style.cssText = 'width:800px;height:500px';
    document.body.append(host);
    window.testHost = host;
    const dock = window.checkDock = docking.createDock(host, {
      initialPanels: [{ id: 'one' }, { id: 'two', position: { referencePanel: 'one', direction: 'right' } }],
      canDrop: (id, target) => target.side !== 'left',
      panel: () => ({ allowNativePopout: true, mount() {} }),
    });
    window.changes = [];
    dock.on('panelLocationChanged', e => changes.push([e.id, e.location?.kind]));
    dock.on('popoutClosed', e => changes.push(['closed', ...e.panelIds]));
    dock.focusPanel('one');
  });
  await page.keyboard.press('F6');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.tab), 'two');
  await page.keyboard.press('Alt+ArrowLeft');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.tab), 'one');
  await page.keyboard.press('Control+m');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.locator('.ui-group-drop-region').count(), 0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+m');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.locator('.ui-group-drop-region[data-side=bottom]').count(), 1);
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => checkDock.layout.direction), 'column');
  assert.deepEqual(await page.evaluate(() => {
    const dock = checkDock;
    dock.autoHide('two','left');
    const opened = dock.openFlyout('two'), active = dock.getOpenFlyout();
    dock.closeFlyout();
    return [opened, active, dock.getOpenFlyout() ?? null, dock.openFlyout('missing'), changes.some(([id, kind]) => id === 'two' && kind === 'autoHide')];
  }), [true, 'two', null, false, true]);
  const [child] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => checkDock.popoutGroup('one'))]);
  assert.deepEqual(await page.evaluate(() => [checkDock.getPanelLocation('one').kind,
    checkDock.getPanelLocation('one').window === checkDock.getPopouts()[0].window]), ['popout', true]);
  await child.close();
  await page.waitForFunction(() => changes.some(([event]) => event === 'closed'));
  assert.equal(await page.evaluate(() => checkDock.getPanelLocation('one').kind), 'docked');
  await page.evaluate(() => checkDock.dispose());
  for (const factory of ['createSplitview','createGridview','createPaneview']) {
    const result = await page.evaluate(name => {
      const counts = {}, changes = [];
      function pane(id) {
        return { id, mount(host) {
          counts[id] = (counts[id] ?? 0) + 1;
          host.textContent = id;
          return () => { counts[id]--; };
        } };
      }
      const vertical = name === 'createPaneview';
      const panes = [pane('a'), pane('b')];
      const view = name === 'createGridview' ? docking[name](testHost, panes, { direction: 'row', first: 'a', second: 'b' })
        : docking[name](testHost, panes);
      const stop = view.onLayoutChange(layout => changes.push(layout));
      const frame = testHost.querySelector('section');
      const initial = frame.firstElementChild;
      view.addPane(pane('c'), { reference:'b', side:vertical ? 'bottom' : 'right' });
      const sized = view.setPaneSize('a', 220, vertical ? 'height' : 'width');
      const size = frame.getBoundingClientRect()[vertical ? 'height' : 'width'];
      view.removePane('c');
      const live = frame.firstElementChild === initial && counts.a === 1 && counts.c === 0;
      stop();
      view.removePane('b');
      view.removePane('a');
      view.addPane(pane('d'));
      view.dispose();
      return [sized, Math.round(size), changes.length, live, Object.values(counts).every(count => count === 0)];
    }, factory);
    assert.deepEqual(result, [true, 220, 3, true, true], factory);
  }
  await page.evaluate(() => {
    window.disclosureView = docking.createPaneview(testHost, [{
      id: 'disclosure', title: 'Disclosure pane', expanded: false,
      mount(host) {
        const input = host.appendChild(document.createElement('input'));
        input.setAttribute('aria-label', 'Pane content');
      },
    }]);
    testHost.id = 'disclosure-test';
  });
  const disclosure = page.locator('#disclosure-test').getByRole('button', { name: 'Disclosure pane' });
  assert.equal(await disclosure.getAttribute('aria-expanded'), 'false');
  await disclosure.press('Enter');
  assert.equal(await disclosure.getAttribute('aria-expanded'), 'true');
  assert.equal(await disclosure.evaluate(button => document.getElementById(button.getAttribute('aria-controls')).hidden), false);
  await page.getByRole('textbox', { name: 'Pane content' }).focus();
  await page.evaluate(() => disclosureView.setExpanded('disclosure', false));
  assert.equal(await disclosure.evaluate(button => document.activeElement === button), true);
  await page.evaluate(() => disclosureView.dispose());
  await page.evaluate(() => testHost.remove());
  const touchPage = await createWorkspacePage(browser, { hasTouch: true, isMobile: true, viewport: { width: 460, height: 580 } });
  await touchPage.addScriptTag({ content: lib.outputFiles[0].text });
  await touchPage.evaluate(() => {
    const host = document.createElement('div');
    host.id = 'overflow-test';
    host.style.cssText = 'position:fixed;inset:0 auto auto 0;width:310px;height:180px;z-index:1000';
    document.body.append(host);
    const tabs = Array.from({ length: 12 }, (_, index) => 'Channel ' + index);
    docking.createDock(host, {
      layout: { type: 'leaf', tabs, activeTab: tabs[0] },
      panel: () => ({ mount() {} }),
    });
  });
  const viewport = touchPage.locator('#overflow-test [role=tablist]').first();
  const rightArrow = touchPage.locator('#overflow-test .ui-scroll-arrow').last();
  assert.equal(await rightArrow.textContent(), '›');
  await touchPage.addStyleTag({ content: '.dock-header button { height: 14px; }' });
  await rightArrow.waitFor({ state: 'visible' });
  assert.ok(await rightArrow.evaluate(button => button.offsetHeight === button.parentElement.clientHeight));
  await rightArrow.hover();
  await touchPage.mouse.wheel(60, 0);
  await touchPage.waitForFunction(() => document.querySelector('#overflow-test [role=tablist]').scrollLeft > 0);
  await viewport.evaluate(el => { el.scrollLeft = 0; });
  await touchPage.mouse.wheel(0, 70);
  await touchPage.waitForFunction(() => document.querySelector('#overflow-test [role=tablist]').scrollLeft > 0);
  assert.ok(await viewport.evaluate(el => {
    el.scrollLeft = 0;
    return el.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true }));
  }), 'At the start, the outer page should receive an upward wheel');
  const bounds = await viewport.boundingBox();
  const client = await touchPage.context().newCDPSession(touchPage);
  const y = bounds.y + bounds.height / 2;
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: bounds.x + bounds.width - 10, y }] });
  for (let f = 1; f <= 5; f++) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: bounds.x + bounds.width * (1 - f / 6), y }] });
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touchPage.waitForFunction(() => document.querySelector('#overflow-test [role=tablist]').scrollLeft > 10);
  assert.equal(await touchPage.locator('#overflow-test [data-floating]').count(), 0);
  await touchPage.close();

  const checkPlacement = reduced => page.evaluate(reduced => {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0';
    document.body.append(host);
    const dock = docking.createDock(host, { initialPanels: [{ id: 'home' }], panel: () => ({ mount() {} }),
      appearance: { defaultDockEdge: 'right' } });
    const tinted = id => dock.getTabElement(id).hasAttribute('data-ui-highlight');
    const initial = tinted('home');
    dock.addPanel({ id: 'new' });
    const split = dock.layout.type === 'split';
    dock.setHighlightedPanels(['home', 'new']);
    if (!['home', 'new'].every(id => dock.getTabElement(id).hasAttribute('data-dock-highlighted')))
      throw new Error('Matching tabs did not highlight');
    dock.setHighlightedPanels([]);
    if (host.querySelector('[data-dock-highlighted]')) throw new Error('Picker preview persisted after clearing');
    const panelShadow = id => dock.getGroupElement(id)
      .getAnimations({ subtree: true }).find(a => a.id === 'dock-arrival' && a.effect.pseudoElement === '::after');
    function checkCue(id) {
      const group = dock.getGroupElement(id);
      const shadow = panelShadow(id);
      if (reduced) {
        if (shadow || !host.querySelector('[data-panel="' + id + '"][data-ui-highlight]'))
          throw new Error('Expected a static highlight with reduced motion');
        return;
      }
      if (shadow?.effect.target !== group) throw new Error('Expected shadow on the full panel frame');
      if (shadow.effect.getTiming().duration < 3000) throw new Error('Arrival cue is too brief');
      const frames = shadow.effect.getKeyframes();
      if (!frames.some(frame => Number(frame.opacity) === 1) || Number(frames.at(-1).opacity) !== 0)
        throw new Error('Arrival cue should peak and fade');
    }
    checkCue('new');
    if (!tinted('new') || dock.getTabElement('new').getAnimations().some(a => a.id === 'dock-arrival'))
      throw new Error('The destination tab should keep a static tint');
    dock.setOptions({ defaultPanelPlacement: 'floating' });
    dock.addPanel({ id: 'float' });
    const floating = !!dock.getGroupElement('float')?.matches('[data-floating][open]');
    dock.addPanel({ id: 'sibling', position: { referencePanel: 'new', direction: 'center' } });
    const joined = dock.getGroupElement('sibling') === dock.getGroupElement('new');
    checkCue('sibling');
    dock.move('float', 'sibling', 'bottom');
    const redocked = tinted('float');
    const saved = dock.saveLayout();
    dock.close('float');
    dock.restoreLayout(saved);
    const restored = tinted('float');
    dock.dispose();
    host.remove();
    return { initial, split, floating, joined, redocked, restored };
  }, reduced);
  const expected = { initial: false, split: true, floating: true, joined: true, redocked: true, restored: false };
  assert.deepEqual(await checkPlacement(true), expected);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  assert.deepEqual(await checkPlacement(false), expected);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => {
    document.body.replaceChildren();
    const host = document.createElement('main');
    host.style.cssText = 'width:1100px;height:750px';
    document.body.append(host);
    window.log = [];
    window.menuMode = 'extend';
    const definition = {
      mount(host, id) {
        const editor = document.createElement('input');
        editor.dataset.editor = id;
        host.append(editor);
        const frame = document.createElement('iframe');
        frame.srcdoc = '<input>';
        frame.dataset.bodyFrame = id;
        host.append(frame);
      },
      mountHeader(host, id) {
        const input = document.createElement('input');
        input.dataset.header = id;
        input.style.width = '30px';
        host.append(input);
        if (id === 'A') {
          const frame = document.createElement('iframe');
          frame.srcdoc = '<input>';
          frame.dataset.headerFrame = id;
          frame.style.cssText = 'width:30px;height:20px';
          host.append(frame);
        }
      },
      contextMenu(context, defaults) {
        if (context.location === 'dialog') return [{ type: 'submenu', id: 'more', label: 'More actions', items: defaults }];
        const item = {
          id: 'inspect',
          label: 'Inspect ' + context.panelId,
          run: () => log.push('inspect:' + context.panelId),
        };
        return menuMode === 'replace'
          ? [item]
          : [...defaults.map((x) => (x.id === 'close-tab' ? { ...x, disabled: true } : x)), item];
      },
    };
    window.dock = docking.createDock(host, {
      locale: 'fr_CA',
      messages: { 'Add tab': 'Nouvel onglet' },
      appearance: { showAddButton: true, showClose: true },
      panel: () => definition,
      layout: docking.createDockRow(
        0.5,
        docking.createDockLeaf(['A', 'B'], 'A', { tabMarketSelections: { A: { symbol: 'ES' } } }),
        docking.createDockLeaf(['C', 'D'], 'C'),
      ),
    });
    for (const type of [
      'panelAdded',
      'panelMoved',
      'panelRemoved',
      'panelActivated',
      'panelDataChanged',
      'dialogChanged',
      'beforeDrag',
      'beforeDrop',
    ])
      dock.on(type, (event) => log.push(type + ':' + event.id));
  });
  const bodyFrame = page.frameLocator('[data-body-frame=A]').locator('input');
  const headerFrame = page.frameLocator('[data-header-frame=A]').locator('input');
  await bodyFrame.fill('body state');
  await headerFrame.fill('header state');
  const tab = (id) => page.getByRole('tab', { name: id, exact: true });
  await page.evaluate(() => {
    window.modalEditor = document.querySelector('[data-editor=A]');
    if (!window.modalEditor) throw new Error('Missing editor before opening dialog');
    dock.showDialog('A');
  });
  const modal = page.locator('dialog:modal');
  await modal.locator('[part~=header]').click({ button: 'right' });
  const menus = modal.locator('.ui-group-menu:popover-open');
  assert.equal(await menus.count(), 1);
  await modal.getByRole('button', { name: 'More actions' }).press('ArrowRight');
  assert.equal(await menus.count(), 2);
  await page.keyboard.press('Escape');
  assert.equal(await menus.count(), 1);
  await page.keyboard.press('Escape');
  assert.equal(await modal.locator('.ui-group-menu:popover-open').count(), 0);
  assert.equal(await modal.count(), 1);
  await page.keyboard.press('Escape');
  assert.equal(await modal.count(), 0);
  assert.ok(await page.evaluate(() => modalEditor === document.querySelector('[data-editor=A]')));
  assert.equal(await bodyFrame.inputValue(), 'body state');
  await tab('B').click({ button: 'right' });
  assert.ok(
    await page
      .locator('.ui-group-menu:popover-open')
      .getByRole('button', { name: "Fermer l'onglet" })
      .isDisabled(),
  );
  await page.getByRole('button', { name: 'Inspect B' }).click();
  await page.evaluate(() => (window.menuMode = 'replace'));
  await tab('B').click({ button: 'right' });
  assert.equal(await page.locator('.ui-group-menu:popover-open button').count(), 1);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    dock.setPanelData('A', { filters: ['bid'] });
    dock.floatPanel('C', { x: 200, y: 160, width: 360, height: 200 });
  });
  const float = page.locator('[data-floating][open]');
  const rect = await float.boundingBox(),
    start = await tab('A').boundingBox();
  await page.mouse.move(start.x + 12, start.y + 10);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2, { steps: 12 });
  await page.mouse.up();
  assert.equal(await float.count(), 1);
  assert.deepEqual(await float.getByRole('tab').allTextContents(), ['C', 'A']);
  assert.equal(await bodyFrame.inputValue(), 'body state');
  assert.equal(await headerFrame.inputValue(), 'header state');
  assert.ok(await page.evaluate(() => log.includes('beforeDrop:A')));
  const state = await page.evaluate(() => {
    const snapshot = dock.saveLayout();
    dock.restoreLayout(snapshot);
    const leaf = docking.findDockLeaf(dock.layout, 'A');
    return [
      dock.getPanelData('A'),
      leaf.tabMarketSelections.A,
      leaf.floatingGroups.A === leaf.floatingGroups.C,
    ];
  });
  assert.deepEqual(state, [{ filters: ['bid'] }, { symbol: 'ES' }, true]);
  await float.getByRole('tab', { name: 'C' }).click();
  assert.equal(await float.getAttribute('data-panel'), 'C');
  await float.getByRole('button', { name: 'Nouvel onglet' }).click();
  assert.equal(await float.getByRole('tab').count(), 3);
  await page.evaluate(() => {
    const stop = dock.on('beforeLayoutChange', (e) => e.preventDefault());
    dock.close('A');
    stop();
    dock.dockGroup('C');
    dock.showDialog('A');
  });
  assert.equal(await page.locator(':modal').count(), 1);
  await page.evaluate(() => dock.showDialog(null));
  assert.equal(await float.count(), 0);
  await page.evaluate(() => {
    dock.activate('A');
    dock.floatGroup('A');
  });
  assert.equal(await float.getByRole('tab').count(), 4);
  assert.equal(await bodyFrame.inputValue(), 'body state');
  assert.equal(await headerFrame.inputValue(), 'header state');
  await page.evaluate(() => {
    dock.setLocale('de_DE');
    dock.dockGroup('A');
    dock.setGroupConstraints('B', { maximumWidth: 250 });
  });
  assert.ok((await page.getByRole('button', { name: 'Tab hinzufügen' }).count()) > 0);
  const width = await tab('B').evaluate((el) => el.closest('[data-group]').getBoundingClientRect().width);
  assert.equal(width, 250);
  await page.evaluate(() => {
    dock.floatGroup('A');
  });
  await page.evaluate(() => {
    dock.moveGroup('A', 'B', 'center');
    dock.undo();
    dock.redo();
    dock.close('A');
  });
  assert.ok(
    await page.evaluate(
      () => log.includes('panelRemoved:A') && log.includes('panelDataChanged:A') && log.includes('inspect:B'),
    ),
  );
  await page.evaluate(() => {
    dock.setLocale('en');
    dock.setLayout(docking.createDockRow(0.5, docking.createDockLeaf('L'), docking.createDockLeaf('R')));
    dock.setGroupLocked('R', 'no-drop-target');
  });
  const dragTab = async (from, destination) => {
    const start = await tab(from).boundingBox();
    const end = await tab(destination).evaluate((el) =>
      el.closest('[data-group]').getBoundingClientRect().toJSON(),
    );
    await page.mouse.move(start.x + 10, start.y + 10);
    await page.mouse.down();
    await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await dragTab('L', 'R');
  assert.deepEqual(
    await page.getByRole('tab').allTextContents(),
    ['L', 'R'],
    await page.evaluate(() => dock.saveLayout()),
  );
  await page.evaluate(() => {
    dock.setGroupLocked('R', false);
    window.stopDrop = dock.on('beforeDrop', (e) => e.preventDefault());
  });
  await dragTab('L', 'R');
  assert.equal(await page.evaluate(() => dock.layout.type), 'split');
  await page.evaluate(() => {
    stopDrop();
    dock.on('externalDragOver', (e) => {
      if (e.nativeEvent.dataTransfer.types.includes('text/plain')) e.accept();
    });
    dock.on('externalDrop', (e) => {
      dock.addPanel({
        id: 'external',
        data: e.nativeEvent.dataTransfer.getData('text/plain'),
        position: { referencePanel: e.target.anchor, direction: 'center' },
      });
    });
    const transfer = new DataTransfer();
    transfer.setData('text/plain', 'external payload');
    const tab = document.querySelector('[data-tab="R"]');
    const rect = tab.closest('[data-group]').getBoundingClientRect();
    const init = {
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
      bubbles: true,
      cancelable: true,
      dataTransfer: transfer,
    };
    tab.dispatchEvent(new DragEvent('dragover', init));
    tab.dispatchEvent(new DragEvent('drop', init));
    dock.floatGroup('external', { x: 70, y: 80, width: 340, height: 240 });
    dock.activate('R');
    const copyHost = document.createElement('section');
    copyHost.style.cssText = 'width:600px;height:400px';
    document.body.append(copyHost);
    const copy = docking.createDock(copyHost, { panel: () => ({ mount() {} }) });
    copy.restoreLayout(dock.saveLayout());
    window.restored = [
      copy.getPanelData('external'),
      copyHost.querySelector('[data-floating][open]').dataset.panel,
    ];
    copy.dispose();
  });
  assert.deepEqual(await page.evaluate(() => restored), ['external payload', 'R']);
  const elementModule = await build({
    entryPoints: [fileURLToPath(new URL('../../dist/workspace/element.js', import.meta.url))],
    format: 'iife', globalName: 'DockElements', bundle: true, write: false,
  });
  await page.addScriptTag({ content: elementModule.outputFiles[0].text });
  await page.evaluate(() => {
    DockElements.defineDockWorkspace('test-responsive-dock');
    const workspace = document.createElement('test-responsive-dock');
    workspace.style.cssText = 'width:640px;height:320px';
    workspace.innerHTML = '<template data-panel="Readings">Body</template>' +
      '<template data-panel-header="Readings"><span data-dock-hide="when-narrow"><input aria-label="Filter" style="width:100px"></span>' +
      '<button data-dock-hide-when-narrow>Details</button></template>';
    workspace.options = { appearance: { showMaximize: true, showClose: true } };
    document.body.replaceChildren(workspace);
  });
  const workspace = page.locator('test-responsive-dock');
  const filter = workspace.getByRole('textbox', { name: 'Filter' });
  await filter.fill('unsaved edit');
  const original = await filter.elementHandle();
  await filter.blur();
  const resize = width => workspace.evaluate((el, pixels) => { el.style.width = pixels + 'px'; }, width);
  await resize(120);
  await workspace.getByRole('button', { name: 'Details' }).waitFor({ state: 'hidden' });
  await original.waitForElementState('hidden');
  const more = workspace.getByRole('button', { name: 'Group actions' });
  await more.click();
  assert.ok(await workspace.getByRole('button', { name: 'Close tab' }).isVisible());
  await page.keyboard.press('Escape');
  await resize(640);
  await original.waitForElementState('visible');
  assert.equal(await filter.inputValue(), 'unsaved edit');
  assert.ok(await filter.evaluate((el, first) => el === first, original));
  await filter.focus();
  await resize(115);
  assert.ok(await filter.isVisible());
  await filter.blur();
  await original.waitForElementState('hidden');
  await workspace.evaluate(el => el.api.setOptions({ hideWhenNarrow: ['close'] }));
  await resize(120);
  await workspace.locator('.ui-group-header [data-window-action="close"]').waitFor({ state: 'hidden' });
  assert.ok(await workspace.locator('.ui-group-header [data-window-action="maximize"]').isVisible());
  await workspace.evaluate(el => el.api.setOptions({ showMenuButton: false }));
  await workspace.locator('.ui-group-header [data-window-action="close"]').waitFor({ state: 'visible' });
  await resize(640);
  await workspace.evaluate(el => {
    el.api.setOptions({ hideWhenNarrow: true, showMenuButton: true });
    el.api.floatPanel('Readings', { x: 8, y: 8, width: 130, height: 180 });
  });
  const detached = workspace.locator('[data-floating][open] > .ui-detached-header');
  await detached.getByRole('button', { name: 'Group actions' }).click();
  assert.ok(await detached.getByRole('button', { name: 'Dock panel' }).isVisible());
  await detached.getByRole('button', { name: 'Dock panel' }).click();
  await original.waitForElementState('visible');
  assert.equal(await filter.inputValue(), 'unsaved edit');
  assert.deepEqual(errors, []);
  await page.close();
});
console.log(
  'Panel data, live headers, floating groups, menus, events, localization, add tab and search passed.',
);
