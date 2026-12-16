/** Exercises frameworks in a real browser using click, keyboard, and form input interactions. */

import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { verifyDetachedEditor, verifyFrameworkPopout } from './framework-popouts.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const ready = 'dock => { window.dock = dock; }';
const fixtures = {
  react: `
    import React, { createContext, useContext, useEffect, useState } from 'react';
    import { createRoot } from 'react-dom/client';
    import { DockWorkspace, DockPanelDialog } from '@fae-suite/docking/react';
    const context = createContext('missing');
    function Header({ panelId }) {
      const [text, set] = useState('');
      useEffect(() => window.track('header'), []);
      const [settings, setSettings] = useState(false);
      return <>
        <input data-dock-hide="when-narrow" aria-label={'Header '+panelId} value={text} onChange={e => set(e.target.value)} data-bound={text}/>
        <button onClick={() => setSettings(true)}>Settings</button>
        {settings && <DockPanelDialog title="Panel settings"
          onClose={() => setSettings(false)}>Settings content</DockPanelDialog>}
      </>;
    }
    function Notes({ panelId }) {
      useEffect(() => window.track('panel'), []);
      const [n, set] = useState(0);
      window.advanceFeed = () => set(v => v + 1);
      const [draft, setDraft] = useState('');
      return <><button onClick={() => set(n + 1)}>{useContext(context)} {panelId} {n}</button>
        <textarea aria-label="Draft" value={draft} data-bound={draft} onChange={e => setDraft(e.target.value)}/></>;
    }
    function App() {
      const [layout, setLayout] = useState();
      window.replaceLayout = setLayout;
      return <context.Provider value="provided">
      <DockWorkspace layout={layout} panelOptions={window.panelOptions} closeBlockedReason={window.guard} onCloseBlocked={window.blocked} canDrop={window.dropRule} fixedBars={[{id:'footer',component:'Footer',edge:'bottom',height:25}]} headers={{Notes: Header}} components={{ Footer: () => <span>Workspace footer</span>, Notes, Chart: () => <span>Chart</span> }} onReady={${ready}}/>
      </context.Provider>;
    }
    createRoot(document.querySelector('main')).render(<React.StrictMode><App/></React.StrictMode>);
  `,
  vue: `
    import { createApp, defineComponent, h, ref, provide, inject, onUnmounted } from 'vue';
    import { DockWorkspace } from '@fae-suite/docking/vue';
    const Header = defineComponent({ props: ['panelId'], setup(props) {
      onUnmounted(window.track('header'));
      const text = ref('');
      return () => h('input', {'data-dock-hide':'when-narrow','aria-label':'Header '+props.panelId, value:text.value,
        onInput:e => { text.value = e.target.value; }, 'data-bound':text.value });
    }});
    const Notes = defineComponent({ props: ['panelId'], setup(props) {
      onUnmounted(window.track('panel'));
      const n = ref(0), value = inject('value');
      window.advanceFeed = () => n.value++;
      const draft = ref('');
      return () => [h('button', { onClick: () => n.value++ }, value + ' ' + props.panelId + ' ' + n.value),
        h('textarea', { 'aria-label':'Draft', value:draft.value, 'data-bound':draft.value, onInput:e=>draft.value=e.target.value })];
    }});
    createApp({ setup() {
      provide('value','provided');
      const layout = ref();
      window.replaceLayout = next => { layout.value = next; };
      return () => h(DockWorkspace, { layout:layout.value, panelOptions:window.panelOptions, closeBlockedReason:window.guard, onCloseBlocked:window.blocked, canDrop:window.dropRule, fixedBars:[{id:'footer',component:'Footer',edge:'bottom',height:25}], headers:{Notes: Header}, components:{ Footer: () => h('span','Workspace footer'), Notes, Chart: () => h('span','Chart') }, onReady: ${ready} });
    }}).mount('main');
  `,
  angular: `
    import '@angular/compiler';
    import { Component, inject, InjectionToken, provideZonelessChangeDetection, signal } from '@angular/core';
    import { bootstrapApplication } from '@angular/platform-browser';
    import { DockWorkspace, DOCK_PANEL_ID } from '@fae-suite/docking/angular';
    const token = new InjectionToken('app');
    @Component({ standalone:true, template:'<button (click)="count.set(count()+1)">{{value}} {{id}} {{count()}}</button><textarea aria-label="Draft" [value]="draft()" [attr.data-bound]="draft()" (input)="draft.set($event.target.value)"></textarea>' })
    class Notes { value = inject(token); id = inject(DOCK_PANEL_ID); count = signal(0); draft = signal('');
      stop = window.track('panel'); ngOnDestroy() { this.stop(); }
      constructor() { window.advanceFeed = () => this.count.update(v => v+1); } }
    @Component({ standalone:true, template:'<input data-dock-hide-when-narrow [attr.aria-label]="label" [value]="text()" (input)="text.set($event.target.value)" [attr.data-bound]="text()">' })
    class Header { label='Header '+inject(DOCK_PANEL_ID); text=signal('');
      stop = window.track('header'); ngOnDestroy() { this.stop(); } }
    @Component({ standalone:true, template:'Workspace footer' }) class Footer {}
    @Component({ standalone:true, template:'Chart' }) class Chart {}
    @Component({ selector:'app-root', standalone:true, imports:[DockWorkspace],
      providers:[{provide:token,useValue:'provided'}],
      template:'<dock-workspace [components]="panels" [layout]="layout()" [panelOptions]="options" [closeBlockedReason]="guard" [onCloseBlocked]="blocked" [canDrop]="dropRule" [fixedBars]="bars" [headers]="headers" (ready)="ready($event)" />' })
    class App { layout = signal(undefined); constructor() { window.replaceLayout = next => this.layout.set(next); } options = window.panelOptions; guard = window.guard; blocked = window.blocked; dropRule = window.dropRule; headers = { Notes: Header }; panels = { Notes, Chart, Footer }; bars = [{id:'footer',component:'Footer',edge:'bottom',height:25}]; ready = ${ready}; }
    bootstrapApplication(App, {providers:[provideZonelessChangeDetection()]}).catch(e => { throw e; });
  `,
  element: `
    import '@fae-suite/docking/element';
    const host = document.createElement('ui-workspace');
    host.style.height = '100%';
    host.innerHTML = '<template data-panel="Notes"><span>Notes</span><textarea aria-label="Draft"></textarea></template><template data-panel-header="Notes">Tools <input aria-label="Header Notes"><button>Extra</button></template>';
    host.addEventListener('ready', e => {
      window.dock = e.detail;
      queueMicrotask(() => {
        const editor = host.querySelector('textarea');
        editor.addEventListener('input', () => { editor.dataset.bound = editor.value; });
      });
    });
    document.querySelector('main').append(host);
  `,
};
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
);
try {
  for (const framework of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(fixtures)) {
    const contents = fixtures[framework];
    const result = await build({
      stdin: { contents, resolveDir: root, loader: framework === 'react' ? 'tsx' : 'ts' },
      bundle: true,
      write: false,
      platform: 'browser',
      target: 'es2022',
      tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
      define: {
        'process.env.NODE_ENV': '"production"',
        __VUE_OPTIONS_API__: 'true',
        __VUE_PROD_DEVTOOLS__: 'false',
        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
      },
    });
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.setContent(
        '<style>main,app-root{display:block;height:600px}</style><main><app-root></app-root></main>',
      );
      await page.evaluate(() => {
        window.panelOptions = id => id === 'protected' ? { title: 'Protected channel' } : undefined;
        window.guard = id => id === 'protected' && window.guardEnabled ? 'Busy' : null;
        window.blocked = result => { window.lastBlocked = result.reason; };
        window.dropRule = (id, target) => !(id === 'protected' && target.side === 'left');
        window.lifecycle = { panel: [0, 0], header: [0, 0] };
        window.track = kind => {
          lifecycle[kind][0]++;
          return () => { lifecycle[kind][1]++; };
        };
      });
      await page.addStyleTag({ path: fileURLToPath(new URL('../../dist/browser.css', import.meta.url)) });
      await page.addScriptTag({ content: result.outputFiles[0].text });
      await page.waitForFunction(() => !!window.dock);
      await page.evaluate(() => dock.activate('Notes'));
      await verifyDetachedEditor(page);
      if (framework === 'element') {
        assert.equal(await page.getByRole('button', { name: 'Extra' }).count(), 1);
        assert.deepEqual(errors, []);
        console.log('element: editor, focus, theme, menu, dialog and re-dock passed');
        continue;
      }
      await page.evaluate(() => {
        window.guardEnabled = true;
        dock.addPanel({ id: 'protected', component: 'Chart' });
        dock.close('protected');
      });
      assert.equal(await page.getByRole('tab', { name: 'Protected channel' }).count(), 1);
      assert.deepEqual(await page.evaluate(() => [
        window.lastBlocked, dock.canDrop('protected', { anchor: 'Notes', side: 'left' }),
        dock.getPanelLocation('protected').window === window,
      ]), ['Busy', false, true]);
      await page.evaluate(() => { window.guardEnabled = false; dock.close('protected'); });
      await page.evaluate(() => {
        window.replaceLayout({ ...dock.layout, activeTab: 'Chart' });
      });
      await page.waitForFunction(() => dock.layout.activeTab === 'Chart');
      const footer = page.locator('[part="fixed-bar"]');
      assert.equal((await footer.boundingBox()).height, 25);
      assert.equal(await page.getByRole('tab', { name: 'Footer' }).count(), 0);
      await page.evaluate(() => window.dock.activate('Notes'));
      const button = page.getByRole('button', { name: 'provided Notes 0' });
      await button.click();
      const counter = page.getByRole('button', { name: /^provided Notes / });
      await counter.evaluate((el) => (window.original = el));
      await page.getByLabel('Header Notes').fill('per-panel selector');
      const input = await page.getByLabel('Header Notes').elementHandle();
      await page.getByLabel('Header Notes').blur();
      const header = page.locator('.ui-group-header[data-anchor="Notes"]:visible');
      await header.evaluate(el => { el.style.maxWidth = '110px'; });
      await input.waitForElementState('hidden');
      await header.evaluate(el => { el.style.removeProperty('max-width'); });
      await input.waitForElementState('visible');
      assert.equal(await input.inputValue(), 'per-panel selector');
      await verifyFrameworkPopout(page);
      if (framework === 'react') {
        const [popup] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => dock.popoutGroup('Notes'))]);
        const settings = popup.getByRole('button', { name: 'Settings', exact: true });
        await page.evaluate(() => dock.showDialog('Notes'));
        await popup.locator('dialog:modal').waitFor();
        await settings.click();
        await popup.getByRole('dialog', { name: 'Panel settings' }).waitFor();
        assert.equal(await page.getByRole('dialog', { name: 'Panel settings' }).count(), 0);
        await popup.keyboard.press('Escape');
        await popup.getByRole('dialog', { name: 'Panel settings' }).waitFor({ state: 'detached' });
        assert.ok(await settings.evaluate(el => el.matches(':focus')));
        assert.equal(await popup.locator('dialog:modal').count(), 1);
        await popup.keyboard.press('Escape');
        await popup.close();
      }
      assert.equal(await counter.evaluate((el) => el === window.original), true);
      await page.evaluate(() => window.dock.move('Notes', 'Chart', 'right'));
      assert.equal(await counter.evaluate((el) => el === window.original), true);
      await page
        .locator('[data-group]')
        .filter({ has: page.getByRole('tab', { name: 'Notes' }) })
        .getByRole('button', { name: 'Group actions' })
        .click();
      await page.getByRole('button', { name: 'Show panel as dialog' }).click();
      assert.equal(await counter.evaluate((el) => el === window.original), true);
      await page.keyboard.press('Escape');
      await page.evaluate(() => window.dock.floatPanel('Notes', { x: 30, y: 40, width: 310, height: 220 }));
      const floating = page.getByRole('dialog', { name: 'Notes', exact: true });
      await floating.waitFor();
      const headerInput = page.getByLabel('Header Notes', { exact: true });
      assert.equal(await headerInput.inputValue(), 'per-panel selector');
      assert.ok(
        await headerInput.evaluate(
          (el) => !!el.closest('[slot]').assignedSlot.closest('dialog[data-floating]'),
        ),
      );
      assert.equal(await counter.evaluate((el) => el === window.original), true);
      const initial = await floating.boundingBox();
      await floating.getByRole('button', { name: 'Resize floating panel' }).focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(Math.round((await floating.boundingBox()).width - initial.width), 8);
      await floating.evaluate(el => {
        const view = el.ownerDocument.defaultView;
        return new Promise(resolve => view.requestAnimationFrame(() => view.requestAnimationFrame(resolve)));
      });
      const dockButton = floating.getByRole('button', { name: 'Dock', exact: true });
      if (await dockButton.isVisible()) await dockButton.click();
      else {
        await floating.getByRole('button', { name: 'Group actions' }).click();
        await floating.getByRole('button', { name: 'Dock panel', exact: true }).click();
      }
      assert.equal(await counter.evaluate((el) => el === window.original), true);
      await page.evaluate(() =>
        window.dock.addPanel({
          id: 'notes-2',
          component: 'Notes',
          title: 'Second notes',
          position: { referencePanel: 'Notes', direction: 'bottom' },
        }),
      );
      const second = page.getByRole('button', { name: 'provided notes-2 0' });
      await second.waitFor();
      assert.equal(await second.count(), 1);
      const saved = await page.evaluate(() => window.dock.saveLayout());
      await page.evaluate(() => window.dock.close('notes-2'));
      await page.waitForFunction(() => !document.body.textContent.includes('provided notes-2'));
      await page.evaluate((snapshot) => window.dock.restoreLayout(snapshot), saved);
      await second.waitFor();
      assert.deepEqual(errors, []);
      console.log(
        framework + ': public component, app context, state, split, dialog, second instance and close passed',
      );
    } catch (error) {
      throw new Error(framework + ': ' + (errors.join('; ') || error.message), { cause: error });
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
