/** Exercises workspace parity in a real browser using click, keyboard, and form input interactions. */

import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const entry = fileURLToPath(new URL('./fixtures/react-workspace.jsx', import.meta.url));
const root = fileURLToPath(new URL('../../', import.meta.url));
const source = await build({
  stdin: { contents: await readFile(entry, 'utf8'), loader: 'jsx', resolveDir: root },
  bundle: true, write: false, loader: { '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' },
});
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {channel:'chrome'});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<main style="display:block;height:640px"></main>');
  await page.addStyleTag({ content: await readFile(new URL('../../dist/browser.css', import.meta.url), 'utf8') });
  await page.addScriptTag({content:source.outputFiles[0].text});
  const tab = id => page.getByRole('tab', { name:'Editor orders:' + id, exact:true });
  const check = (fn, arg) => page.waitForFunction(fn, arg);
  await tab(1).waitFor();
  const editor = page.getByLabel('orders:1', {exact:true});
  await editor.fill('limit order draft');
  await editor.evaluate(el => { window.originalEditor = el; });
  const market = page.getByLabel('Market orders:1');
  await market.fill('NQ');
  await market.evaluate(el => { window.originalHeader = el; });
  const ribbon = page.getByLabel('Ribbon market');
  await ribbon.fill('RTY');

  await tab(2).click();
  await check(() => originalEditor.dataset.visible === 'false');
  await page.evaluate(() => dock.close('orders:1'));
  assert.deepEqual(await page.evaluate(() => log.blocked.at(-1)), {closed:0, blocked:1, reason:'Unsaved order'});
  await tab(1).click();
  await page.evaluate(() => controls.setVisible(false));
  await check(() => originalEditor.dataset.visible === 'false');
  await page.evaluate(() => controls.setVisible(true));
  await check(() => originalEditor.dataset.visible === 'true');
  await page.evaluate(() => dock.fold('orders:1', true));
  await check(() => originalEditor.dataset.visible === 'false');
  await page.evaluate(() => dock.fold('orders:1', false));
  assert.equal(await editor.evaluate(el => el === originalEditor && el.value === 'limit order draft'), true);
  assert.equal(await market.evaluate(el => el === originalHeader && el.value === 'NQ'), true);

  await tab(1).click({button:'right'});
  assert.ok(await page.getByText('Editor actions', {exact:true}).isVisible());
  assert.ok(await page.getByRole('separator').last().isVisible());
  assert.ok(await page.getByRole('button', {name:'Unavailable'}).isDisabled());
  const prices = page.getByRole('checkbox', {name:'Live prices'});
  await prices.click();
  await tab(1).click({button:'right'});
  assert.equal(await prices.getAttribute('aria-checked'), 'true');
  const anchor = await page.evaluate(() => log.anchor);
  assert.ok(await page.evaluate(() => dock.getMenuElement('orders:1', 'locked').disabled));
  assert.equal(anchor.panelId, 'orders:1');
  assert.equal(anchor.location, 'tab');
  assert.ok(anchor.x > 0 && anchor.y > 0 && anchor.connected);
  await page.keyboard.press('Escape');
  await page.getByRole('button', {name:'Add tab',exact:true}).click();
  assert.deepEqual((await page.evaluate(() => log.picker)).slice(0,2), ['orders:1','Add tab']);

  const count = await page.evaluate(() => log.changes.length);
  await page.evaluate(() => controls.setLayout({...dock.layout, activeTab:'orders:2'}));
  await check(() => dock.layout.activeTab === 'orders:2');
  assert.equal(await page.evaluate(() => log.changes.length), count);
  assert.equal(await page.evaluate(() => dock.canUndo), false);
  await page.evaluate(() => controls.setLayout({type:'leaf', tabs:[], activeTab:''}));
  await check(() => log.blocked.length === 2);
  assert.deepEqual(await page.evaluate(() => dock.layout.tabs), ['orders:1','orders:2']);
  await tab(1).click();
  assert.equal(await page.evaluate(() => log.changes.length), count + 1);
  assert.equal(await page.evaluate(() => dock.canUndo), true);
  assert.equal(await page.evaluate(() => dock.layout.tabMarketSelections['orders:1'].symbol), 'ES');

  const bar = page.locator('[part="fixed-bar"]');
  const panelTop = () => page.evaluate(() => dock.getGroupElement('orders:1').getBoundingClientRect().top);
  const before = await panelTop();
  await bar.getByRole('button', {name:'Collapse bar'}).click();
  assert.equal(await panelTop(), before - 40);
  await check(() => document.querySelector('[aria-label="Ribbon market"]').dataset.visible === 'false');
  const saved = await page.evaluate(() => dock.saveLayout());
  await bar.click({button:'right'});
  assert.equal(await page.evaluate(() => log.anchor.location), 'bar');
  await page.getByRole('button', {name:'Close bar', exact:true}).click();
  assert.ok(await bar.isHidden());
  await page.evaluate(snapshot => dock.restoreLayout(snapshot), saved);
  await bar.getByRole('button', {name:'Expand bar'}).click();
  assert.equal(await ribbon.inputValue(), 'RTY');
  assert.equal(await panelTop(), before);
  await check(() => log.size > 0);

  await page.evaluate(() => dock.closeGroup('orders:1'));
  assert.deepEqual(await page.evaluate(() => log.blocked.at(-1)), {closed:1, blocked:1, reason:'Unsaved order'});
  assert.deepEqual(await page.evaluate(() => log.closed), ['orders:2']);
  assert.equal(await editor.evaluate(el => el === originalEditor), true);
  await page.evaluate(() => controls['orders:1'].setDirty(false));
  await tab(1).click({button:'right'});
  await page.getByRole('group', {name:'Panel actions'}).getByRole('button', {name:'Close tab',exact:true}).click();
  await page.getByRole('button', {name:'Choose a panel'}).click();
  await tab(3).waitFor();
  assert.deepEqual(await page.evaluate(() => log.closed), ['orders:2','orders:1']);
  assert.deepEqual(await page.evaluate(() => log.mounts), {'orders:1':1,'orders:2':1,'orders:3':1});
  assert.deepEqual(await page.evaluate(() => log.unmounts), {'orders:1':1,'orders:2':1});
  await page.evaluate(() => {
    controls['orders:3'].setDirty(true);
    controls.setLayout({ type: 'leaf', activeTab: '', tabs: [] });
  });
  await check(() => log.blocked.length === 4);
  assert.deepEqual(await page.evaluate(() => dock.layout.tabs), ['orders:3']);
  await page.evaluate(() => { window.historyBeforeGuard = dock.saveLayout(); dock.undo(); });
  assert.equal(await page.evaluate(() => dock.saveLayout() === historyBeforeGuard && dock.canUndo), true);
  await page.evaluate(() => dock.restoreLayout(JSON.stringify({ version: 1, layout: {type:'leaf',tabs:[],activeTab:''} })));
  assert.equal(await page.evaluate(() => dock.saveLayout() === historyBeforeGuard), true);
  assert.deepEqual(await page.evaluate(() => log.closed), ['orders:2','orders:1']);
  assert.deepEqual(errors, []);
  console.log('React DockWorkspace passed close guards, hidden panel and header identity, controlled layouts, menus and fixed ribbon.');
} finally {
  await browser.close();
}
