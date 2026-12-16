/** Exercises native popouts in a real browser using click and form input interactions. */

import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { createWorkspacePage, withBrowser } from './browser.mjs';

const library = await build({
  entryPoints: [fileURLToPath(new URL('../../dist/index.js', import.meta.url))],
  format: 'iife',
  globalName: 'docking',
  bundle: true,
  loader: { '.css': 'empty' },
  write: false,
});

await withBrowser(async (browser) => {
  const page = await createWorkspacePage(browser, { viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.context().on('page', (child) => child.on('pageerror', (e) => errors.push(e.message)));
  page.on('pageerror', (e) => errors.push(e.message));
  const popupFor = async (action) => {
    const [popup] = await Promise.all([page.waitForEvent('popup'), action()]);
    await popup.getByRole('button', { name: 'Return group to workspace' }).waitFor();
    return popup;
  };
  await page.addScriptTag({ content: library.outputFiles[0].text });
  await page.evaluate(() => {
    document.body.replaceChildren();
    const host = document.createElement('main');
    host.style.cssText = 'width:900px;height:650px';
    document.body.append(host);
    const refs = (window.refs = new Map());
    const counts = (window.counts = {
      mounts: 0,
      headers: 0,
      disposals: 0,
      actions: 0,
      layouts: 0,
      ticks: 0,
    });
    const spec = {
      allowNativePopout: true,
      mount(body, id) {
        counts.mounts++;
        const editor = document.createElement('textarea');
        editor.id = 'body-' + id;
        const feed = document.createElement('output');
        body.append(editor, feed);
        if (id === 'embedded') {
          const frame = document.createElement('iframe');
          frame.id = 'embedded-frame';
          body.append(frame);
          window.embeddedDocument = frame.contentWindow;
        }
        refs.set(editor.id, editor);
        const clock = setInterval(() => {
          feed.value = String(++counts.ticks);
        }, 20);
        return {
          dispose() {
            counts.disposals++;
            clearInterval(clock);
          },
        };
      },
      mountHeader(host, id) {
        counts.headers++;
        const control = document.createElement('button');
        control.id = 'head-' + id;
        control.textContent = 'Tune ' + id;
        control.onclick = () => {
          control.textContent = 'Tuned ' + ++counts.actions;
        };
        refs.set(control.id, control);
        host.append(control);
      },
    };
    window.dock = docking.createDock(host, {
      initialPanels: [{ id: 'a' }, { id: 'b', position: { referencePanel: 'a', direction: 'center' } }],
      panel: () => spec,
      groupActions() {
        const input = document.createElement('input');
        input.id = 'group-control';
        return input;
      },
      onLayoutChange() {
        counts.layouts++;
      },
    });
    dock.activate('b');
    dock.activate('a');
    refs.set('group-control', document.querySelector('#group-control'));
    counts.layouts = 0;
    dock.saveLayout = dock.restoreLayout = () => {
      throw Error('Unexpected layout serialization');
    };
  });
  const open = () => page.evaluate(() => dock.popoutGroup('a'));
  await page.locator('#body-a').fill('original edit');
  await page.locator('#body-a').evaluate((field) => field.setSelectionRange(2, 7));
  const child = await popupFor(open);
  const same = () => [...window.opener.refs].every(([id, node]) => document.getElementById(id) === node);
  assert.ok(await child.evaluate(same));
  assert.equal(await child.locator('#body-a').inputValue(), 'original edit');
  assert.deepEqual(
    await child
      .locator('#body-a')
      .evaluate((field) => [document.activeElement === field, field.selectionStart, field.selectionEnd]),
    [true, 2, 7],
  );
  await child.locator('#body-a').fill('edited on monitor two');
  await child.locator('#head-a').click();
  await child.locator('#group-control').fill('group header value');
  const tick = await child.locator('[data-panel="a"] output').textContent();
  await child.waitForFunction(
    (previous) => document.querySelector('[data-panel="a"] output').value !== previous,
    tick,
  );
  await child.getByRole('button', { name: 'Return group to workspace' }).click();
  assert.ok(await page.evaluate(() => [...refs].every(([id, node]) => document.getElementById(id) === node)));
  assert.equal(await page.locator('#body-a').inputValue(), 'edited on monitor two');
  assert.equal(await page.locator('#group-control').inputValue(), 'group header value');
  assert.equal(await page.locator('#head-a').textContent(), 'Tuned 1');
  const counts = await page.evaluate(() => window.counts);
  assert.deepEqual([counts.mounts, counts.headers, counts.disposals, counts.layouts], [2, 2, 0, 0]);

  await page.locator('#body-a').focus();
  await page.locator('#body-a').evaluate(field => field.setSelectionRange(3, 8));
  const failed = await page.evaluate(() => {
    const actualOpen = window.open;
    const initial = dock.layout;
    const failure = new Error('Popup setup interrupted');
    let attempted;
    let transferred = false;
    let observed;
    window.open = (...args) => {
      const popup = attempted = actualOpen.apply(window, args);
      if (!popup) return popup;
      const subscribe = popup.addEventListener.bind(popup);
      popup.addEventListener = (type, ...rest) => {
        if (type !== 'pagehide') return subscribe(type, ...rest);
        transferred = [...refs.values()].every(node => node.ownerDocument === popup.document);
        throw failure;
      };
      return popup;
    };
    try {
      dock.popoutGroup('a');
    } catch (error) {
      observed = error;
    } finally {
      window.open = actualOpen;
    }
    return { transferred, reported: observed === failure, closed: attempted?.closed,
      sameLayout: dock.layout === initial, popouts: dock.getPopouts().length,
      placeholders: document.querySelectorAll('.ui-popout-placeholder').length,
      nodesReturned: [...refs].every(([id, node]) => document.getElementById(id) === node),
      draft: refs.get('body-a').value, groupDraft: refs.get('group-control').value,
      mounts: counts.mounts, disposals: counts.disposals, updates: counts.layouts };
  });
  assert.deepEqual(failed, { transferred: true, reported: true, closed: true, sameLayout: true, popouts: 0,
    placeholders: 0, nodesReturned: true, draft: 'edited on monitor two', groupDraft: 'group header value',
    mounts: 2, disposals: 0, updates: 0 });
  await page.waitForFunction(() => {
    const editor = refs.get('body-a');
    return document.activeElement === editor && editor.selectionStart === 3 && editor.selectionEnd === 8;
  });

  const again = await popupFor(open);
  await again.getByRole('tab', { name: 'b', exact: true }).click();
  await again.locator('#head-b').click();
  assert.ok(
    await again.evaluate(() => opener.refs.get('group-control') === document.querySelector('#group-control')),
  );
  assert.equal(await again.locator('#group-control').inputValue(), 'group header value');
  await again.close();
  await page.locator('#head-b').waitFor();
  assert.equal(await page.locator('#head-b').textContent(), 'Tuned 2');
  assert.equal(await page.evaluate(() => refs.get('head-b') === document.querySelector('#head-b')), true);
  assert.equal(
    await page.evaluate(() => {
      const actualOpen = window.open;
      try {
        window.open = () => null;
        return dock.popoutGroup('a');
      } finally {
        window.open = actualOpen;
      }
    }),
    'blocked',
  );

  for (const selector of ['#body-a', '#head-a', '#group-control']) {
    assert.equal(
      await page.evaluate((selector) => {
        const frame = document.createElement('iframe');
        const target = document.querySelector(selector);
        target.after(frame);
        const frameWindow = frame.contentWindow;
        const result = dock.popoutGroup('b');
        const intact =
          frame.contentWindow === frameWindow &&
          frame.isConnected &&
          [...refs.values()]
            .filter((n) => n.id !== 'group-control')
            .every((n) => n.ownerDocument === document);
        frame.remove();
        return result + '/' + intact;
      }, selector),
      'unsafe/true',
    );
  }
  const unsafeAddition = await popupFor(open);
  const returned = unsafeAddition.waitForEvent('close');
  await page.evaluate(() => dock.addPanel({ id: 'embedded', position: { referencePanel: 'a', direction: 'center' } }));
  await returned;
  assert.ok(await page.evaluate(() => document.querySelector('#embedded-frame').contentWindow === embeddedDocument &&
    refs.get('body-a') === document.querySelector('#body-a')));
  await page.evaluate(() => dock.close('embedded'));
  const last = await popupFor(open);
  await page.evaluate(() => dock.dispose());
  await page.waitForFunction(() => counts.disposals === 3);
  assert.equal(last.isClosed(), true);
  assert.deepEqual(errors, []);
  await page.close();
});
console.log('Native group pop-outs passed');
