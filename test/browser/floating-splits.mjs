/** Exercises floating splits in a real browser using pointer and form input interactions. */

import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { createWorkspacePage, withBrowser } from './browser.mjs';

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../../dist/index.js', import.meta.url))],
  bundle: true,
  format: 'iife',
  globalName: 'docking',
  write: false,
  loader: { '.css': 'empty' },
});
await withBrowser(async (browser) => {
  const page = await createWorkspacePage(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addScriptTag({ content: outputFiles[0].text });
  await page.evaluate(() => {
    document.body.replaceChildren();
    const host = document.createElement('main');
    host.style.cssText = 'width:1200px;height:750px';
    document.body.append(host);
    const definition = {
      mount(el, id) {
        const input = document.createElement('input');
        input.dataset.editor = id;
        el.append(input);
        if (id === 'A') {
          const f = document.createElement('iframe');
          f.srcdoc = '<input>';
          f.id = 'live-frame';
          el.append(f);
        }
      },
      mountHeader(el, id) {
        const input = document.createElement('input');
        input.dataset.control = id;
        input.style.width = '35px';
        el.append(input);
        if (id === 'A') {
          const f = document.createElement('iframe');
          f.srcdoc = '<input>';
          f.id = 'header-frame';
          f.style.cssText = 'width:30px;height:20px';
          el.append(f);
        }
      },
    };
    window.dock = docking.createDock(host, {
      panel: () => definition,
      groupActions: () => {
        const b = document.createElement('button');
        b.textContent = 'Tool';
        return b;
      },
      layout: docking.createDockRow(
        0.5,
        docking.createDockLeaf(['A', 'B', 'C', 'D', 'E'], 'A', { tabMarketSelections: { A: { symbol: 'ES' } } }),
        docking.createDockLeaf('Z'),
      ),
    });
    dock.setPanelData('A', { zoom: 3 });
    dock.floatPanel('A', { x: 230, y: 150, width: 600, height: 420 });
  });
  const shell = (id) => page.locator('[open][data-panel="' + id + '"]');
  await page.frameLocator('#live-frame').locator('input').fill('live');
  await shell('A').locator('[data-control=A]').fill('ES');
  await page.frameLocator('#header-frame').locator('input').fill('header session');
  async function drag(from, x, y) {
    const r = await from.boundingBox();
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 12 });
    await page.mouse.up();
  }
  const tab = (id) => page.locator('.ui-group-header').getByRole('tab', { name: id, exact: true });
  const initial = await page.evaluate(() => dock.saveLayout());
  for (const [side, dx, dy] of [
    ['left', 0.07, 0.5],
    ['right', 0.93, 0.5],
    ['top', 0.5, 0.26],
    ['bottom', 0.5, 0.74],
    ['center', 0.5, 0.5],
  ]) {
    await page.evaluate((s) => dock.restoreLayout(s), initial);
    const a = await shell('A').boundingBox();
    await drag(tab('B'), a.x + a.width * dx, a.y + a.height * dy);
    if (side === 'center') {
      assert.deepEqual(await shell('B').getByRole('tab').allTextContents(), ['A', 'B']);
      continue;
    }
    const boxes = await Promise.all([shell('A').boundingBox(), shell('B').boundingBox()]);
    const [left, right] = boxes;
    assert.ok(
      side === 'left'
        ? right.x + right.width <= left.x
        : side === 'right'
          ? left.x + left.width <= right.x
          : side === 'top'
            ? right.y + right.height <= left.y
            : left.y + left.height <= right.y,
      side + ' ' + JSON.stringify(boxes),
    );
  }
  for (const [side, fraction] of [
    ['top', 0.25],
    ['bottom', 0.76],
  ]) {
    await page.evaluate((s) => dock.restoreLayout(s), initial);
    const target = page.locator('.ui-group-frame').filter({ has: tab('Z') });
    const grid = await target.boundingBox();
    const handle = shell('A').locator('header [role=tab]');
    await drag(handle, grid.x + grid.width * 0.72, grid.y + grid.height * fraction);
    const a = await shell('A').boundingBox(),
      z = await shell('Z').boundingBox();
    assert.equal(await shell('A').getAttribute('data-floating'), null);
    assert.ok(side === 'top' ? a.y + a.height <= z.y : z.y + z.height <= a.y, side);
  }
  await page.evaluate((s) => dock.restoreLayout(s), initial);
  await page.evaluate(() => {
    dock.move('B', 'A', 'right');
    dock.move('C', 'B', 'bottom');
    dock.move('D', 'A', 'center');
    dock.activate('A');
  });
  const floatingWindow = page.locator('.ui-floating-window');
  assert.equal((await floatingWindow.getByRole('separator').count()) >= 2, true);
  assert.equal(await shell('A').getByRole('button', { name: 'Tool' }).count(), 1);
  const before = await shell('A').boundingBox();
  const title = floatingWindow.locator('.ui-floating-title');
  const titleBox = await title.boundingBox();
  await drag(title, titleBox.x + titleBox.width / 2 + 40, titleBox.y + titleBox.height / 2 + 25);
  const after = await shell('A').boundingBox();
  assert.equal(after.x - before.x, 40);
  assert.equal(after.y - before.y, 25);
  // Put a second window alongside this one and drag just inside the snap distance.
  const checkpoint = await page.evaluate(() => dock.saveLayout());
  async function besideNeighbor(enabled) {
    await page.evaluate(
      ({ snapshot, enabled }) => {
        dock.restoreLayout(snapshot);
        dock.setOptions({ snapFloatingGroups: enabled });
        dock.floatPanel('E', { x: 940, y: 170, width: 210, height: 280 });
      },
      { snapshot: checkpoint, enabled },
    );
    const neighbor = await shell('E').boundingBox();
    const frame = await floatingWindow.boundingBox();
    const bar = await title.boundingBox();
    const gap = await page.evaluate(() => dock.options.gap);
    const destination = neighbor.x - gap - frame.width;
    await drag(title, bar.x + bar.width / 2 + destination - frame.x - 4, bar.y + bar.height / 2);
    assert.equal(Math.round((await floatingWindow.boundingBox()).x), Math.round(destination - (enabled ? 0 : 4)));
  }
  await besideNeighbor(true);
  await besideNeighbor(false);
  await page.evaluate((s) => {
    dock.restoreLayout(s);
    dock.setOptions({ snapFloatingGroups: true });
  }, checkpoint);
  const splitter = floatingWindow.locator('[data-divider][aria-orientation=vertical]').first();
  const r = await splitter.boundingBox();
  await drag(splitter, r.x + r.width / 2 + 55, r.y + r.height / 2);
  assert.ok((await shell('A').boundingBox()).width > after.width + 40);
  const saved = await page.evaluate(() => dock.saveLayout());
  await page.evaluate(() => dock.moveGroup('A', 'Z', 'left'));
  assert.equal(await floatingWindow.count(), 0);
  assert.equal(await page.frameLocator('#live-frame').locator('input').inputValue(), 'live');
  assert.equal(await page.locator('[data-control=A]').inputValue(), 'ES');
  assert.equal(await page.frameLocator('#header-frame').locator('input').inputValue(), 'header session');
  await page.evaluate(() => dock.undo());
  assert.equal(await page.evaluate(() => dock.saveLayout()), saved);
  await page.evaluate(() => {
    dock.dockPanel('C');
    dock.close('D');
    dock.dockGroup('B');
  });
  assert.equal(await floatingWindow.count(), 0);
  await page.evaluate((s) => dock.restoreLayout(s), saved);
  assert.equal(await shell('A').locator('[data-control=A]').inputValue(), 'ES');
  assert.deepEqual(
    await page.evaluate(() => [
      dock.getPanelData('A'),
      docking.findDockLeaf(dock.layout, 'A').tabMarketSelections.A,
    ]),
    [{ zoom: 3 }, { symbol: 'ES' }],
  );
  const copy = await page.evaluate((snapshot) => {
    const host = document.createElement('section');
    host.style.cssText = 'width:900px;height:600px';
    document.body.append(host);
    const copy = docking.createDock(host, { panel: () => ({ mount() {} }) });
    copy.restoreLayout(snapshot);
    const value = [
      copy.saveLayout() === snapshot,
      host.querySelectorAll('[open][data-float-window]').length,
      copy.getPanelData('A'),
    ];
    copy.dispose();
    host.remove();
    return value;
  }, saved);
  assert.deepEqual(copy, [true, 3, { zoom: 3 }]);
  const stream = await page.evaluate(async () => {
    const host = document.createElement('div');
    host.style.cssText = 'width:800px;height:600px';
    document.body.append(host);
    const url = URL.createObjectURL(
      new Blob(
        [
          'let sequence=0; onmessage=()=>{ const block=new Uint32Array(8192); for(let i=0;i<block.length;i++) block[i]=sequence++; postMessage(block,[block.buffer]); }',
        ],
        { type: 'text/javascript' },
      ),
    );
    const worker = new Worker(url);
    let received = 0,
      batches = 0,
      mounts = 0,
      headerMounts = 0,
      disposals = 0,
      gap = false;
    let firstCanvas, firstHeader, dock;
    let done, failed;
    const complete = new Promise((resolve, reject) => {
      done = resolve;
      failed = reject;
    });
    worker.onerror = (event) => failed(new Error(event.message));
    try {
      dock = docking.createDock(host, {
        layout: docking.createDockLeaf(['Live', 'Tools', 'Log'], 'Live'),
        panels: {
          Tools: { mount() {} },
          Log: { mount() {} },
          Live: {
            mount(el) {
              mounts++;
              firstCanvas = el.appendChild(document.createElement('canvas'));
              worker.onmessage = ({ data }) => {
                try {
                  for (const sample of data) if (sample !== received++) gap = true;
                  if (++batches === 16) dock.floatPanel('Live');
                  if (batches === 40) dock.move('Tools', 'Live', 'right');
                  if (batches === 64) dock.move('Log', 'Tools', 'bottom');
                  if (batches === 96) dock.dockGroup('Live');
                  if (batches < 128) worker.postMessage('next');
                  else done();
                } catch (error) {
                  failed(error);
                }
              };
              return {
                dispose() {
                  disposals++;
                },
              };
            },
            mountHeader(el) {
              headerMounts++;
              firstHeader = el.appendChild(document.createElement('input'));
              firstHeader.value = 'ES';
            },
          },
        },
      });
      worker.postMessage('next');
      await complete;
      return {
        received,
        gap,
        mounts,
        headerMounts,
        disposals,
        live: host.contains(firstCanvas) && host.contains(firstHeader) && firstHeader.value === 'ES',
      };
    } finally {
      worker.terminate();
      URL.revokeObjectURL(url);
      dock?.dispose();
      host.remove();
    }
  });
  assert.deepEqual(stream, {
    received: 1048576,
    gap: false,
    mounts: 1,
    headerMounts: 1,
    disposals: 0,
    live: true,
  });
  assert.deepEqual(errors, []);
  await page.close();
});
console.log(
  'All four floating split targets, tab merge, nested dividers, whole-window moves, live body/header and layout history passed.',
);
