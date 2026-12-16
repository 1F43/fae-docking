/** Defines previous, stdin, and bundle for dense workspace. */

import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';
import { createWorkspacePage, withBrowser } from '../test/browser/browser.mjs';

const { values } = parseArgs({ options: {
  previous: { type: 'string' }, 'previous-css': { type: 'string' }, dockview: { type: 'string' },
  'dockview-css': { type: 'string' }, output: { type: 'string' }, rotate: { type: 'string', default: '0' },
} });
const bundle = await build({
  stdin: { contents: "import * as lib from '@fae-suite/docking'; window.lib = lib", resolveDir: resolve('.') },
  bundle: true, write: false, minify: true, loader: { '.css': 'empty' },
});
const suites = [{ name: 'docking', script: bundle.outputFiles[0].text }];
if (values.previous) suites.unshift({ name: 'previous', script: await readFile(values.previous, 'utf8') });
if (values.dockview) {
  assert.ok(values['dockview-css'], 'Supply the stylesheet matching the Dockview browser bundle');
  suites.push({ name: 'dockview', script: await readFile(values.dockview, 'utf8') });
}

const rotate = Number(values.rotate);
assert.ok(Number.isInteger(rotate) && rotate >= 0);
suites.push(...suites.splice(0, rotate % suites.length));

function exercise({ suite, stream }) {
  const host = document.querySelector('main');
  const groupCount = 16, tabsPerGroup = 12;
  const ids = Array.from({ length: groupCount }, (_, g) =>
    Array.from({ length: tabsPerGroup }, (_, t) => 'pane-' + g + '-' + t));
  const bodies = new Map(), headers = new Map();
  const current = Array(groupCount).fill(0);
  function header(key) {
    if (!headers.has(key)) {
      const input = document.createElement('input');
      input.setAttribute('aria-label', 'Group filter');
      input.style.width = '48px';
      input.value = 'filter-' + headers.size;
      headers.set(key, input);
    }
    return headers.get(key);
  }
  function body(id) {
    assertUnique(bodies, id);
    const node = document.createElement('section');
    const editor = document.createElement('input');
    editor.value = 'draft-' + id;
    const chart = document.createElement('canvas');
    chart.width = 128; chart.height = 24;
    const ctx = chart.getContext('2d');
    const table = document.createElement('table');
    for (let row = 0; row < 20; row++) {
      const tr = table.insertRow();
      for (let col = 0; col < 6; col++) tr.insertCell().textContent = String(row * 6 + col);
    }
    node.append(editor, chart, table);
    bodies.set(id, { editor, ctx, cells: table.rows, node });
    return node;
  }
  function assertUnique(map, key) {
    if (map.has(key)) throw Error('Remounted ' + key);
  }
  function tree(start, size, depth) {
    if (size === 1) return lib.createDockLeaf(ids[start]);
    const split = depth % 2 ? lib.createDockColumn : lib.createDockRow;
    return split(0.5, tree(start, size / 2, depth + 1), tree(start + size / 2, size / 2, depth + 1));
  }
  let activate, selected, dispose;
  if (suite === 'dockview') {
    host.classList.add('dockview-theme-dark');
    const dock = lib.createDockview(host, {
      defaultRenderer: 'always',
      createComponent: ({ id }) => ({ element: body(id), init() {} }),
      createRightHeaderActionComponent: group => ({ element: header(group.id), init() {}, dispose() {} }),
    });
    function populate(start, size, depth) {
      if (size === 1) return;
      const mid = start + size / 2;
      dock.addPanel({ id: ids[mid][0], component: 'content',
        position: { referencePanel: ids[start][0], direction: depth % 2 ? 'below' : 'right' } });
      populate(start, size / 2, depth + 1);
      populate(mid, size / 2, depth + 1);
    }
    dock.addPanel({ id: ids[0][0], component: 'content' });
    populate(0, groupCount, 0);
    for (const tabs of ids) {
      for (const id of tabs.slice(1)) dock.addPanel({ id, component: 'content',
        position: { referencePanel: tabs[0], direction: 'within' } });
      dock.getPanel(tabs[0]).api.setActive();
    }
    if (stream) for (const panel of dock.panels) {
      panel.api.onDidLocationChange(() => {});
      panel.api.onDidTitleChange(() => {});
    }
    dock.layout(host.clientWidth, host.clientHeight);
    activate = id => dock.getPanel(id).api.setActive();
    selected = id => dock.getPanel(id).group.activePanel.id === id;
    dispose = () => dock.dispose();
  } else {
    const dock = lib.createDock(host, {
      layout: tree(0, groupCount, 0), appearance: { renderer: 'always', highlightDestination: false },
      panel: () => ({ mount(target, id) { target.append(body(id)); } }),
      groupActions: group => header(group.groupId),
    });
    if (stream) {
      dock.on('panelLocationChanged', () => {});
      for (const tabs of ids) for (const id of tabs) dock.getPanelHandle(id).onTitleChange(() => {});
    }
    activate = id => dock.activate(id);
    selected = id => dock.getTabElement(id).getAttribute('aria-selected') === 'true';
    dispose = () => dock.dispose();
  }
  const headerValues = [...headers.values()].map(input => input.value);
  function step(i) {
    const group = i % groupCount;
    current[group] = (current[group] + 1) % tabsPerGroup;
    activate(ids[group][current[group]]);
    if (stream) for (let g = 0; g < groupCount; g++) {
      const { ctx, cells } = bodies.get(ids[g][current[g]]);
      cells[i % 20].cells[i % 6].textContent = String(i);
      ctx.fillRect(i % 128, g, 1, 1);
    }
    host.getBoundingClientRect();
  }
  return (async () => {
    const times = [], frames = [];
    let frame = await new Promise(requestAnimationFrame);
    for (let pass = -3; pass < 15; pass++) {
      const start = performance.now();
      for (let i = 0; i < 12; i++) step((pass + 3) * 12 + i);
      const elapsed = (performance.now() - start) / 12;
      const nextFrame = await new Promise(requestAnimationFrame);
      if (pass >= 0) {
        times.push(elapsed);
        frames.push(nextFrame - frame);
      }
      frame = nextFrame;
    }
    times.sort((a, b) => a - b);
    frames.sort((a, b) => a - b);
    const editorsLive = [...bodies].every(([id, { editor }]) => editor.isConnected && editor.value === 'draft-' + id);
    const headersLive = [...headers.values()].every((input, i) => input.isConnected && input.value === headerValues[i]);
    const selectionCorrect = ids.every((tabs, index) => selected(tabs[current[index]]));
    const panePositions = new Set(ids.map((tabs, i) => {
      const box = bodies.get(tabs[current[i]]).node.getBoundingClientRect();
      if (!box.width || !box.height) throw Error('Active panel is not displayed');
      return Math.round(box.x) + ',' + Math.round(box.y);
    }));
    const result = { suite, stream, selectionCorrect, displayedPanes: panePositions.size, groups: headers.size, editors: bodies.size, editorsLive, headersLive,
      median: times[7], p95: times[14], frameMedian: frames[7], frameP95: frames[14] };
    dispose();
    return result;
  })();
}

await withBrowser(async browser => {
  const rows = [];
  for (const stream of [false, true]) for (const suite of suites) {
    const page = await createWorkspacePage(browser, { viewport: { width: 1920, height: 1080 } });
    await page.evaluate(() => {
      const host = document.body.appendChild(document.createElement('main'));
      host.style.cssText = 'width:1840px;height:980px;position:relative';
    });
    if (suite.name === 'previous' && values['previous-css']) {
      const css = await readFile(values['previous-css'], 'utf8');
      await page.locator('style').first().evaluate((style, css) => { style.textContent = 'body{margin:0}' + css; }, css);
    }
    if (suite.name === 'dockview') {
      await page.locator('style').first().evaluate(style => { style.textContent = 'body{margin:0}'; });
      await page.addStyleTag({ path: values['dockview-css'] });
    }
    await page.addScriptTag({ content: suite.script });
    const result = await page.evaluate(exercise, { suite: suite.name, stream });
    assert.equal(result.groups, 16);
    assert.equal(result.editors, 192);
    assert.equal(result.displayedPanes, 16);
    assert.ok(result.editorsLive && result.headersLive && result.selectionCorrect);
    console.log(result);
    rows.push(result);
    await page.close();
  }
  if (values.output) await writeFile(values.output, JSON.stringify({ browser: browser.version(), rows }, null, 2));
});
