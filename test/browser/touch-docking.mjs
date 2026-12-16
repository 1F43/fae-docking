/** Exercises touch docking in a real browser using click and pointer interactions. */

import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { createWorkspacePage, withBrowser } from './browser.mjs';

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../../dist/index.js', import.meta.url))],
  bundle: true, format: 'iife', globalName: 'docking', write: false,
});

async function touch(client, points, cancel = false) {
  for (const [i, point] of points.entries()) {
    await client.send('Input.dispatchTouchEvent', {
      type: i ? 'touchMove' : 'touchStart', touchPoints: [point],
    });
  }
  await client.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
}

async function checkOverflow(page, viewport, vertical) {
  const dimension = vertical ? 'scrollTop' : 'scrollLeft';
  const arrow = viewport.locator('..').getByRole('button', { name: vertical ? 'Scroll tabs down' : 'Scroll tabs right' });
  await arrow.click();
  async function waitForScroll() {
    await viewport.evaluate((node, prop) => new Promise((resolve, reject) => {
      const start = performance.now();
      function check() {
        if (node[prop] > 3) return resolve();
        if (performance.now() - start > 1500) return reject(Error(prop + ' did not change'));
        requestAnimationFrame(check);
      }
      check();
    }), dimension);
  }
  await waitForScroll();
  const reset = () => viewport.evaluate((node, prop) => { node[prop] = 0; }, dimension);
  await reset();
  const box = await viewport.boundingBox();
  const origin = { x: box.x + (vertical ? box.width / 2 : box.width * 0.76), y: box.y + (vertical ? box.height * 0.76 : box.height / 2) };
  await page.mouse.move(origin.x, origin.y);
  await page.mouse.wheel(0, 96);
  await waitForScroll();
  await reset();
  const client = await page.context().newCDPSession(page);
  const distance = Math.min(100, (vertical ? box.height : box.width) / 2);
  const swipe = [0, 0.15, 0.35, 0.55, 0.8, 1].map(f =>
    ({ x: origin.x - (vertical ? 0 : distance * f), y: origin.y - (vertical ? distance * f : 0) }));
  await touch(client, swipe);
  await waitForScroll();
  await viewport.evaluate((node, prop) => new Promise(resolve => {
    let previous = node[prop], lastMove = performance.now();
    function settled(now) {
      if (node[prop] !== previous) { previous = node[prop]; lastMove = now; }
      if (now - lastMove > 140) resolve();
      else requestAnimationFrame(settled);
    }
    requestAnimationFrame(settled);
  }), dimension);
  // Choose a tab under the finger after momentum scrolling.
  const source = await viewport.evaluate((node, p) => {
    const tab = node.ownerDocument.elementFromPoint(p.x, p.y)?.closest('[data-tab], [data-rail-tab]');
    return tab?.dataset.tab ?? tab?.dataset.railTab;
  }, origin);
  assert.ok(source, 'touch must start on a visible tab');
  return { client, source, origin };
}

await withBrowser(async browser => {
  for (const kind of ['docked', 'floating', 'left', 'right', 'top', 'bottom', 'popout', 'floating popout']) {
    const page = await createWorkspacePage(browser, {
      viewport: { width: 460, height: 620 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(4500);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addScriptTag({ content: outputFiles[0].text });
    const popup = kind.includes('popout') ? page.waitForEvent('popup') : undefined;
    await page.evaluate(kind => {
      const host = document.createElement('main');
      host.style.cssText = 'width:100vw;height:100dvh';
      document.body.append(host);
      const ids = Array.from({ length: 14 }, (_, n) => 'Channel-' + n);
      window.drags = [];
      window.refs = new Map();
      window.dock = docking.createDock(host, {
        layout: docking.createDockColumn(0.45, docking.createDockLeaf(ids), docking.createDockLeaf('Target')),
        panel: () => ({
          allowNativePopout: true,
          mount(host, id) {
            const field = document.createElement('input');
            field.dataset.editor = id;
            host.append(field);
            refs.set(id, field);
          },
          mountHeader(host, id) {
            const field = document.createElement('input');
            field.style.width = '24px';
            field.dataset.control = id;
            host.append(field);
            refs.set('header-' + id, field);
          },
        }),
      });
      dock.on('beforeDrag', e => drags.push(e.id));
      if (['left', 'right', 'top', 'bottom'].includes(kind)) dock.autoHideGroup(ids[0], kind);
      if (kind.startsWith('floating')) dock.floatGroup(ids[0], { x: 20, y: 70, width: 315, height: 160 });
      if (kind.includes('popout')) {
        for (const id of ids) dock.activate(id);
        dock.activate(ids[0]);
        if (dock.popoutGroup(ids[0]) !== 'opened') throw Error('Pop-out refused');
      }
    }, kind);
    const local = popup ? await popup : page;
    let originalShape;
    if (popup) {
      originalShape = await page.evaluate(() => {
        const shape = node => node.type === 'leaf' ? { group: node.groupId, tabs: node.tabs } :
          [node.direction, node.ratio, shape(node.first), shape(node.second)];
        window.layoutShape = () => shape(dock.layout);
        return layoutShape();
      });
      local.on('pageerror', e => errors.push(e.message));
      await local.setViewportSize({ width: 380, height: 550 });
    }
    const rail = ['left', 'right', 'top', 'bottom'].includes(kind);
    const viewport = rail ? local.locator('.ui-edge-rail[data-edge="' + kind + '"] .ui-rail-tabs') :
      local.locator('[role=tablist]:visible').filter({ has: local.locator('[data-tab="Channel-0"]') });
    const { client, origin, source } = await checkOverflow(local, viewport, kind === 'left' || kind === 'right');
    assert.deepEqual(await page.evaluate(() => drags), [], kind + ' swipe started docking');
    if (rail) {
      await touch(client, [origin]);
      await local.locator('[data-rail-tab="' + source + '"][aria-expanded="true"]').waitFor();
    }
    const target = popup ? local.locator('.ui-popout-toolbar') : local.locator('[data-panel="Target"]');
    const rect = await target.boundingBox();
    const end = { x: rect.x + rect.width * 0.55, y: rect.y + rect.height / 2 };
    const first = { ...origin };
    if (kind === 'left' || kind === 'right') first.x += kind === 'left' ? 30 : -30;
    else first.y += kind === 'bottom' || popup ? -16 : 22;
    await touch(client, [origin, first], true);
    assert.ok(!(await page.evaluate(() => dock.getGroupPanelIds('Target'))).includes(source));
    if (popup) {
      await page.evaluate(() => {
        window.removeVeto = dock.on('beforeLayoutChange', e => { window.vetoed = true; e.preventDefault(); });
      });
      await touch(client, [origin, first, end]);
      await page.waitForFunction(() => window.vetoed);
      assert.equal(await local.locator('[data-editor="' + source + '"]').count(), 1);
      await page.evaluate(() => removeVeto());
    }
    await touch(client, [origin, first, end]);
    if (popup) {
      await page.locator('[data-editor="' + source + '"]').waitFor({ state: 'attached' });
      assert.deepEqual(await page.evaluate(() => layoutShape()), originalShape);
      assert.deepEqual(await page.evaluate(id => dock.getGroupPanelIds(id), source), [source]);
      assert.deepEqual(await page.evaluate(id => {
        const [popout] = dock.getPopouts();
        return [popout.panelIds.includes(id), popout.panelIds.length,
          dock.getPanelLocation(id).window === window,
          popout.panelIds.every(tab => dock.getPanelLocation(tab).window === popout.window)];
      }, source), [false, 13, true, true]);
      assert.equal(await page.evaluate(id => dock.getGroupElement(id).ownerDocument === document, source), true);
      assert.equal(await local.locator('[data-editor]').count(), 13);
      assert.ok(await page.evaluate(id => refs.get(id) === document.querySelector('[data-editor="' + id + '"]') &&
        refs.get('header-' + id) === document.querySelector('[data-control="' + id + '"]'), source));
      const remaining = await local.locator('[role=tablist]:visible').evaluate(list => {
        const bounds = list.getBoundingClientRect();
        for (const tab of list.querySelectorAll('[aria-selected=false]')) {
          const box = tab.getBoundingClientRect();
          const x = box.x + box.width / 2, y = box.y + box.height / 2;
          if (x > bounds.left && x < bounds.right && tab.contains(list.ownerDocument.elementFromPoint(x, y)))
            return { id: tab.dataset.tab, point: { x, y } };
        }
      });
      assert.ok(remaining, 'a sibling tab should be available in the pop-out');
      await touch(client, [remaining.point]);
      await local.locator('[data-tab="' + remaining.id + '"][aria-selected=true]').waitFor();
      if (kind === 'popout') {
        await page.evaluate(anchor => dock.addPanel({ id: 'new tab', position: { referencePanel: anchor, direction: 'center' } }), remaining.id);
        await local.locator('[data-editor="new tab"]').waitFor({ state: 'attached' });
        assert.equal(await page.evaluate(id => dock.popoutGroup(id), source), 'opened');
        await local.locator('[data-editor="' + source + '"]').waitFor({ state: 'attached' });
        assert.ok(await local.evaluate(id => opener.refs.get(id) === document.querySelector('[data-editor="' + id + '"]'), source));
      }
      await local.getByRole('button', { name: 'Return group to workspace' }).click();
      await page.waitForFunction(count => document.querySelectorAll('[data-editor]').length === count, kind === 'popout' ? 16 : 15);
    } else {
      const result = await page.evaluate(() => ({ members: dock.getGroupPanelIds('Target'), drags }));
      assert.ok(result.members.includes(source), kind + ' failed to dock ' + source + ': ' + JSON.stringify(result));
    }
    assert.deepEqual(errors, [], kind);
    console.log(kind + ' passed');
    await page.context().close();
  }
});
