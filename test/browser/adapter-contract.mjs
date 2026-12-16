/** Exercises adapter contract in a real browser using click and form input interactions. */

import { build } from 'esbuild';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { withBrowser, createWorkspacePage } from './browser.mjs';

const fixtures = { react: 'contract-react.jsx', vue: 'contract-vue.mjs', angular: 'contract-angular.ts' };
const tick = (p) =>
  p.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      ),
  );
await withBrowser(async (browser) => {
  for (const [name, file] of Object.entries(fixtures)) {
    const output = await build({
      entryPoints: [resolve('test/browser/fixtures', file)],
      bundle: true,
      platform: 'browser',
      write: false,
      tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } },
      define: {
        'process.env.NODE_ENV': '"production"',
        __VUE_OPTIONS_API__: 'true',
        __VUE_PROD_DEVTOOLS__: 'false',
        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
      },
    });
    const row = {};
    for (const scenario of [
      'update',
      'remove',
      'throw',
      'header',
      'dialog',
      'undo',
      'commands',
      'workspace',
      'shared-root',
      'split',
      'grid',
      'pane',
    ]) {
      const page = await createWorkspacePage(browser);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message.slice(0, 150)));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text().slice(0, 150));
      });
      await page.evaluate(() => {
        document.body.innerHTML =
          '<main style="height:600px;width:850px"><app-root style="display:block;height:100%"></app-root></main>';
        window.calls = [];
      });
      if (['split', 'grid', 'pane'].includes(scenario)) {
        await page.evaluate((kind) => {
          window.standalone = kind;
        }, scenario);
        await page.addScriptTag({ content: output.outputFiles[0].text });
        await page.waitForFunction(() => !!window.d, undefined, { timeout: 5000 });
        const input = page.locator('[data-view-id=one]');
        await input.fill('layout draft');
        assert.ok(
          await input.evaluate((el) => {
            const initial = el.getBoundingClientRect();
            d.setLayout(d.layout);
            return el.isConnected && el.value === 'layout draft' && initial.height > 0;
          }),
        );
        if (scenario === 'pane') {
          await page.evaluate(() => d.setExpanded('one', false));
          assert.ok(await input.isHidden());
        }
        await page.close();
        continue;
      }
      await page.addScriptTag({ content: output.outputFiles[0].text });
      await page.waitForFunction(() => !!document.querySelector('[data-id=a]'), undefined, { timeout: 5000 });
      await tick(page);
      await page.evaluate(() => {
        window.original = document.querySelector('[data-id=a]');
        original.value = 'unsaved';
        window.inputClicks = 0;
      });
      if (scenario === 'update') {
        await page.evaluate(() => change());
        await tick(page);
        await page.evaluate(() => {
          d.addPanel({ id: 'alias' });
          calls.length = 0;
          document.querySelector('main').style.width = '620px';
        });
        await tick(page);
        row.update = await page.evaluate(() => ({
          rendered: document.querySelector('[data-id=alias]')?.dataset.view,
          resizeCallbacks: [...calls],
        }));
      } else if (scenario === 'dialog') {
        await page.evaluate(() =>
          d.addPanel({
            id: 'settings-tab',
            component: 'Settings',
            position: { referencePanel: 'a', direction: 'center' },
          }),
        );
        await page.getByRole('button', { name: 'Edit settings' }).waitFor();
        const [popup] = await Promise.all([
          page.waitForEvent('popup'),
          page.evaluate(() => d.popoutGroup('settings-tab')),
        ]);
        await popup.getByRole('button', { name: 'Edit settings' }).click();
        const dialog = popup.getByRole('dialog', { name: 'Settings', exact: true });
        await dialog.getByLabel('Setting').fill('value');
        assert.equal(await page.getByRole('dialog', { name: 'Settings', exact: true }).count(), 0);
        await dialog.getByRole('button', { name: 'Dock panel', exact: true }).click();
        await dialog.waitFor({ state: 'detached', timeout: 5000 });
        await popup.close();
      } else if (scenario === 'shared-root') {
        await page.evaluate(() => {
          window.other = secondWorkspace(true);
        });
        assert.ok(await page.evaluate(() => d.transferGroupTo('a', other)));
        await page.locator('input[data-id=a]').click();
        assert.equal(await page.evaluate(() => inputClicks), 1);
        assert.ok(await page.evaluate(() => other.transferGroupTo('a', d)));
      } else if (scenario === 'workspace') {
        await page.evaluate(() => {
          window.handle = d.getPanelHandle('a');
          window.titles = [];
          handle.onTitleChange((title) => titles.push(title));
          window.other = secondWorkspace();
          d.addPanel({ id: 'b', component: 'B', position: { referencePanel: 'a', direction: 'center' } });
          window.custom = document.createElement('input');
          custom.value = 'header';
          window.removeCustom = handle.contribute({ headerControl: custom });
          d.activate('a');
        });
        await tick(page);
        const result = await page.evaluate(() => {
          const saved = d.saveLayout();
          d.setHeaderPosition('a', 'left');
          const rect = d.getGroupElement('a').querySelector('header').getBoundingClientRect();
          d.setTabGroup('a', { id: 'tools', label: 'Tools', tabs: ['a', 'b'], collapsed: true });
          const chip = d.getGroupElement('a').querySelector('.ui-tab-group-label');
          const collapsed = chip?.getAttribute('aria-expanded') === 'false';
          chip.click();
          const state = JSON.parse(d.saveLayout()).layout;
          const stopped = other.on('beforeLayoutChange', (e) => e.preventDefault());
          const vetoed = !d.transferGroupTo('a', other) && d.getPanePanelIds('a').length === 2;
          stopped();
          const moved = d.transferGroupTo('a', other);
          const live =
            moved &&
            other.getGroupElement('a') != null &&
            !d.getPanelLocation('a') &&
            original.isConnected &&
            original.value === 'unsaved';
          original.click();
          const owns = handle.location?.groupId === other.getPanelLocation('a')?.groupId;
          other.rename('a', 'Transferred');
          other.setPanelData('a', { v: 2 });
          const title = handle.title,
            value = handle.data;
          const returned = other.transferGroupTo('a', d);
          const back =
            original.isConnected &&
            d.getPanePanelIds('a').length === 2 &&
            custom.isConnected &&
            custom.value === 'header';
          d.addPanel({ id: 'new-tool', component: 'B' });
          d.restoreLayout(saved, { existingPanels: 'keep' });
          const kept = !!d.getPanelLocation('new-tool');
          other.dispose();
          return {
            vertical: rect.height > rect.width,
            collapsed,
            stored: state.tabGroups?.[0]?.label,
            vetoed,
            moved,
            live,
            owns,
            title,
            value,
            returned,
            back,
            kept,
            titles,
            clicks: window.inputClicks,
          };
        });
        assert.deepEqual(result, {
          vertical: true,
          collapsed: true,
          stored: 'Tools',
          vetoed: true,
          moved: true,
          live: true,
          owns: true,
          title: 'Transferred',
          value: { v: 2 },
          returned: true,
          back: true,
          kept: true,
          titles: ['Transferred', 'a'],
          clicks: 1,
        });
      } else if (scenario === 'commands') {
        row.commands = await page.evaluate(() => {
          d.addPanel({ id: 'b', component: 'B', position: { referencePanel: 'a', direction: 'right' } });
          d.setGroupLocked('a', 'no-drop-target');
          const allowed = d.canDrop('b', { anchor: 'a', side: 'center' });
          d.move('b', 'a', 'center');
          const merged = d.getPanePanelIds('a');
          d.setGroupLocked('a', false);
          d.floatGroup('a');
          return { allowed, afterMove: merged, resizeFloat: d.setPaneSize('a', 300) };
        });
      } else if (scenario === 'undo') {
        await page.evaluate(() => d.close('a'));
        await tick(page);
        await page.evaluate(() => d.undo());
        await tick(page);
        row.undo = await page.evaluate(() => ({
          sameNode: document.querySelector('[data-id=a]') === original,
          value: document.querySelector('[data-id=a]')?.value,
        }));
        await page.evaluate(() => {
          d.setOptions({ showClosedPanels: true });
          d.close('a');
        });
        await page.getByRole('toolbar', { name: 'Closed panels' }).getByRole('button', { name: 'Reopen a' }).click();
        assert.ok(
          await page.evaluate(() => document.querySelector('[data-id=a]') === original && original.value === 'unsaved'),
        );
      } else {
        if (scenario === 'remove') {
          await page.evaluate(() => d.addPanel({ id: 'existing-b', component: 'B' }));
          await tick(page);
          await page.evaluate(() => {
            window.previousB = document.querySelector('[data-id="existing-b"]');
            previousB.value = 'live plugin state';
            removeB();
          });
          await tick(page);
          assert.ok(
            await page.evaluate(
              () =>
                previousB === document.querySelector('[data-id="existing-b"]') &&
                previousB.value === 'live plugin state',
            ),
          );
        }
        const outcome = await page.evaluate((s) => {
          try {
            d.addPanel({ id: 'new', component: s === 'remove' ? 'B' : s === 'header' ? 'BadHeader' : 'Broken' });
            return 'accepted';
          } catch (e) {
            return e.message;
          }
        }, scenario);
        await tick(page);
        row[scenario] = await page.evaluate(
          ({ outcome, errors }) => ({
            outcome,
            originalConnected: original.isConnected,
            originalValue: original.value,
            newView: !!document.querySelector('[data-id=new]'),
            errors,
          }),
          { outcome, errors },
        );
        if (scenario === 'throw' || scenario === 'header') {
          assert.ok((await page.getByRole('alert').count()) > 0);
          await page.evaluate(() => d.activate('a'));
          await page.locator('[data-id=a]').click();
          assert.equal(await page.evaluate(() => inputClicks), 1);
        }
      }
      await page.close();
    }
    assert.equal(row.update.rendered, 'B');
    assert.ok(row.update.resizeCallbacks.length && row.update.resizeCallbacks.every((x) => x === 1));
    assert.match(row.remove.outcome, /Unregistered panel/);
    assert.equal(row.remove.originalConnected, true);
    for (const failed of [row.throw, row.header]) {
      assert.equal(failed.originalConnected, true);
      assert.equal(failed.originalValue, 'unsaved');
    }
    assert.deepEqual(row.undo, { sameNode: true, value: 'unsaved' });
    assert.deepEqual(row.commands, { allowed: false, afterMove: ['a'], resizeFloat: true });
    console.log(
      name +
        ' passed registration, failure isolation, retained close, header position, tab sets, events, restore, and live workspace transfer.',
    );
  }
});
