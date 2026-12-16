/** Exercises linked workspaces in a real browser using pointer interactions. */

import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { withBrowser, createWorkspacePage } from './browser.mjs';

const { outputFiles } = await build({
  stdin: { contents: "export * from '@fae-suite/docking'", resolveDir: process.cwd() },
  bundle: true,
  loader: { '.css': 'empty' },
  write: false,
  globalName: 'docking',
});
await withBrowser(async (browser) => {
  const page = await createWorkspacePage(browser, { viewport: { width: 1200, height: 800 } });
  await page.addScriptTag({ content: outputFiles[0].text });
  await page.evaluate(() => {
    document.body.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;height:600px;gap:16px';
    const make = (ids) => {
      const host = document.createElement('main');
      document.body.append(host);
      return docking.createDock(host, {
        initialPanels: ids.map((id) => ({ id })),
        panel: () => ({
          mount(body, id) {
            const input = document.createElement('input');
            input.setAttribute('aria-label', id);
            body.append(input);
          },
          mountHeader(host, id) {
            const button = document.createElement('button');
            button.textContent = 'Action ' + id;
            host.append(button);
          },
        }),
      });
    };
    window.left = make(['a', 'b']);
    window.right = make(['destination']);
    window.unlink = left.linkWorkspace(right);
    window.input = document.querySelector('[aria-label="a"] input') ?? document.querySelector('input[aria-label=a]');
    input.value = 'draft';
    left.activate('a');
  });
  const interrupted = await page.evaluate(() => {
    const previous = right.layout;
    const stop = right.on('beforeLayoutChange', () => left.setPanelData('a', { revision: 1 }));
    let accepted;
    try {
      accepted = left.transferGroupTo('a', right, { referencePanel: 'destination', direction: 'center' });
    } finally { stop(); }
    const source = {
      members: left.getPanePanelIds('a'),
      data: left.getPanelHandle('a').data,
      same: input === document.querySelector('main:first-child input[aria-label=a]'),
      draft: input.value,
    };
    const destinationUnchanged = right.layout === previous && !right.getPanelLocation('a');
    right.addPanel({ id: 'a', position: { referencePanel: 'destination', direction: 'center' } });
    const independent = document.querySelector('main:last-child input[aria-label=a]');
    const openedIndependentPanel = !!independent && independent !== input && independent.value === '';
    right.close('a');
    return { accepted, source, destinationUnchanged, openedIndependentPanel };
  });
  assert.deepEqual(interrupted, { accepted: false, source: { members: ['a', 'b'], data: { revision: 1 }, same: true, draft: 'draft' },
    destinationUnchanged: true, openedIndependentPanel: true });
  const source = await page.locator('main').first().locator('.ui-group-handle').first().boundingBox();
  const target = await page.locator('main').last().boundingBox();
  const start = { x: source.x + source.width / 2, y: source.y + source.height / 2 };
  const end = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 16 });
  await page.mouse.up();
  assert.deepEqual(
    await page.evaluate(() => ({
      gone: !left.getPanelLocation('a'),
      received: right.getPanePanelIds('a'),
      same: input === document.querySelector('input[aria-label=a]'),
      value: input.value,
    })),
    { gone: true, received: ['destination', 'a', 'b'], same: true, value: 'draft' },
  );
  await page.evaluate(() => {
    unlink();
    right.move('destination', 'a', 'right');
  });
  assert.equal(await page.evaluate(() => right.transferGroupTo('a', left)), true);
  assert.ok(
    await page.evaluate(() => {
      const foreign = document.createElement('iframe');
      input.after(foreign);
      const doc = foreign.contentDocument;
      const refused =
        !left.transferGroupTo('a', right) && foreign.contentDocument === doc && !right.getPanelLocation('b');
      foreign.remove();
      return refused;
    }),
  );
  const split = await page.evaluate(() => {
    left.floatGroup('a');
    left.move('b', 'a', 'right');
    return (
      left.transferGroupTo('a', right, { referencePanel: 'destination', direction: 'bottom' }) &&
      right.getPanePanelIds('a').length === 1 &&
      right.getPanePanelIds('b').length === 1 &&
      input.value === 'draft'
    );
  });
  assert.ok(split);
  await page.evaluate(() => {
    left.dispose();
  });
  assert.deepEqual(
    await page.evaluate(() => [right.getPanelLocation('a')?.kind ?? null, right.getPanelLocation('destination')?.kind]),
    [null, 'docked'],
  );
  await page.close();
  console.log('Linked workspace drag, live input, unsafe group rejection, nested splits and source disposal passed.');
});
