/** Defines baseline, output, and reverse for profile workspace. */

import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';
import { createWorkspacePage, withBrowser } from '../test/browser/browser.mjs';

const { values } = parseArgs({ options: {
  baseline: { type: 'string' },
  'baseline-css': { type: 'string' },
  output: { type: 'string' },
  'cpu-prefix': { type: 'string' },
  reverse: { type: 'boolean' },
} });
assert.equal(!!values.baseline, !!values['baseline-css']);
const bundle = await build({
  entryPoints: ['dist/index.js'], globalName: 'lib', bundle: true,
  write: false, minifySyntax: true, minifyWhitespace: true, loader: { '.css': 'empty' },
});
const suites = [{ name: 'current', script: bundle.outputFiles[0].text }];
if (values.baseline) suites.unshift({
  name: 'baseline', script: await readFile(values.baseline, 'utf8'),
  css: await readFile(values['baseline-css'], 'utf8'),
});
if (values.reverse) suites.reverse();

function setup({ groups, tabs, lazyMount, motion = false }) {
  const host = document.body.appendChild(document.createElement('main'));
  host.style.cssText = 'width:1840px;height:980px;position:relative';
  const ids = Array.from({ length: groups }, (_, group) =>
    Array.from({ length: tabs }, (_, tab) => `pane-${group}-${tab}`));
  function tree(start, size, depth) {
    if (size === 1) return lib.createDockLeaf(ids[start]);
    const split = depth % 2 ? lib.createDockColumn : lib.createDockRow;
    return split(0.5, tree(start, size / 2, depth + 1), tree(start + size / 2, size / 2, depth + 1));
  }
  const spec = {
    mount(parent) {
      const section = document.createElement('section');
      const field = document.createElement('input');
      section.append(field);
      const table = section.appendChild(document.createElement('table'));
      for (let row = 0; row < 8; row++) {
        const line = table.insertRow();
        for (let column = 0; column < 4; column++) line.insertCell().textContent = 'value';
      }
      parent.append(section);
    },
  };
  const start = performance.now();
  const dock = lib.createDock(host, {
    layout: tree(0, groups, 0), panel: () => spec,
    appearance: { renderer: 'always', highlightDestination: false, lazyMount },
  });
  if (!motion) host.firstElementChild.style.setProperty('--ui-panel-duration', '0ms');
  host.getBoundingClientRect();
  const mountMs = performance.now() - start;
  return { host, dock, ids, mountMs, dispose() { dock.dispose(); host.remove(); } };
}

function summarize(samples) {
  const sorted = samples.slice().sort((a, b) => a - b);
  const percentile = fraction => sorted[Math.ceil(sorted.length * fraction) - 1];
  return { median: percentile(0.5), p95: percentile(0.95) };
}

async function exercise({ groups, tabs, motion = false, lazyMount = false }) {
  const { host, dock, ids, mountMs, dispose } = window.setup({ groups, tabs, motion, lazyMount });
  const frame = () => new Promise(requestAnimationFrame);
  const { width } = host.getBoundingClientRect();
  const panel = ids[0][0];
  const stop = dock.on('panelLocationChanged', () => {});
  const flush = () => host.getBoundingClientRect();
  async function measure(count, work) {
    const times = [], frames = [];
    let previous = await frame();
    for (let index = 0; index < count + 5; index++) {
      const start = performance.now();
      work(index);
      flush();
      const elapsed = performance.now() - start;
      const next = await frame();
      if (index >= 5) {
        times.push(elapsed);
        frames.push(next - previous);
      }
      previous = next;
    }
    return { operationMs: window.summarize(times), frameMs: window.summarize(frames) };
  }
  try {
    const nodes = host.querySelectorAll('*').length;
    const mutations = new MutationObserver(() => {});
    mutations.observe(host, { attributes: true, subtree: true });
    dock.setPaneSize(panel, width / Math.sqrt(groups) + 30, 'width');
    const panelAttributeWrites = mutations.takeRecords().filter(({ target, attributeName }) =>
      attributeName !== 'style' && target.matches('.ui-panel-host, .ui-panel-host > header')).length;
    mutations.disconnect();
    const tabSwitch = await measure(30, i => {
      const group = ids[i % ids.length];
      dock.activate(group[(Math.floor(i / ids.length) + 1) % group.length]);
    });
    const resizeCommit = await measure(20, i => {
      const size = width / Math.sqrt(groups) + (i % 2 ? 25 : -25);
      if (!dock.setPaneSize(panel, size, 'width')) throw new Error('Resize failed');
    });
    const placements = await measure(20, i => {
      if (i % 4 === 0) dock.floatPanel(panel);
      else if (i % 4 === 2) dock.autoHide(panel, 'left');
      else dock.dockPanel(panel);
    });
    const saved = dock.saveLayout();
    const serialization = await measure(15, () => { dock.saveLayout(); dock.restoreLayout(saved); });
    return { groups, tabs, motion, lazyMount, mountMs, nodes, panelAttributeWrites, tabSwitch, resizeCommit, placements, serialization };
  } finally {
    stop();
    dispose();
  }
}

async function cleanup(page, cdp) {
  async function snapshot() {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize } = await cdp.send('Runtime.getHeapUsage');
    return { usedSize, ...await cdp.send('Memory.getDOMCounters') };
  }
  const samples = [await snapshot()];
  for (let batch = 0; batch < 3; batch++) {
    await page.evaluate(async () => {
      for (let cycle = 0; cycle < 8; cycle++) {
        const { dock, ids, dispose } = window.setup({ groups: 8, tabs: 8, lazyMount: cycle % 2 === 0, motion: true });
        dock.activate(ids[0][1]);
        dock.floatPanel(ids[1][0]);
        await new Promise(requestAnimationFrame);
        dispose();
      }
    });
    samples.push(await snapshot());
  }
  await page.evaluate(() => {
    window.heldDocks = Array.from({ length: 6 }, () => {
      const { dock, dispose } = window.setup({ groups: 8, tabs: 8 });
      dispose();
      return dock;
    });
  });
  const held = await snapshot();
  await page.evaluate(() => { delete window.heldDocks; });
  return { samples, held, released: await snapshot() };
}

async function dragSplitter(page) {
  const before = await page.evaluate(() => {
    const view = window.setup({ groups: 2, tabs: 12 });
    window.dragWorkspace = view;
    return view.dock.saveLayout();
  });
  let pressed = false;
  try {
    const divider = page.locator('.ui-browser-dock > [data-divider=":0"]');
    await divider.waitFor({ timeout: 5000 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const box = await divider.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    pressed = true;
    assert.ok(await page.locator('.ui-browser-dock[data-dock-resizing]').count(), 'Pointer did not start a resize');
    const frames = [];
    const frame = () => page.evaluate(() => new Promise(requestAnimationFrame));
    let previous = await frame();
    for (let i = 1; i <= 30; i++) {
      await page.mouse.move(x + i * 3, y);
      const next = await frame();
      frames.push(next - previous);
      previous = next;
    }
    await page.mouse.up();
    pressed = false;
    assert.ok(await page.evaluate(saved => window.dragWorkspace.dock.saveLayout() !== saved, before), 'Splitter drag did not update the layout');
    return summarize(frames.slice(5));
  } finally {
    if (pressed) await page.mouse.up();
    await page.evaluate(() => {
      window.dragWorkspace.dispose();
      delete window.dragWorkspace;
    });
  }
}

function cpuSummary(profile) {
  const nodes = new Map(profile.nodes.map(node => [node.id, node.callFrame.functionName]));
  const samples = new Map();
  for (let i = 0; i < profile.samples.length; i++) {
    const name = nodes.get(profile.samples[i]);
    if (!name || name.startsWith('(')) continue;
    samples.set(name, (samples.get(name) ?? 0) + profile.timeDeltas[i] / 1000);
  }
  return [...samples].sort((a, b) => b[1] - a[1]).slice(0, 15);
}

await withBrowser(async browser => {
  const runs = [];
  for (const { name, script, css } of suites) {
    const page = await createWorkspacePage(browser, { viewport: { width: 1920, height: 1080 } });
    if (css) await page.locator('style').first().evaluate((style, value) => { style.textContent = 'body{margin:0}' + value; }, css);
    await page.addScriptTag({ content: script });
    await page.addScriptTag({ content: `window.setup = ${setup}; window.summarize = ${summarize};` });
    const cdp = await page.context().newCDPSession(page);
    const scenarios = [];
    for (const settings of [{ groups: 4, tabs: 8 }, { groups: 16, tabs: 12 },
      { groups: 16, tabs: 12, motion: true }, { groups: 16, tabs: 12, lazyMount: true }]) {
      const result = await page.evaluate(exercise, settings);
      scenarios.push(result);
    }
    await cdp.send('Profiler.enable');
    await cdp.send('Performance.enable');
    const before = await cdp.send('Performance.getMetrics');
    await cdp.send('Profiler.start');
    await page.evaluate(exercise, { groups: 16, tabs: 12, motion: true });
    const { profile } = await cdp.send('Profiler.stop');
    const after = await cdp.send('Performance.getMetrics');
    const metrics = Object.fromEntries(after.metrics
      .filter(({ name }) => /^(Layout|RecalcStyle|ScriptDuration|TaskDuration)/.test(name))
      .map(({ name, value }) => [name, value - before.metrics.find(metric => metric.name === name).value]));
    if (values['cpu-prefix']) await writeFile(values['cpu-prefix'] + '-' + name + '.cpuprofile', JSON.stringify(profile));
    const splitterDrag = await dragSplitter(page).then(frameMs => ({ frameMs }), error => ({ error: error.message }));
    const retention = await cleanup(page, cdp);
    assert.equal(await page.locator('main').count(), 0);
    runs.push({ name, scenarios, splitterDrag, metrics, cpuSelfMs: cpuSummary(profile), retention });
    await page.close();
  }
  const output = JSON.stringify({ browser: browser.version(), node: process.version, runs }, null, 2);
  if (values.output) await writeFile(values.output, output);
  else console.log(output);
});
